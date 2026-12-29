export function createAtlasSources({park,dispose}){
  if(typeof park!=="function"||typeof dispose!=="function")
    throw Error("Atlas sources require parking and disposal hooks");
  const entries=new Set(),textures=new WeakMap();
  let retained=new Set();
  function evict(entry){
    if(entry.users)return;
    entries.delete(entry);
    if(entry.groups.get(entry.group)===entry)entry.groups.delete(entry.group);
    if(entry.texture){textures.delete(entry.texture);dispose(entry.texture);}
  }
  return {
    retain(rooms){
      if(!(rooms instanceof Set)||[...rooms].some(room=>typeof room!=="string"))
        throw Error("Retained atlas rooms must be a set of room IDs");
      retained=new Set(rooms);
      const errors=[];
      for(const entry of entries)if(!retained.has(entry.room))
        try{evict(entry);}catch(error){errors.push(error);}
      if(errors.length)throw new AggregateError(errors,"Atlas source eviction failed");
    },
    scope(room){
      if(typeof room!=="string"||!room)throw Error("Atlas source room is missing");
      const groups=new Map();
      let closed=false;
      return {
        async load(group,load){
          if(closed)throw Error("Atlas source scope is closed");
          if(typeof group!=="string"||typeof load!=="function")throw Error("Atlas source loader is missing");
          let entry=groups.get(group);
          if(!entry){
            entry={room,group,groups,users:0,texture:null,pending:null};
            entry.pending=Promise.resolve().then(load).then(texture=>{
              if(!texture||typeof texture!=="object"||textures.has(texture))
                throw Error("Atlas source must have a unique texture owner");
              entry.texture=texture;textures.set(texture,entry);return texture;
            });
            groups.set(group,entry);entries.add(entry);
          }
          entry.users++;
          try{return await entry.pending;}
          catch(error){
            entry.users--;
            if(groups.get(group)===entry)groups.delete(group);
            entries.delete(entry);throw error;
          }
        },
        release(texture){
          const entry=textures.get(texture);
          if(!entry||entry.groups!==groups||entry.users<=0)throw Error("Atlas source release has no matching lease");
          entry.users--;
          if(entry.users)return;
          const errors=[];
          try{park(texture);}catch(error){errors.push(error);}
          if(closed||!retained.has(room))try{evict(entry);}catch(error){errors.push(error);}
          if(errors.length)throw new AggregateError(errors,"Atlas source release failed");
        },
        dispose(){
          closed=true;
          const errors=[];
          for(const entry of groups.values())try{evict(entry);}catch(error){errors.push(error);}
          if(errors.length)throw new AggregateError(errors,"Atlas source scope disposal failed");
        },
      };
    },
    get size(){return entries.size;},
  };
}
