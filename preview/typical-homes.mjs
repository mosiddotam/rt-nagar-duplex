// The homes on floors 1 to 3. They have one plan and one set of furniture, described once as template "T"
// (assets/typical-level.json and assets/typical-parts.json) and placed here on each floor.
// The visitor uses one of them at a time. enter() puts its walls, doors, seats, lights and taps into the lists the app
// already goes through, next to the duplex, where the family goes on living; leave() takes them out again.
import * as THREE from "three";
import {FLOOR_Z,floorOf,floorZ} from "./storeys.mjs";

export const HOME_FLOORS=["F1","F2","F3"];
const v=(x,y,z)=>new THREE.Vector3(x,z,-y);
const within=(x,y,r)=>x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];
// Lobby, lift and stairs with their walls. A home's front door stands on this line: outside it core.mjs decides.
const CORE=[12.59,3.43,16.75,6.72];
// Fields that name another moving part.
const NAMES=["id","node","bar","pair","rack","machine","door","cords","carrier","swing","piece"];
// What stays as he left it: doors, drawers and blinds. Machines, the clothes rail and the television start afresh.
const STAYS=new Set(["door","hinge","drawer","blind"]);

// The two files, about 20 KB together when compressed.
export async function loadTypicalHomes(base="./assets/"){
  const [level,parts]=await Promise.all(["typical-level.json","typical-parts.json"].map(async name=>{
    const response=await fetch(base+name);
    if(!response.ok)throw Error("The homes on floors 1 to 3 could not load: "+name+" "+response.status);
    return response.json();
  }));
  return {level,parts};
}

// One home as data: the template with this floor's names and heights.
export function placeHome({level:template,parts},floor){
  if(!HOME_FLOORS.includes(floor))throw Error("No such home: "+floor);
  const z=floorZ(floor),raise=at=>[at[0],at[1],(at[2]??0)+z],own=name=>floor+" "+name,called=name=>name.replace(/^T /,floor+" ");
  const placed=(entry,rename=own)=>{
    const made=structuredClone(entry);
    for(const key of NAMES)if(typeof made[key]==="string")made[key]=rename(made[key]);
    if(made.shows)made.shows=Object.fromEntries(Object.entries(made.shows).map(([key,name])=>[key,rename(name)]));
    for(const key of ["pivot","panel","position","at","knob","pot","pot_top","stand"])if(Array.isArray(made[key]))made[key]=raise(made[key]);
    for(const key of ["z0","z1"])if(Number.isFinite(made[key]))made[key]+=z;
    if(made.floor)made.floor=floor;
    if(made.room)made.room=made.room.replace(/^T-/,floor+"-");
    if(made.elevation!==undefined)made.elevation+=z;
    return made;
  };
  const [plan]=template.layout.levels;
  const level={...placed(plan),id:floor,rooms:plan.rooms.map(room=>({...structuredClone(room),...room.id&&{id:room.id.replace(/^T-/,floor+"-")}}))};
  const items=parts.items.map(item=>({...placed({...item,node:item.id}),pack:true}));
  const leaves=template.interactives.map(item=>placed(item,called));
  return {floor,z,level,items,leaves,
    parts:{floors:[floor],items,nodes:parts.nodes.map(entry=>placed(entry)),seats:parts.seats.map(seat=>placed(seat)),burners:(parts.burners||[]).map(burner=>({...placed(burner),id:floor+"-"+burner.id.replace(/^T-/,"")}))},
    colliders:[...template.colliders,...parts.colliders].map(box=>({...placed(box),name:called(box.name)})),
    controls:template.controls.map(control=>placed(control,called)),
    places:(template.places||[]).map(place=>({...placed(place),label:called(place.label)}))};
}

