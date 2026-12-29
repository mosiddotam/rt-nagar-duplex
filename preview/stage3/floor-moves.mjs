export function createFloorMoves(runtime){
  let revision=0;
  return async (floor,move)=>{
    const ticket=++revision,current=()=>ticket===revision,loading=runtime();
    if(!loading)return move(current);
    if(/^F[123]$/.test(floor))
      return loading.withFloor(floor,()=>current()&&move(current));
    await loading.cancelMove();
    if(current())return move(current);
    return false;
  };
}
