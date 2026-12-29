import {neighbourStairTarget} from "./neighbour-visibility.mjs";

const typical=floor=>["1","2","3","F1","F2","F3"].includes(floor);

export function createNeighbourStreaming({prepareOutside,create,warm,onError,clock=()=>performance.now()}){
  if([prepareOutside,create,warm,onError,clock].some(fn=>typeof fn!=="function"))
    throw Error("Neighbour streaming requires preparation, ownership, warming and error hooks");
  let instance=null,pending=null,generation=0,closed=false,shown=false;
  let previousZ=null,direction=0,requestKey=null,preset=null,lastError=null;
  let recoveryFloor=null,homeSince=null,retryAt=0,retries=0,recoveryExhausted=false;
  const disposed=new WeakSet();
  function dispose(view){
    if(!view||disposed.has(view))return;
    disposed.add(view);view.dispose();
  }
  function assertOpen(){
    if(closed)throw Error("Neighbour streaming is closed");
  }
  function load(){
    assertOpen();
    if(instance?.ready&&!pending)return Promise.resolve(true);
    if(pending)return pending;
    const ticket=++generation;
    let view;
    pending=(async()=>{
      await prepareOutside();
      if(ticket!==generation)return false;
      view=create();instance=view;
      await view.load();
      if(ticket!==generation){dispose(view);return false;}
      if(!view.ready)throw Error("Neighbour loading finished without a ready model");
      await warm(view.group);
      if(ticket!==generation){dispose(view);return false;}
      view.lights();lastError=null;return true;
    })().catch(error=>{
      dispose(view);
      if(ticket===generation){
        instance=null;lastError=error.message;
        onError(error,{obsolete:false});
      }else onError(error,{obsolete:true});
      return false;
    }).finally(()=>{if(ticket===generation)pending=null;});
    return pending;
  }
  function commit(want){
    assertOpen();
    if(want){
      if(pending||!instance?.ready)return false;
      if(shown)return true;
      if(!instance.shown(true)){
        lastError="Neighbour houses do not match the packaged outside model";
        onError(Error(lastError),{obsolete:false});
        dispose(instance);instance=null;
        return false;
      }
      shown=true;return true;
    }
    const loading=Boolean(pending);
    generation++;pending=null;
    if(!loading)dispose(instance);
    instance=null;shown=false;
    return true;
  }
  function recover(floor){
    if(!typical(floor)){
      recoveryFloor=null;homeSince=null;retryAt=0;retries=0;recoveryExhausted=false;
      return;
    }
    const now=clock();
    if(!Number.isFinite(now))throw Error("Neighbour recovery requires a finite clock");
    if(floor!==recoveryFloor){
      recoveryFloor=floor;homeSince=now;retryAt=0;retries=0;recoveryExhausted=false;
    }
    if(shown)return;
    if(instance?.ready&&!pending){
      // Prefer the existing hidden transition, but do not strand a late load behind a window.
      if(now-homeSince>=2000)commit(true);
      return;
    }
    if(pending||now<retryAt)return;
    if(retries>=3){
      if(!recoveryExhausted){
        recoveryExhausted=true;
        lastError="Neighbour recovery exhausted; use Go to to retry";
        onError(Error(lastError),{obsolete:false,recoveryExhausted:true});
      }
      return;
    }
    retries++;retryAt=now+2000;
    void load();
  }
  return {
    request(floor){
      assertOpen();
      retries=0;retryAt=0;recoveryExhausted=false;
      return typical(floor)?load():Promise.resolve(false);
    },
    covered(floor){return commit(typical(floor));},
    update({position,cameraPlan,ride,floor,preset:nextPreset}){
      assertOpen();
      const z=position[2],delta=previousZ===null?0:z-previousZ;
      if(Math.abs(delta)>.5)direction=0;
      else if(Math.abs(delta)>1e-5)direction=Math.sign(delta);
      previousZ=z;
      if(nextPreset!==preset){preset=nextPreset;instance?.lights();}
      const stair=position[0]>=14.05&&z<0&&z>-12;
      const entering=stair&&(z>=-1.5?direction<0:z<=-10?direction>0:true);
      const key=ride?.inside?"lift:"+(ride.to??floor):entering?"stairs":null;
      if(key!==requestKey){
        requestKey=key;
        if(ride?.inside?typical(ride.to??floor):entering)void load();
      }
      if(ride?.inside&&ride.doors===0){
        commit(typical(ride.to??floor));return;
      }
      const want=neighbourStairTarget(position,cameraPlan,direction);
      if(want!==null)commit(want);
      recover(floor);
    },
    close(){
      if(closed)return;
      commit(false);closed=true;
    },
    get status(){return {ready:Boolean(instance?.ready&&!pending),shown,pending:Boolean(pending),
      error:lastError,memory:instance?.memory||null};},
  };
}