// "data" is {level,parts}, the two files. "sample(id)" gives a door leaf or a tap's water of floor 4 to copy, as
// {object,rest,origin}: these are not among the furniture's own files. "pairLeaves(items)" is the app's rule for doors that
// share their swing. "prepared(object,item)" may dress a copy for its floor.
export function createTypicalHomes({data,metadata,scene,doorItems,controls,solidMeshes,cameraBounds,interactionWalls,indian,sample,pairLeaves,prepared}){
  const homes=new Map(HOME_FLOORS.map(floor=>[floor,placeHome(data,floor)])),kept=new Map();
  let active=null;
  const append=(list,entries)=>{for(const entry of entries)list.push(entry);return ()=>{const gone=new Set(entries);let n=0;for(const entry of list)if(!gone.has(entry))list[n++]=entry;list.length=n;};};
  const meshesOf=root=>{const found=[];root.traverse(part=>{if(part.isMesh)found.push(part);});return found;};

  // A copy of one of floor 4's leaves or jets, at rest, on this floor.
  function copy(like,z,shift=[0,0]){
    const {object,rest,origin}=sample(like)||{};
    if(!object)throw Error("Nothing to copy on floor 4: "+like);
    const twin=object.clone(true),holder=new THREE.Group();
    if(rest)twin.quaternion.copy(rest);if(origin)twin.position.copy(origin);
    holder.position.copy(v(...shift,z));holder.add(twin);scene.add(holder);holder.updateMatrixWorld(true);
    return {twin,holder};
  }

  // "root" is the furniture's file with the moving parts, unplaced (floor at 0). The same one may serve every floor in turn.
  // "convert(root)" gives it this floor's materials once its rooms are known.
  function enter(floor,{root,convert}={}){
    if(active?.home.floor===floor)return;
    const home=homes.get(floor);if(!home)throw Error("No such home: "+floor);
    if(!root)throw Error("A home needs the file with its moving parts");
    leave();
    const undo=[];
    try{
      // How every part lay in the file, to leave it like that for the next floor.
      const poses=[];root.traverse(object=>poses.push([object,object.position.clone(),object.quaternion.clone(),object.scale.clone(),object.visible,object.matrixAutoUpdate]));
      undo.push(()=>{for(const [object,position,quaternion,scale,visible,auto] of poses){object.position.copy(position);object.quaternion.copy(quaternion);object.scale.copy(scale);object.visible=visible;object.matrixAutoUpdate=auto;}});
      root.position.y=home.z;root.updateMatrixWorld(true);
      undo.push(append(metadata.layout.levels,[home.level]));
      for(const item of home.items)indian.prepareItem(item,metadata);
      indian.show(home,root,convert);undo.push(()=>indian.hide(floor));

      const had=kept.get(floor),solid=[];
      const objects=new Map(home.items.map(item=>[item,indian.object(item)]));
      for(const leaf of home.leaves){
        const {twin,holder}=copy(leaf.like,home.z);prepared?.(twin,leaf);objects.set(leaf,twin);undo.push(()=>holder.removeFromParent());
      }
      const items=[...objects].map(([item,object])=>{
        object.updateWorldMatrix(true,true);
        const r=item.rect,middle=item.z0!=null?(item.z0+item.z1)/2:new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()).y;
        if(item.solid!==false)solid.push(...meshesOf(object));
        const at=STAYS.has(item.kind)&&had?.get(item.id)||0;
        return {...item,object,aimLocal:object.worldToLocal(v((r[0]+r[2])/2,(r[1]+r[3])/2,middle)),rest:object.quaternion.clone(),origin:object.position.clone(),progress:at,target:at};
      });
      pairLeaves?.(items);
      undo.push(append(doorItems,items));
      undo.push(append(solidMeshes,solid));
      undo.push(append(metadata.colliders,home.colliders));

      const switches=home.controls.filter(control=>control.kind==="light").map(control=>({...control,on:indian.lit?.(control.room)??true}));
      const taps=home.controls.filter(control=>control.kind==="water").map(control=>{
        const {twin,holder}=copy(control.like,home.z,control.shift);twin.visible=false;prepared?.(twin,control);undo.push(()=>holder.removeFromParent());
        return {...control,object:twin,aim:new THREE.Box3().setFromObject(twin).getCenter(new THREE.Vector3()),on:false,label:/shower/.test(control.id)?"the shower":"the tap"};
      });
      undo.push(append(controls,[...switches,...taps]));

      const box=(rect,z0,z1)=>new THREE.Box3().setFromPoints([v(rect[0],rect[1],z0),v(rect[2],rect[3],z1)]);
      undo.push(append(interactionWalls,home.colliders.filter(c=>/^F\d wall\d/.test(c.name)).map(c=>box(c.rect,c.z0,c.z1))));
      undo.push(append(cameraBounds,[...home.level.openings.filter(o=>o.type==="window").map(o=>box(o.at,home.z+(o.sill??.9),home.z+(o.head??2.2))),
        ...(home.level.camera_bounds||[]).map(b=>box(b.rect,home.z+b.z0,home.z+b.z1))]));
      scene.add(root);undo.push(()=>root.removeFromParent());
      active={home,items,undo};
    }catch(error){for(const step of undo.reverse())step();throw error;}
  }

  function leave(){
    if(!active)return;
    const {home,items,undo}=active;active=null;
    kept.set(home.floor,new Map(items.map(item=>[item.id,item.target])));
    for(const step of undo.reverse())step();
  }

  // ---- Where he can be ------------------------------------------------------------------------------------------------
  const outline=data.level.layout.plate,inCore=([x,y])=>within(x,y,CORE);
  const contains=(floor,p)=>floorOf(p[2])===floor&&!inCore(p)&&within(p[0],p[1],outline);
  // For physics.mjs: false is blocked, true is allowed here, undefined is not on these floors. A home he isn't in is closed.
  function bounds(p,radius=.29){
    const floor=floorOf(p[2]);
    if(!homes.has(floor))return undefined;
    if(inCore(p))return true;
    return active?.home.floor===floor&&p[0]>=outline[0]+radius&&p[1]>=outline[1]+radius&&p[0]<=outline[2]-radius&&p[1]<=outline[3]-radius;
  }
  const floorAt=previous=>{const floor=floorOf(previous);return homes.has(floor)?FLOOR_Z[floor]:null;};

  return {enter,leave,bounds,floorAt,home:floor=>homes.get(floor),
    get active(){return active?.home.floor??null;},
    // The form createBuildingZones() takes.
    zone:floor=>({inside:p=>contains(floor,p),blocks:p=>contains(floor,p)&&active?.home.floor!==floor,places:homes.get(floor).places}),
    get status(){return {active:active?.home.floor??null,items:active?.items.length??0,kept:[...kept.keys()]};}};
}
