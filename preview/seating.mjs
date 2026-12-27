export function seatFrame(seat) {
  const {position: centre, yaw, height} = seat;
  const rect = seat.rect || [centre[0]-.23,centre[1]-.23,centre[0]+.23,centre[1]+.23];
  if (![...centre,...rect,yaw,height].every(Number.isFinite) || rect[2]<=rect[0] || rect[3]<=rect[1])
    throw new Error("Invalid seat geometry: "+seat.name);
  const forward=[Math.sin(yaw),Math.cos(yaw)],side=[forward[1],-forward[0]];
  const distance=Math.min(
    Math.abs(forward[0])>1e-6?(rect[2]-rect[0])/2/Math.abs(forward[0]):Infinity,
    Math.abs(forward[1])>1e-6?(rect[3]-rect[1])/2/Math.abs(forward[1]):Infinity);
  const base=[centre[0]+forward[0]*distance,centre[1]+forward[1]*distance,centre[2]];
  const width=Math.abs(side[0])*(rect[2]-rect[0])+Math.abs(side[1])*(rect[3]-rect[1]);
  const inset=seat.inset??.19;
  // Pulled out from under a table: he stands beside the seat, sits down on it from there and turns to the table.
  if(seat.entry==="side"){
    const position=[base[0]-forward[0]*inset,base[1]-forward[1]*inset,centre[2]],reach=seat.half+.295;
    const standPoints=[.19,.25,.12,.31,.05,.37,.43,.49,-.05].flatMap(back=>[reach,-reach].map(offset=>[
      base[0]-forward[0]*back+side[0]*offset,base[1]-forward[1]*back+side[1]*offset,centre[2]]));
    const anchor={front:base,position,standPoints};
    return {...seat,centre:[...centre],rect,forward,side,...anchor,anchors:[anchor]};
  }
  const offsets=width>1.4?[0,width/2-.28,-width/2+.28]:[0];
  const anchors=offsets.map(offset=>{
    const front=[base[0]+side[0]*offset,base[1]+side[1]*offset,centre[2]];
    const position=[front[0]-forward[0]*inset,front[1]-forward[1]*inset,centre[2]];
    // In front of him, and where a table leaves no room for that, closer or further to the side.
    const standPoints=seat.inset?[.46,.36,.31].flatMap(ahead=>[...Array(25).keys()].map(i=>[ahead,(i-12)*.05]))
      .sort((a,b)=>(.46-a[0])*1.5+Math.abs(a[1])-(.46-b[0])*1.5-Math.abs(b[1])).map(([ahead,offset])=>[
        front[0]+forward[0]*ahead+side[0]*offset,front[1]+forward[1]*ahead+side[1]*offset,centre[2]])
      :(width>1.4?[0,.2,-.2,.4,-.4,.6,-.6]:[0,.2,-.2,.4,-.4]).map(offset=>[
      front[0]+forward[0]*.46+side[0]*offset,
      front[1]+forward[1]*.46+side[1]*offset,centre[2]]);
    return {front,position,standPoints};
  });
  return {...seat,centre:[...centre],rect,forward,side,...anchors[0],anchors,
    standPoints:anchors.flatMap(anchor=>anchor.standPoints)};
}

export function seatApproach(position,seat,isBlocked) {
  if (Math.abs(position[2]-seat.position[2])>.12) return null;
  const open=(position[0]-seat.front[0])*seat.forward[0]+(position[1]-seat.front[1])*seat.forward[1];
  if (open<-.01&&seat.entry!=="side") return null;
  for (const anchor of seat.anchors) for (const point of anchor.standPoints) {
    const distance=Math.hypot(point[0]-position[0],point[1]-position[1]);
    if (distance>1.3 || isBlocked(point)) continue;
    const steps=Math.max(1,Math.ceil(distance/.06));
    let clear=true;
    for(let i=0;i<=steps;i++) {
      const t=i/steps;
      if(isBlocked(position.map((value,axis)=>value+(point[axis]-value)*t))) {clear=false;break;}
    }
    if(clear) return {...seat,...anchor,standPoint:point,distance,
      approachYaw:Math.atan2(point[0]-anchor.position[0],point[1]-anchor.position[1])};
  }
  return null;
}

export function seatedFootTarget(point,hip,seat,ankleHeight,length) {
  const target=[...point],forward=seat.forward;
  const outside=(point[0]-seat.front[0])*forward[0]+(point[1]-seat.front[1])*forward[1];
  if(outside<.16) {
    target[0]+=forward[0]*(.16-outside);
    target[1]+=forward[1]*(.16-outside);
  }
  const floor=seat.position[2]+ankleHeight,side=[forward[1],-forward[0]];
  const radiusSquared=(length*.985)**2-(hip[2]-floor)**2;
  if(radiusSquared>=0){
    const radius=Math.sqrt(radiusSquared);
    const minimum=.16-(hip[0]-seat.front[0])*forward[0]-(hip[1]-seat.front[1])*forward[1];
    if(minimum<=radius){
      const f=Math.max(Math.max(-radius,minimum),Math.min(radius,
        (target[0]-hip[0])*forward[0]+(target[1]-hip[1])*forward[1]));
      const lateral=Math.sqrt(Math.max(0,radiusSquared-f*f));
      const s=Math.max(-lateral,Math.min(lateral,
        (target[0]-hip[0])*side[0]+(target[1]-hip[1])*side[1]));
      target[0]=hip[0]+forward[0]*f+side[0]*s;target[1]=hip[1]+forward[1]*f+side[1]*s;
      target[2]=floor;return target;
    }
  }
  const horizontal=Math.hypot(target[0]-hip[0],target[1]-hip[1]);
  const reach=Math.sqrt(Math.max(0,(length*.985)**2-horizontal**2));
  target[2]=Math.max(seat.position[2]+ankleHeight,hip[2]-reach);
  return target;
}
