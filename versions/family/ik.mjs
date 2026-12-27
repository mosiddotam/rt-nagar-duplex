export function twoBoneKnee(hip, foot, upper, lower, forward) {
  if (!(upper > 0 && lower > 0)) throw new Error("Leg segment lengths must be positive");
  const delta = foot.map((v,i)=>v-hip[i]);
  const distance = Math.hypot(...delta);
  if (distance < 1e-8) throw new Error("Foot target coincides with the hip");
  const direction = delta.map(v=>v/distance);
  const reach = Math.max(Math.abs(upper-lower)+1e-6,Math.min(distance,upper+lower-1e-6));
  const along = (upper*upper-lower*lower+reach*reach)/(2*reach);
  const projection = forward.reduce((sum,v,i)=>sum+v*direction[i],0);
  let bend = forward.map((v,i)=>v-projection*direction[i]);
  let length = Math.hypot(...bend);
  if (length < 1e-6) {
    const axis = Math.abs(direction[0])<.8?[1,0,0]:[0,0,1];
    const dot = axis.reduce((sum,v,i)=>sum+v*direction[i],0);
    bend = axis.map((v,i)=>v-dot*direction[i]);length=Math.hypot(...bend);
  }
  const offset = Math.sqrt(Math.max(0,upper*upper-along*along));
  return {
    knee: hip.map((v,i)=>v+direction[i]*along+bend[i]/length*offset),
    ankle: hip.map((v,i)=>v+direction[i]*reach),
    reachError: Math.abs(distance-reach),
  };
}
