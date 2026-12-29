const GROUPS=["day","lower","upper","fire"];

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
  let requested=null,committed=null,pending=null,closed=false,revision=0;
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
      const valid=weights=>Array.isArray(weights)&&weights.length===4&&
        weights.every(weight=>Array.isArray(weight)&&weight.length===3&&
          weight.every(component=>Number.isFinite(component)&&component>=0));
      if(!value||!Number.isFinite(value.dayCeiling)||!valid(value.weights)||
        value.frontWeights&&(!valid(value.frontWeights)||!Number.isFinite(value.frontCeiling)))
        return Promise.reject(Error("Transient atlas received invalid light weights"));
      const copy=structuredClone(value),key=JSON.stringify(copy);
      if(requested?.key!==key)requested={key,value:copy};
      if(!pending&&committed!==key)pending=Promise.resolve().then(work);
      return pending||Promise.resolve(true);
    },
    dispose(){closed=true;},
    get ready(){return Boolean(requested&&committed===requested.key&&!pending);},
    get pending(){return Boolean(pending);},
    get revision(){return revision;},
  };
}
