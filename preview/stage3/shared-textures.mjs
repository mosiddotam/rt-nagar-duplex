const retained=new WeakSet(),sources=new WeakMap(),images=new WeakMap();
const entryFor=texture=>sources.get(texture?.source)||images.get(texture?.image);

export const isRetainedTexture=texture=>retained.has(texture);
export const isBorrowedTexture=texture=>Boolean(entryFor(texture)?.owners.some(owner=>owner.persistent));

export function createSharedTextures({decode,evict=()=>{}}){
  if(typeof decode!=="function")throw Error("Shared textures require a recoverable image loader");
  const entries=new Map();
  function track(texture,entry=entryFor(texture)){
    if(!entry||!texture?.source)return entry;
    entry.sources.add(texture.source);sources.set(texture.source,entry);
    texture.userData??={};
    texture.userData.residentWidth=entry.width;
    texture.userData.residentHeight=entry.height;
    return entry;
  }
  function closeImage(entry){
    const image=entry.image;
    if(!image)return;
    evict(image,entry.url);
    for(const source of entry.sources)if(source.data===image)source.data=null;
    image.close?.();entry.image=null;
  }
  function release(entry){
    if(entry.owners.length||entry.uploads||entry.disposed)return;
    entry.disposed=true;closeImage(entry);entry.texture?.dispose();
    if(entries.get(entry.url)===entry)entries.delete(entry.url);
    entry.sources.clear();
  }
  function attach(texture,entry){
    if(!texture?.isTexture||!texture.image?.width||!texture.image?.height)
      throw Error("Shared texture has no decoded image: "+entry.url);
    entry.texture=texture;entry.image=texture.image;
    entry.width=texture.image.width;entry.height=texture.image.height;
    images.set(texture.image,entry);retained.add(texture);track(texture,entry);
    release(entry);
    return texture;
  }
  function acquire(owner,key,entry){
    Map.prototype.set.call(owner,key,entry.promise);
    const count=owner.references.get(entry)||0;
    owner.references.set(entry,count+1);
    if(!count)entry.owners.push(owner);
    return entry.promise;
  }
  class TextureScope extends Map{
    constructor(resolve,persistent){super();this.resolve=resolve;this.persistent=persistent;this.references=new Map();}
    has(key){
      return super.has(key)||Boolean(this.resolve(key)&&entries.has(this.resolve(key)));
    }
    get(key){
      if(super.has(key))return super.get(key);
      const url=this.resolve(key),entry=url&&entries.get(url);
      return entry?acquire(this,key,entry):undefined;
    }
    set(key,value){
      const url=this.resolve(key);
      if(!url)return super.set(key,value);
      if(super.has(key))throw Error("A shared texture cannot be overwritten: "+key);
      const previous=entries.get(url);
      if(previous){acquire(this,key,previous);return this;}
      const entry={url,texture:null,image:null,width:0,height:0,sources:new Set(),
        owners:[],uploads:0,decoding:null,disposed:false,promise:null};
      entry.promise=Promise.resolve(value).then(texture=>attach(texture,entry)).catch(error=>{
        if(entries.get(url)===entry)entries.delete(url);
        for(const owner of [...entry.owners])
          for(const [name,promise] of owner)if(promise===entry.promise)owner.delete(name);
        throw error;
      });
      entries.set(url,entry);acquire(this,key,entry);return this;
    }
    delete(key){
      if(!super.has(key))return false;
      const promise=super.get(key);
      super.delete(key);
      const entry=[...this.references.keys()].find(item=>item.promise===promise);
      if(entry){
        const remaining=this.references.get(entry)-1;
        if(remaining)this.references.set(entry,remaining);
        else{
          this.references.delete(entry);entry.owners=entry.owners.filter(owner=>owner!==this);release(entry);
        }
      }
      return true;
    }
    clear(){for(const key of [...this.keys()])this.delete(key);}
  }
  return {
    scope(resolve,{persistent=false}={}){
      if(typeof resolve!=="function")throw Error("Shared texture scopes require canonical URLs");
      return new TextureScope(resolve,persistent);
    },
    async prepare(texture){
      const entry=track(texture);
      if(!entry)return null;
      if(entry.disposed)throw Error("Cannot upload a released shared texture: "+entry.url);
      entry.uploads++;
      let completed=false;
      const done=()=>{
        if(completed)return;
        completed=true;entry.uploads--;
        release(entry);
      };
      try{
        if(!entry.image){
          entry.decoding??=Promise.resolve().then(()=>decode(entry.url,texture)).then(image=>{
            if(image.width!==entry.width||image.height!==entry.height){
              image.close?.();throw Error("Reloaded texture dimensions changed: "+entry.url);
            }
            entry.image=image;images.set(image,entry);
            for(const source of entry.sources)source.data=image;
            return image;
          }).finally(()=>{entry.decoding=null;});
          await entry.decoding;
        }else if(texture.source.data!==entry.image)texture.source.data=entry.image;
        return {track:()=>track(texture,entry),release:done};
      }catch(error){done();throw error;}
    },
  };
}
