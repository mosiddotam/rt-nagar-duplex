export function cachedRoomLoad(room,key,load){
  if(room[key])return room[key];
  const pending=Promise.resolve().then(load).catch(error=>{
    if(room[key]===pending)delete room[key];
    throw error;
  });
  room[key]=pending;
  return pending;
}

export async function retryRoomAsset(load,label){
  for(let attempt=1;attempt<=3;attempt++){
    try{return await load();}
    catch(error){
      if(attempt===3)throw new Error("Could not load "+label+" after 3 attempts",{cause:error});
      console.warn("Retrying "+label+" (attempt "+attempt+" of 3)",error);
    }

  }
}

export function createFrameQueue(nextFrame=()=>new Promise(resolve=>requestAnimationFrame(resolve))){
  let tail=Promise.resolve();
  return work=>{
    const pending=tail.then(nextFrame).then(work);
    // The caller receives failures; they must not strand later queued work.
    tail=pending.then(()=>undefined,()=>undefined);
    return pending;
  };
}
