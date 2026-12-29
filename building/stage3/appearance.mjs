export function withTypicalAppearance(pack,floor,{THREE,accents,textureURL}){
  const palette=accents.floors?.[floor.slice(1)];
  if(!/^F[123]$/.test(floor)||!palette)throw Error("Missing typical floor palette: "+floor);
  const load=pack.loader.loadAsync.bind(pack.loader),dressed=new WeakMap();
  function dress(material){
    if(dressed.has(material))return dressed.get(material);
    const work=(async()=>{
      for(const key of ["accent_A","accent_B","kitchen"])
        if(accents.materials[key]?.includes(material.name))material.color.set(palette[key]);
      if(!accents.materials.rug_texture?.includes(material.name))return;
      const key="typical-rug:"+palette.rug_texture;
      if(!pack.textures.has(key)){
        const loader=new THREE.TextureLoader(pack.loader.manager);
        pack.textures.set(key,loader.loadAsync(textureURL(palette.rug_texture)).catch(error=>{
          pack.textures.delete(key);throw error;
        }));
      }
      const rug=await pack.textures.get(key);
      if(!material.map)throw Error("The authored typical rug has no original texture");
      const map=material.map.clone();
      map.source=rug.source;map.needsUpdate=true;material.map=map;
    })();
    dressed.set(material,work);
    work.catch(()=>dressed.delete(material));
    return work;
  }
  pack.loader.loadAsync=async (...args)=>{
    const loaded=await load(...args),pending=new Set();
    loaded.scene.traverse(object=>{
      for(const material of Array.isArray(object.material)?object.material:[object.material]){
        if(material)pending.add(dress(material));
      }
    });
    await Promise.all(pending);
    return loaded;
  };
  return pack;
}
