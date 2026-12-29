const GROUPS=["day","lower","upper","fire"];

function lightSettings(value){
  const valid=weights=>Array.isArray(weights)&&weights.length===4&&
    weights.every(weight=>Array.isArray(weight)&&weight.length===3&&
      weight.every(component=>Number.isFinite(component)&&component>=0));
  if(!value||!Number.isFinite(value.dayCeiling)||!valid(value.weights)||
    value.frontWeights&&(!valid(value.frontWeights)||!Number.isFinite(value.frontCeiling)))
    throw Error("Transient atlas received invalid light weights");
  const copy=structuredClone(value);
  return {key:JSON.stringify(copy),value:copy};
}

export function createAtlasQueue(){
  const jobs=[];
  let running=false;
  function next(){
    if(running||!jobs.length)return;
    jobs.sort((a,b)=>b.priority()-a.priority());
    const job=jobs.shift();running=true;
    Promise.resolve().then(job.work).then(job.resolve,job.reject).finally(()=>{
      running=false;next();
    });
  }
  return (work,priority=()=>0)=>new Promise((resolve,reject)=>{
    jobs.push({work,priority,resolve,reject});queueMicrotask(next);
  });
}

export function createTransientAtlas({zeroGroups,load,upload,render,release,queue,priority,onCommit=()=>{}}){
  if(!Array.isArray(zeroGroups)||zeroGroups.some(group=>!GROUPS.includes(group))||
    ![load,upload,render,release,queue,priority,onCommit].every(value=>typeof value==="function"))
    throw Error("Transient atlases require verified zero groups and complete loading/release hooks");
  const zero=new Set(zeroGroups);
  let requested=null,committed=null,pending=null,closed=false,revision=0,preparation=0;
  const prepared=new Set();
  async function prepare(value){
    const desired=lightSettings(value),ticket=++preparation;
    if(pending)await pending;
    if(closed||ticket!==preparation)return null;
    const textures=new Map();
    let disposed=false;
    const stage={
      get valid(){return !disposed&&!closed&&ticket===preparation;},
      commit(){
        if(!stage.valid)return false;
        if(committed!==desired.key){
          const result=render(textures,desired.value);
          if(result&&typeof result.then==="function")throw Error("Prepared atlas commits must render synchronously");
          requested=desired;committed=desired.key;revision++;onCommit();
        }
        return true;
      },
      dispose(){
        disposed=true;prepared.delete(stage);
        const errors=[];
        for(const [group,texture] of textures){
          textures.delete(group);
          try{release(texture);}catch(error){errors.push(error);}
        }
        if(errors.length)throw new AggregateError(errors,"Prepared atlas release failed");
      },
    };
    prepared.add(stage);
    try{
      await queue(async()=>{
        if(!stage.valid||committed===desired.key)return;
        for(const [index,group] of GROUPS.entries()){
          if(zero.has(group)||![...desired.value.weights[index],...(desired.value.frontWeights?.[index]||[])].some(component=>component!==0))continue;
          if(!stage.valid)return;
          const texture=await load(group,desired.value);
          textures.set(group,texture);
          if(!stage.valid)return;
          await upload(texture);
        }
      },priority);
      if(stage.valid)return stage;
    }catch(error){
      try{stage.dispose();}catch(failure){throw new AggregateError([error,failure],"Atlas preparation and release failed");}
      throw new Error("Atlas preparation failed",{cause:error});
    }
    stage.dispose();return null;
  }
  async function work(){
    try{
      while(!closed&&requested.key!==committed){
        const desired=requested;
        await queue(async()=>{
          if(closed||requested!==desired)return;
          const textures=new Map(),errors=[];
          try{
            for(const [index,group] of GROUPS.entries()){
              if(zero.has(group)||![...desired.value.weights[index],...(desired.value.frontWeights?.[index]||[])].some(component=>component!==0))continue;
              if(closed||requested!==desired)return;
              const texture=await load(group,desired.value);
              textures.set(group,texture);
              if(closed||requested!==desired)return;
              await upload(texture);
            }
            if(closed||requested!==desired)return;
            await render(textures,desired.value);
            committed=desired.key;revision++;onCommit();
          }catch(error){errors.push(error);}
          finally{
            for(const texture of textures.values())try{release(texture);}catch(error){errors.push(error);}
            if(errors.length)throw new AggregateError(errors,"Transient atlas update failed");
          }
        },priority);
      }
      return !closed;
    }finally{pending=null;}
  }
  return {
    update(value){
      if(closed)return Promise.resolve(false);
      let desired;
      try{desired=lightSettings(value);}catch(error){return Promise.reject(error);}
      preparation++;
      const {key}=desired;
      if(requested?.key!==key)requested=desired;
      if(!pending&&committed!==key)pending=Promise.resolve().then(work);
      return pending||Promise.resolve(true);
    },
    prepare,
    dispose(){
      closed=true;preparation++;
      const errors=[];
      for(const stage of prepared)try{stage.dispose();}catch(error){errors.push(error);}
      if(errors.length)throw new AggregateError(errors,"Prepared atlas disposal failed");
    },
    get ready(){return Boolean(requested&&committed===requested.key&&!pending&&!prepared.size);},
    get pending(){return Boolean(pending||prepared.size);},
    get revision(){return revision;},
  };
}

export function createAtlasBatch(){
  let desired=null,committed=null,pending=null;
  function same(a,b){
    return a?.length===b?.length&&a.every((entry,index)=>
      entry.atlas===b[index].atlas&&entry.key===b[index].key);
  }
  async function work(){
    try{
      while(desired&&desired!==committed){
        const batch=desired,stages=[],errors=[];
        try{
          const results=await Promise.allSettled(batch.map(entry=>entry.atlas.prepare(entry.value))),failures=[];
          for(const result of results){
            if(result.status==="rejected")failures.push(result.reason);
            else if(result.value)stages.push(result.value);
          }
          if(batch!==desired)continue;
          if(failures.length)throw new AggregateError(failures,"Connected room lighting could not prepare");
          if(stages.length!==batch.length||stages.some(stage=>!stage.valid))
            throw Error("Connected room lighting preparation was superseded outside its batch");
          // All I/O and uploads finished above. No frame or other task can see a partial commit.
          for(const stage of stages)if(!stage.commit())throw Error("Connected room lighting commit was superseded");
          committed=batch;
        }catch(error){errors.push(error);
        }finally{
          for(const stage of stages)try{stage.dispose();}catch(error){errors.push(error);}
          if(errors.length)throw new AggregateError(errors,"Connected room lighting update failed");
        }
      }
      return Boolean(desired);
    }finally{pending=null;}
  }
  return {
    update(entries){
      if(!Array.isArray(entries)||!entries.length||entries.some(entry=>typeof entry?.atlas?.prepare!=="function")||
        new Set(entries.map(entry=>entry.atlas)).size!==entries.length)
        return Promise.reject(Error("Connected lighting needs distinct preparable room atlases"));
      let next;
      try{next=entries.map(entry=>({atlas:entry.atlas,...lightSettings(entry.value)}));}
      catch(error){return Promise.reject(error);}
      if(!same(desired,next))desired=next;
      if(!pending&&desired!==committed)pending=Promise.resolve().then(work);
      return pending||Promise.resolve(true);
    },
    cancel(){desired=null;committed=null;},
    get ready(){return Boolean(desired&&desired===committed&&!pending);},
    get pending(){return Boolean(pending);},
  };
}
