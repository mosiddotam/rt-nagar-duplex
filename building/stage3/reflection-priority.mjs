export function nextRoomReflection(rooms,{current,floor,stale,distance}){
  const candidates=[...rooms].filter(stale);
  const own=candidates.filter(room=>room.definition.floor===floor);
  if(own.includes(current))return current;
  if(own.length)return own.reduce((nearest,room)=>
    distance(room.definition)<distance(nearest.definition)?room:nearest);
  return candidates.includes(current)?current:candidates[0];
}
