export const BODY_RADIUS = 0.22;
export const EYE_HEIGHT = 1.62;
const SLIP = [25,45,65].map(d => d*Math.PI/180);

export function circleRect(x, y, rect, radius = BODY_RADIUS) {
  const cx = Math.max(rect[0], Math.min(x, rect[2]));
  const cy = Math.max(rect[1], Math.min(y, rect[3]));
  return (x-cx)**2 + (y-cy)**2 < radius**2 - 1e-8;
}

let outside = null;
let bounds = null, floorAt = null;
// Floors that belong to the building, not to the duplex: get(x, y, previous height) returns a height, or null where it has none.
export function addFloors(get, options = {}) {
  outside = get; bounds = options.bounds || null; floorAt = options.floorAt || null;
}

export function stairHeight(x, y, previous) {
  const other = outside?.(x, y, previous);
  if (other != null) return other;
  if (floorAt && previous < -.3) return floorAt(previous);
  if (y >= 9.35 && y <= 10.4 && x >= 8.3 && x <= 10.5) return 1.525;
  if (y >= 7.15 && y < 9.35) {
    if (x >= 8.3 && x <= 9.35) return (Math.floor((y-7.15)/.275)+1)/6 + .025;
    if (x >= 9.45 && x <= 10.5) return 1.5+(Math.floor((9.35-y)/.275)+1)/6+.025;
  }
  return previous >= 2 ? 3 : 0;
}

export function blocked(position, colliders, radius = BODY_RADIUS) {
  const [x,y,z] = position;
  const custom = bounds?.(position, radius);
  if (custom === false || custom == null &&
      (x < radius || y < radius || x > 16.75-radius || y > 10.65-radius)) return true;
  return colliders.some(c => c.z1 > z+.25 && c.z0 < z+1.75 && circleRect(x,y,c.rect,radius));
}

export function move(position, delta, colliders, doorBlocked = () => false, radius = BODY_RADIUS) {
  const result = [...position];
  for (const axis of [0,1]) {
    const next = [...result];
    next[axis] += delta[axis];
    next[2] = stairHeight(next[0], next[1], result[2]);
    if (Math.abs(next[2]-result[2]) > .24) continue;
    if (!blocked(next,colliders,radius) && !doorBlocked(next)) result.splice(0,3,...next);
  }
  // An edge he only catches with a shoulder, such as a door frame or a table corner, doesn't stop him: he slips round it. A flat wall does.
  const length = Math.hypot(delta[0],delta[1]);
  if (length > 1e-6 && ((result[0]-position[0])*delta[0]+(result[1]-position[1])*delta[1])/length < length*.3) {
    for (const angle of SLIP) for (const turn of [angle,-angle]) {
      const c=Math.cos(turn), s=Math.sin(turn), next=[...result];
      next[0] += (delta[0]*c-delta[1]*s)*Math.cos(angle);
      next[1] += (delta[0]*s+delta[1]*c)*Math.cos(angle);
      next[2] = stairHeight(next[0], next[1], result[2]);
      if (Math.abs(next[2]-result[2]) <= .24 && !blocked(next,colliders,radius) && !doorBlocked(next)) return next;
    }
  }
  return result;
}

export function interactionCollision(position, item, progress, radius = BODY_RADIUS) {
  if (item.solid === false) return false;
  const floor = item.floor === "G" ? -12 : /^F[1-5]$/.test(item.floor) ? (Number(item.floor.slice(1))-4)*3 : null;
  if (floor == null) throw Error("Unknown interaction floor: " + item.floor);
  if (Math.abs(position[2]-floor) > 1.5) return false;
  let [x,y] = position;
  if (item.kind === "door") {
    const angle = -item.angle*progress;
    const dx=x-item.pivot[0], dy=y-item.pivot[1];
    x=item.pivot[0]+dx*Math.cos(angle)-dy*Math.sin(angle);
    y=item.pivot[1]+dx*Math.sin(angle)+dy*Math.cos(angle);
  } else if (item.kind === "hinge") {
    // A lid about any level axis: the turned box as seen from above.
    const angle=item.angle*progress,rect=item.rect,[ax,ay]=item.axis,c=Math.cos(angle),s=Math.sin(angle);
    const corners=[rect[0],rect[2]].flatMap(x=>[rect[1],rect[3]].flatMap(y=>[item.z0,item.z1].map(z=>{
      const px=x-item.pivot[0],py=y-item.pivot[1],pz=z-item.pivot[2],along=(px*ax+py*ay)*(1-c);
      return [item.pivot[0]+px*c+ay*pz*s+ax*along,item.pivot[1]+py*c-ax*pz*s+ay*along];
    })));
    const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]);
    return circleRect(x,y,[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)],radius);
  } else {
    x-=item.delta[0]*progress;
    y-=item.delta[1]*progress;
  }
  return circleRect(x,y,item.rect,radius);
}
