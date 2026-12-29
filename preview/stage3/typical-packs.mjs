import {floorOf,floorZ} from "../storeys.mjs";

const TWINS={
  "Master-bed":"Master-bed","Master-bath":"Master-bath","Bed-2":"Bed-2",
  "Bath-2":"Bath-2","Bed-3":"Bed-3","Common-bath":"Common-WC","Bed-4":"Bed-3",
  "Bedroom-lobby":"Hall","Hall":"Hall","Living":"Living","Dining":"Dining",
  "Kitchen":"Kitchen","shell":"shell",
};
const GROUPS=["lower","upper"];
export function typicalFloorForVisitor(position,ride){
  if(!Array.isArray(position)||position.length!==3||!position.every(Number.isFinite))
    throw Error("Typical streaming requires a finite visitor position");
  const floor=ride?.inside&&ride.moving&&ride.to!=null?"F"+ride.to:floorOf(position[2]);
  return ["F1","F2","F3"].includes(floor)?floor:null;
}

export function placeTypicalPacks(manifest,floor,dayWeight=12){
  if(!["F1","F2","F3"].includes(floor))throw Error("Unknown typical floor: "+floor);
  if(!Number.isFinite(dayWeight)||dayWeight<6||dayWeight>12)
    throw Error("Typical daylight weight must be between 6 and 12");
  if(!Array.isArray(manifest?.packs)||manifest.packs.length!==Object.keys(TWINS).length)
    throw Error("A typical home requires all thirteen matching room packs");
  const found=new Set();
  const rename=id=>{
    if(typeof id!=="string"||!id.startsWith("T-"))throw Error("Invalid typical room ID: "+id);
    return floor+id.slice(1);
  };
  const definitions=manifest.packs.map(source=>{
    const key=source.id?.slice(2);
    if(!source.id?.startsWith("T-")||!Object.hasOwn(TWINS,key)||found.has(key))
      throw Error("Unknown or duplicate typical room: "+source.id);
    found.add(key);
    for(const group of GROUPS){
      const value=source.day_lamps?.[group];
      if(!Number.isFinite(value)||value<0||value>1)
        throw Error("Missing or invalid day lamp share: "+source.id+" "+group);
    }
    if(source.floor!=="T"||source.elevation!==0||!source.indian||
      !source.model||!source.furniture_model||!source.model_sha256||!source.uv_hash)
      throw Error("Typical receiver/furniture identity is incomplete: "+source.id);
    const definition={...structuredClone(source),id:rename(source.id),floor,elevation:floorZ(floor),
      template_id:source.id,lighting_id:"F4-"+TWINS[key],interior_day_weight:dayWeight};
    if(definition.doorway)definition.doorway.room=rename(definition.doorway.room);
    return definition;
  });
  const ids=new Set(definitions.map(d=>d.id));
  for(const definition of definitions)
    if(definition.doorway&&!ids.has(definition.doorway.room))
      throw Error("Unknown typical doorway neighbour: "+definition.doorway.room);
  return definitions;
}

// Keep this wrapper outside Stage 1: a template's explicit lamp policy must not
// inherit a duplex room-ID exception, while evening/night retain their authored twin.
export function typicalLightWeights(base,preset,fire,definition,disabled=false,shade=0){
  if(!definition?.template_id)return base(preset,fire,definition,disabled,shade);
  if(!definition.lighting_id)throw Error("Typical lighting policy is missing: "+definition.id);
  const weights=base(preset,fire,{...definition,id:definition.lighting_id},disabled,shade);
  if(preset==="day")for(const [i,group] of GROUPS.entries()){
    const value=definition.day_lamps?.[group];
    if(!Number.isFinite(value)||value<0||value>1)
      throw Error("Missing or invalid day lamp share: "+definition.id+" "+group);
    weights[i+1]=disabled?0:value;
  }
  return weights;
}
