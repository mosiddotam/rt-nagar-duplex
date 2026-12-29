import {createTypicalHomes} from "../typical-homes.mjs";
import {createIndianMaterials} from "../indian-lighting.mjs";
import {createAppFloorRooms} from "./app-rooms.mjs";
import {createFloorPeopleLighting} from "./people-lighting.mjs";
import {createTypicalFloorRuntime} from "./floor-loading.mjs";

const installed=new WeakMap();
export function createTypicalFloorServices(options){
  const {scene,metadata}=options;
  if(metadata.typical_homes!==true)return Promise.resolve(null);
  const previous=installed.get(scene);
  if(previous){
    if(previous.metadata!==metadata)throw Error("Typical floor services belong to a different scene revision");
    return previous.promise;
  }
  const entry={metadata,promise:null};
  entry.promise=prepareTypicalFloorServices(options).catch(error=>{
    if(installed.get(scene)===entry)installed.delete(scene);
    throw error;
  });
  installed.set(scene,entry);
  return entry.promise;
}

// Both start paths install the same services once the app/core are available.
// Merely opening the street or duplex must not download any typical GLB or atlas.
async function prepareTypicalFloorServices({THREE,metadata,scene,core,culling,
  indian,peopleField,doorItems,controls,solidMeshes,cameraBounds,interactionWalls,
  roomModels,packs,bakedAccessoryProbes,mirrorChecks,roomShades,pairLeaves,
  loadRooms,convertMoving,warmMoving,warmSolids,syncInteractions,relight,cancelRoomJobs,measureResident,
  createPack,loadMoving,maxResidentBytes,onError,onBudgetWarning,assetURL=value=>value}){
  if(metadata.typical_homes!==true)return null;
  if(typeof indian?.show!=="function"||typeof core?.setHome!=="function")
    throw Error("Typical homes require the native interactions and matching building core");
  if(!Number.isFinite(maxResidentBytes)||maxResidentBytes<=0)
    throw Error("Typical homes require an explicit resident-resource budget");
  const json=async name=>{
    const url=assetURL("./assets/"+name),response=await fetch(url);
    if(!response.ok)throw Error("Typical home data could not load: "+name+" HTTP "+response.status);
    return response.json();
  };
  // Release tags apply to all four small metadata inputs.
  const [level,parts,manifest,probes]=await Promise.all([
    json("typical-level.json"),json("typical-parts.json"),json("typical-packs.json"),
    json("typical-people-probes.json"),
  ]);
  const people=createFloorPeopleLighting(peopleField);
  const homes=createTypicalHomes({data:{level,parts},metadata,scene,doorItems,controls,
    solidMeshes,cameraBounds,interactionWalls,indian,pairLeaves,
    sample:id=>doorItems.find(item=>item.id===id)||controls.find(control=>control.id===id)});
  const stageRooms=createAppFloorRooms({THREE,scene,metadata,roomModels,packs,doorItems,
    solidMeshes,bakedAccessoryProbes,mirrorChecks,roomShades,loadRooms,convertMoving,
    warmMoving,warmSolids,syncInteractions,relight,cancelRoomJobs,measureResident});
  const runtime=createTypicalFloorRuntime({manifest,probes,homes,core,people,culling,
    createPack,createMaterials:()=>createIndianMaterials(THREE),stageRooms,
    maxBytes:maxResidentBytes,onError,onBudgetWarning,dayWeight:metadata.interior_day_weight??12,loadMoving});
  return {homes,people,runtime};
}
