import {createPeopleField} from "../people-lighting.mjs";
import {floorZ} from "../storeys.mjs";

const FLOORS=new Set(["F1","F2","F3"]);
export function placeTypicalPeople(data,floor){
  if(!FLOORS.has(floor))throw Error("Unknown people-light floor: "+floor);
  createPeopleField(data);
  const elevation=floorZ(floor);
  const rename=id=>{
    if(typeof id!=="string"||!id.startsWith("T-"))
      throw Error("A typical light point must name its template room: "+id);
    return floor+id.slice(1);
  };
  const placed=structuredClone(data);
  placed.points=placed.points.map(point=>{
    if(!Array.isArray(point.plan)||point.plan.length!==3||!point.plan.every(Number.isFinite)||
      !Number.isFinite(point.floor))
      throw Error("Missing typical light-point plan height: "+point.id);
    point.id=rename(point.id);point.room=rename(point.room);
    point.sees=point.sees.map(rename);
    point.position[1]+=elevation;
    point.plan[2]+=elevation;
    // The source's numeric "floor" is an elevation in metres, not a storey ID.
    point.floor+=elevation;
    return point;
  });
  createPeopleField(placed);
  return placed;
}

export function createFloorPeopleLighting(duplex){
  if(typeof duplex?.has!=="function"||typeof duplex?.sample!=="function")
    throw Error("Floor people lighting requires the retained duplex field");
  const fields=new Map();
  const fieldFor=room=>{
    const floor=/^F[123](?=-)/.exec(room)?.[0];
    return floor?fields.get(floor):duplex;
  };
  return {
    attach(floor,data){
      if(!FLOORS.has(floor)||fields.has(floor))
        throw Error("People-light floor is invalid or already mounted: "+floor);
      if(!Array.isArray(data?.points)||!data.points.every(point=>
        typeof point?.room==="string"&&point.room.startsWith(floor+"-")&&
        typeof point.id==="string"&&point.id.startsWith(floor+"-")))
        throw Error("People-light points belong to another floor: "+floor);
      const field=createPeopleField(data);
      fields.set(floor,field);
      let attached=true;
      return ()=>{
        if(!attached)return;
        attached=false;
        if(fields.get(floor)===field)fields.delete(floor);
      };
    },
    has:room=>fieldFor(room)?.has(room)??false,
    sample:(room,position,clear)=>fieldFor(room)?.sample(room,position,clear)??null,
    get floors(){return [...fields.keys()];},
  };
}
