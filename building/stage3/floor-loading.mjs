import {createFloorStreaming} from "../building-runtime.mjs";
import {prepareHomeResources} from "./home-resources.mjs";
import {placeTypicalPacks,typicalFloorForVisitor} from "./typical-packs.mjs";
import {placeTypicalPeople} from "./people-lighting.mjs";

const FLOORS=new Set(["F1","F2","F3"]);
const keyOf=floor=>{
  if(!FLOORS.has(floor))throw Error("Unknown streaming home: "+floor);
  return floor.slice(1);
};
const failed=(errors,message)=>{
  if(errors.length)throw new AggregateError(errors,message);
};

// The app bridge stages its existing receiver/furniture/atlas pipeline off-scene.
// Only completed, shader-warm homes may enter the shared interaction/portal lists.
export function createTypicalFloorRuntime({manifest,probes,homes,core,people,culling,
  createPack,createMaterials,stageRooms,maxBytes,onError,onBudgetWarning,dayWeight=12,now=()=>performance.now(),
  loadMoving=scope=>scope.load("./indian-pack/rooms/T-indian-moving.glb")}){
  if(!Number.isFinite(maxBytes)||maxBytes<=0||typeof onError!=="function"||
    typeof stageRooms!=="function"||typeof culling?.refresh!=="function")
    throw Error("Typical floors require an explicit resident budget, app bridge, culler and error reporter");
  let active=null,observed=null,pin=null,closed=false,serial=0,generation=0;
  const retries=new Map(),qualityHints=new Map();
  function refresh(){
    if(!culling.refresh())throw Error("The mounted home's room-culling plan could not be refreshed");
  }
  // plan: false when the next home comes in at once; that one plans for both.
  function unmount(plan=true){
    if(!active)return;
    const previous=active;active=null;
    const errors=[];
    for(const undo of [...previous.undo].reverse())try{undo();}catch(error){errors.push(error);}
    if(plan)try{refresh();}catch(error){errors.push(error);}
    failed(errors,"Typical home detachment failed");
  }
  function mount(floor,asset){
    const undo=[];
    try{
      asset.stage.mount();undo.push(()=>asset.stage.unmount());
      homes.enter(floor,{root:asset.moving,convert:asset.stage.convertMoving});
      undo.push(()=>homes.leave());
      undo.push(people.attach(floor,asset.people));
      const front=asset.stage.frontDoor(floor);
      if(!front)throw Error("The prepared home has no matching front door: "+floor);
      core.setHome(keyOf(floor),front);undo.push(()=>core.setHome(keyOf(floor),null));
      asset.stage.relight();
      refresh();
      active={floor,asset,undo};
    }catch(error){
      const errors=[error];
      for(const step of undo.reverse())try{step();}catch(problem){errors.push(problem);}
      try{refresh();}catch(problem){errors.push(problem);}
      failed(errors,"Typical home activation failed: "+floor);
    }
  }
  const streaming=createFloorStreaming({
    maxBytes,
    onBudgetExceeded({id,asset,bytes,maxBytes}){
      const context={floor:"F"+id,bytes,maxBytes,quality:asset.quality,
        transientOverlap:asset.bytes<=maxBytes};
      const warning=Error(context.transientOverlap?"Replacement home temporarily overlaps the previous home":
        "Using preview lightmaps; the resident estimate still exceeds its calibrated target");
      if(onBudgetWarning)onBudgetWarning(warning,context);
      else onError(warning,{...context,degraded:true});
      return true;
    },
    async load(key){
      const floor="F"+key;
      keyOf(floor);
      const placedPeople=placeTypicalPeople(probes,floor);
      const original=placeTypicalPacks(manifest,floor,dayWeight);
      const qualities=qualityHints.get(floor)==="preview"?["preview"]:["full","preview"];
      for(const quality of qualities){
        const definitions=quality==="full"?original:original.map(definition=>({...definition,render_resolution:128}));
        const roomIds=new Set(definitions.map(definition=>definition.id));
        if(placedPeople.points.some(point=>!roomIds.has(point.room)))
          throw Error("Typical people-light points name an unknown room: "+floor);
        const owner=await prepareHomeResources({createPack:()=>createPack(floor),createMaterials,prepare:async scope=>{
          const stage=stageRooms({floor,home:homes.home(floor),definitions,scope});
          scope.beforeDispose(()=>stage.dispose());
          // Walls, floors and doors are measured as soon as they are there, a little in each picture, not all at once when the home comes in.
          const measure=async coming=>{
            const next=culling.prepare?coming?.():null;
            if(next)try{await culling.prepare(next,homes.home(floor));}
            catch(error){console.warn("The home is measured when it comes in:",error);}
          };
          const requests=[scope.task(async()=>{await stage.load();await measure(stage.comingRooms);}),scope.task(async()=>{
            const loaded=await loadMoving(scope,floor);
            await stage.prepareMoving(loaded.scene);
            await measure(stage.comingParts);
            return loaded.scene;
          })];
          const results=await Promise.allSettled(requests);
          failed(results.filter(result=>result.status==="rejected").map(result=>result.reason),
            "Typical home assets could not be prepared: "+floor);
          const moving=results[1].value;
          const bytes=await stage.residentBytes(moving);
          if(!Number.isFinite(bytes)||bytes<=0)throw Error("Missing resident home accounting: "+floor);
          return {stage,moving,bytes,people:placedPeople};
        }});
        if(quality==="full"&&owner.value.bytes>maxBytes){
          owner.dispose();qualityHints.set(floor,"preview");continue;
        }
        if(quality==="preview"&&owner.value.bytes<=maxBytes){
          const warning=Error("Using smaller lightmaps to keep this home within its resident target");
          const context={floor,bytes:owner.value.bytes,maxBytes,quality,transientOverlap:false,degraded:true};
          try{
            if(onBudgetWarning)onBudgetWarning(warning,context);
            else onError(warning,context);
          }catch(error){
            const errors=[error];
            try{owner.dispose();}catch(problem){errors.push(problem);}
            failed(errors,"Typical lightmap quality notification failed");
          }
        }
        return {...owner.value,owner,quality};
      }
      throw Error("No usable typical lightmap quality: "+floor);
    },
    activate(key,asset){
      const floor="F"+key;
      if(active?.asset===asset)return;
      const previous=active,errors=[];
      try{unmount(false);mount(floor,asset);}
      catch(error){
        errors.push(error);
        if(previous)try{mount(previous.floor,previous.asset);}catch(problem){errors.push(problem);}
        failed(errors,"The new home was not activated");
      }
    },
    dispose(_key,asset){
      const errors=[];
      if(active?.asset===asset)try{unmount();}catch(error){errors.push(error);}
      try{asset.owner.dispose();}catch(error){errors.push(error);}
      failed(errors,"Typical home resource release failed");
    },
  });
  function assertOpen(){
    if(closed)throw Error("Typical floor runtime is closed");
  }
  function leave(){
    assertOpen();observed=null;generation++;
    streaming.leave();
  }
  async function visit(floor){
    assertOpen();
    const key=keyOf(floor);
    retries.delete(floor);generation++;observed=null;
    return streaming.visit(key);
  }
  return {
    visit,
    prefetch(floor){assertOpen();return streaming.prefetch(keyOf(floor));},
    // Keep an explicit Go-to/person switch pinned until its actual move finishes.
    async withFloor(floor,move){
      assertOpen();
      if(typeof move!=="function")throw Error("A floor move requires its completion callback");
      const ticket=++serial;pin=ticket;
      try{
        if(!await visit(floor)||closed||pin!==ticket)return false;
        await move();
        return true;
      }finally{if(pin===ticket){pin=null;observed=null;}}
    },
    async cancelMove(){
      assertOpen();
      if(pin===null)return;
      pin=null;serial++;generation++;observed=null;
      // Cancel an obsolete destination without removing the home still under the visitor.
      if(active)await streaming.visit(keyOf(active.floor));
      else streaming.leave();
    },
    update(position,ride){
      assertOpen();
      if(pin!==null)return;
      const floor=typicalFloorForVisitor(position,ride),prefetch=Boolean(ride?.inside&&ride.moving);
      const next=(prefetch?"prepare:":"visit:")+(floor||"outside");
      if(observed===next)return;
      if(!floor){
        if(streaming.status.active!==null||streaming.status.wanted.length)leave();
        observed=next;return;
      }
      const retry=retries.get(floor);
      if(retry&&(retry.attempts>=3||now()<retry.after))return;
      // Do not keep an abandoned floor alive throughout a lift journey.
      if(prefetch&&streaming.status.active!==null)leave();
      observed=next;
      const turn=++generation;
      const work=prefetch?streaming.prefetch(keyOf(floor)):streaming.visit(keyOf(floor));
      work.then(ready=>{
        if(ready&&turn===generation)retries.delete(floor);
      },error=>{
        if(closed||turn!==generation){
          onError(error,{floor,attempts:0,terminal:true,obsolete:true});
          return;
        }
        const attempts=(retries.get(floor)?.attempts||0)+1;
        retries.set(floor,{attempts,after:now()+1000*4**(attempts-1)});
        if(observed===next)observed=null;
        onError(error,{floor,attempts,terminal:attempts>=3});
      });
    },
    leave,
    close(){
      if(closed)return;
      closed=true;pin=null;serial++;generation++;
      streaming.close();
    },
    get status(){return {...streaming.status,home:active?.floor??null,pinned:pin!==null,
      quality:active?.asset.quality??null,residentBytes:active?.asset.bytes??null,budget:maxBytes,
      retries:Object.fromEntries([...retries].map(([floor,retry])=>[floor,{...retry}]))};},
  };
}
