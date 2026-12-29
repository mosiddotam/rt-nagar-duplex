import {isRetainedTexture} from "./shared-textures.mjs";

const usedPacks=new WeakSet(),usedMaterials=new WeakSet();
const CACHE_NAMES=["materials","textures","pieces","variants"];
const materialList=value=>Array.isArray(value)?value:value?[value]:[];

// Each home owns its pack and lighting factory. Copied duplex leaves and borrowed
// environments stay outside this owner; decoded GLTF images may also be cached globally.
export async function prepareHomeResources({createPack,createMaterials,prepare}){
  const pack=createPack(),materials=createMaterials();
  if(!pack||!materials||usedPacks.has(pack)||usedMaterials.has(materials)||
    !CACHE_NAMES.every(name=>pack[name] instanceof Map&&pack[name].size===0)||
    !(materials.materials instanceof Map)||materials.materials.size)
    throw Error("A home requires new, empty pack and lighting instances");
  usedPacks.add(pack);usedMaterials.add(materials);
  const roots=new Set(),resources=new Map(),pending=new Set(),failures=[],detach=[];
  let state="preparing";
  function own(resource,dispose){
    if(state==="disposed")throw Error("Cannot add a resource to a released home");
    if(!resource||typeof resource.dispose!=="function")
      throw Error("A home resource needs dispose()");
    if(isRetainedTexture(resource))return resource;
    if(!resources.has(resource)||dispose)
      resources.set(resource,dispose||(()=>resource.dispose()));
    return resource;
  }
  function material(source){
    own(source);
    for(const [name,value] of Object.entries(source))
      if(value?.isTexture&&name!=="envMap"&&name!=="lightMap")own(value);
  }
  function root(object){
    if(state==="disposed")throw Error("Cannot add a model to a released home");
    roots.add(object);
    object.traverse(part=>{
      if(part.geometry)own(part.geometry);
      for(const source of materialList(part.material))material(source);
    });
    return object;
  }
  function task(work){
    if(state!=="preparing")throw Error("Home preparation is already finished");
    const promise=Promise.resolve().then(work);
    pending.add(promise);
    promise.then(()=>pending.delete(promise),error=>{
      pending.delete(promise);failures.push(error);
    });
    return promise;
  }
  const scope={pack,materials,own,root,task,
    load:url=>task(async()=>{
      const loaded=await pack.loader.loadAsync(url);
      root(loaded.scene);return loaded;
    }),
    beforeDispose(work){
      if(state!=="preparing"||typeof work!=="function")
        throw Error("Register home detachment during preparation");
      detach.push(work);
    },
  };
  function dispose(){
    if(state==="disposed")return;
    if(state!=="ready")throw Error("Wait for home preparation before disposal");
    const errors=[];
    for(const work of [...detach].reverse())try{work();}catch(error){errors.push(error);}
    for(const object of roots){
      try{root(object);}catch(error){errors.push(error);}
      try{object.removeFromParent();}catch(error){errors.push(error);}
    }
    for(const source of materials.materials.values())
      try{material(source);}catch(error){errors.push(error);}
    state="disposed";
    for(const release of resources.values())try{release();}catch(error){errors.push(error);}
    for(const name of CACHE_NAMES)pack[name].clear();
    materials.materials.clear();roots.clear();resources.clear();detach.length=0;
    if(errors.length)throw new AggregateError(errors,"Home resource release failed");
  }
  let value;
  try{value=await prepare(scope);}catch(error){failures.push(error);}
  state="closing";
  while(pending.size)await Promise.allSettled([...pending]);
  // A failed GLTF parse can leave sibling material/texture requests running.
  // Drain those caches too, including dependencies registered while settling.
  const settled=new Set();
  for(;;){
    const entries=CACHE_NAMES.flatMap(name=>[...pack[name].values()].map(entry=>({name,entry})))
      .filter(({entry})=>!settled.has(entry));
    if(!entries.length)break;
    entries.forEach(({entry})=>settled.add(entry));
    const results=await Promise.allSettled(entries.map(({entry})=>entry));
    for(const [index,result] of results.entries()){
      if(result.status==="rejected"){failures.push(result.reason);continue;}
      const resource=result.value;
      if(!resource)continue;
      try{
        if(entries[index].name==="pieces")root(resource);
        else if(entries[index].name==="textures")own(resource);
        else material(resource);
      }catch(error){failures.push(error);}
    }
  }
  state="ready";
  if(failures.length){
    try{dispose();}catch(error){failures.push(error);}
    throw new AggregateError([...new Set(failures)],"Home preparation failed");
  }
  return {value,pack,materials,dispose};
}

