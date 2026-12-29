// The building's floors by the names the plan and the furniture use, in metres above floor 4.
export const FLOOR_Z=Object.freeze({G:-12,F1:-9,F2:-6,F3:-3,F4:0,F5:3});
export function floorZ(floor){
  const z=FLOOR_Z[floor];
  if(z===undefined)throw Error("Unknown floor: "+floor);
  return z;
}
// The floor at a height. Between two it is the nearer one; floor 5 begins at 2 m, high on the duplex's own stairs.
export const floorOf=z=>z>=2?"F5":z>-1.5?"F4":z>-4.5?"F3":z>-7.5?"F2":z>-10.5?"F1":"G";
