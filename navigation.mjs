export const LOOK_LIMIT = 77 * Math.PI / 180;
export const TURN_SPEED = 1.8;
export const WALK_SPEED = 1.3;
export const RUN_SPEED = 2.75;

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
