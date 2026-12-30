import {floorOf} from "./storeys.mjs";

export const LOOK_LIMIT = 77 * Math.PI / 180;
export const TURN_SPEED = 1.8;
export const WALK_SPEED = 1.56;
export const RUN_SPEED = 3.3;
// Along the floor, on the building's stairs and the duplex's.
export const STAIR_SPEED = .66;
export const STAIR_RUN_SPEED = 1.1;
export const runs = keys => ["ShiftLeft", "ShiftRight", "KeyR"].some(key => keys.has(key));

export function placeName(layout, position) {
  if (!layout) return "Loading";
  const inside = rect => position[0] >= rect[0] && position[0] <= rect[2] &&
    position[1] >= rect[1] && position[1] <= rect[3];
  const floor = floorOf(position[2]), upper = floor === "F5", level = layout.levels.find(level => level.id === floor);
  const room = level?.rooms.find(room => inside(room.rect) && !room.cutouts?.some(inside));
  if (room) return room.name;
  const stair = layout.terrace?.required_stair_opening_m;
  if (stair && (upper || floor === "F4") && inside(stair)) return "Stairs";
  if (upper) return "Terrace";
  if (floor === "G") return "Circulation";
  for (const pocket of layout.terrace?.covered_outdoor_pockets || []) {
    if (inside(pocket.rect)) return pocket.name;
  }
  for (const rect of layout.terrace?.covered_outdoor_pockets_m || []) {
    if (!inside(rect)) continue;
    if (rect[0] === layout.plate[0]) return "West balcony";
    if (rect[2] === layout.plate[2]) return "Utility";
    return "North balcony";
  }
  return "Circulation";
}

export function placeLabel(layout, name) {
  if (name === "Open lounge") return "Gallery";
  if (name === "West balcony") return "Master balcony";
  return layout?.room_labels?.[name] ?? name;
}

export function lookDelta(yaw, pitch, horizontal, vertical) {
  return { yaw: yaw + horizontal, pitch: Math.max(-LOOK_LIMIT, Math.min(LOOK_LIMIT, pitch + vertical)) };
}

export function heldLook(keys, yaw, pitch, dt) {
  return lookDelta(yaw, pitch,
    (Number(keys.has("ArrowRight")) - Number(keys.has("ArrowLeft"))) * TURN_SPEED * dt,
    (Number(keys.has("ArrowDown")) - Number(keys.has("ArrowUp"))) * TURN_SPEED * dt);
}

export function jumpStep(jump, dt, maximumHeight) {
  if (!jump.active) return jump;
  const velocity = jump.velocity - 9.81 * dt;
  let height = jump.height + (jump.velocity + velocity) * .5 * dt;
  let nextVelocity = velocity;
  if (height > maximumHeight) { height = maximumHeight; nextVelocity = Math.min(0, velocity); }
  if (height <= 0 && nextVelocity <= 0) return { height: 0, velocity: 0, active: false };
  return { height: Math.max(0, height), velocity: nextVelocity, active: true };
}
