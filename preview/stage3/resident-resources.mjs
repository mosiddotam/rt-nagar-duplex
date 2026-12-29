import {isBorrowedTexture} from "./shared-textures.mjs";

// A conservative CPU + GPU estimate for the streamed home, not a physical VRAM measurement.
export function measureHomeResident({roots,packs,rooms,materials,extraTextures=[]}){
  const geometries=new Set(),textures=new Set(),targets=new Set(),sources=new Set(),buffers=new Set(),seenMaterials=new Set();
  let bytes=0;
  const buffer=value=>{
    const array=value?.isInterleavedBufferAttribute?value.data.array:value?.array??value;
    if(ArrayBuffer.isView(array)&&!buffers.has(array.buffer)){
      buffers.add(array.buffer);bytes+=array.buffer.byteLength;
    }
  };
  function texture(value){
    if(!value?.isTexture||textures.has(value))return;
    textures.add(value);
    if(isBorrowedTexture(value))return;
    const image=value.image;
    const images=Array.isArray(image)?image:[image];
    for(const entry of images){
      const width=entry?.width??value.userData?.residentWidth,height=entry?.height??value.userData?.residentHeight;
      if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)
        throw Error("Resident texture has no dimensions: "+(value.name||value.uuid));
      const componentBytes=[1013,1014,1015].includes(value.type)?4:[1011,1012,1016].includes(value.type)?2:1;
      const pixels=width*height*4*componentBytes;
      bytes+=Math.ceil(pixels*(value.generateMipmaps?4/3:1));
      if(entry&&!sources.has(entry)&&!value.isRenderTargetTexture){
        sources.add(entry);
        if(entry.data)buffer(entry.data);else bytes+=width*height*4;
      }
    }
  }
  function target(value){
    if(!value||targets.has(value))return;
    targets.add(value);
    for(const item of value.textures||[value.texture])texture(item);
    if(value.depthBuffer)bytes+=value.width*value.height*4*(value.isWebGLCubeRenderTarget?6:1);
    if(value.depthTexture)texture(value.depthTexture);
  }
  function material(value){
    if(!value||seenMaterials.has(value))return;
    seenMaterials.add(value);
    for(const [key,item] of Object.entries(value)){
      if(key!=="envMap")texture(item);
    }
    for(const uniform of Object.values(value.uniforms||{}))texture(uniform.value);
  }
  for(const root of roots)root.traverse(object=>{
    if(object.geometry&&!geometries.has(object.geometry)){
      const geometry=object.geometry;geometries.add(geometry);
      let geometryBytes=0;
      const attributes=[geometry.index,...Object.values(geometry.attributes),
        ...Object.values(geometry.morphAttributes||{}).flat()].filter(Boolean);
      const gpuArrays=new Set();
      for(const attribute of attributes){
        const array=attribute.isInterleavedBufferAttribute?attribute.data.array:attribute.array;
        if(!gpuArrays.has(array)){geometryBytes+=array.byteLength;gpuArrays.add(array);}
        buffer(attribute);
      }
      bytes+=geometryBytes;
      // Include a conservative acceleration-tree allowance alongside geometry buffers.
      if(geometry.boundsTree)bytes+=geometryBytes;
    }
    for(const item of Array.isArray(object.material)?object.material:[object.material])material(item);
    if(object.isReflector)target(object.getRenderTarget());
  });
  for(const pack of packs){target(pack.target);material(pack.blend);for(const item of pack.encoded)texture(item);}
  for(const room of rooms)target(room.environmentTarget);
  // Future per-room PMREM plus one in-flight 128-pixel cube; they are created after mounting.
  bytes+=rooms.filter(room=>!room.environmentTarget).length*4*1024*1024;
  for(const item of extraTextures)texture(item);
  for(const item of materials.materials.values())material(item);
  if(!Number.isSafeInteger(bytes)||bytes<=0)throw Error("Resident home accounting is empty or invalid");
  return bytes;
}

