// Fewer drawing steps for the homes on floors 1 to 3.
// A home's moving parts are many small meshes with few materials. While a part lies still it is drawn as a piece of one mesh per
// material; as soon as it moves, is hidden or gets another material it leaves that mesh and draws itself, in the same frame.
// The parts themselves stay as they are: place, name, shape, material and "visible". Only while three.js draws are they taken off the
// layer that is drawn, and only then are the joined meshes visible. Clicks, collisions and the camera find everything as before.
import * as THREE from "three";

// Frames a part has to lie still before it is joined; twice as many after each time it has moved, up to LONGEST.
const STILL=20,LONGEST=1200;
const SAME=1e-6,SLICE_MS=4,plain=THREE.Object3D.prototype;
const breath=()=>new Promise(resolve=>setTimeout(resolve));
const differs=(a,b)=>{for(let i=0;i<16;i++)if(!(Math.abs(a[i]-b[i])<=SAME))return true;return false;};
const matrix=new THREE.Matrix4(),inverse=new THREE.Matrix4(),turn=new THREE.Matrix3(),p=new THREE.Vector3(),box=new THREE.Box3();

// Colours of three values are stored with a gap after each (InterleavedBufferAttribute), everything else without.
const storeOf=a=>a.isInterleavedBufferAttribute?{owner:a.data,array:a.data.array,step:a.data.stride,offset:a.offset}:{owner:a,array:a.array,step:a.itemSize,offset:0};
function storage(like,count){
  const {array}=storeOf(like),Type=array.constructor,{itemSize:size,normalized}=like,step=Math.ceil(size*Type.BYTES_PER_ELEMENT/4)*4/Type.BYTES_PER_ELEMENT;
  return step===size?new THREE.BufferAttribute(new Type(count*size),size,normalized)
    :new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Type(count*step),step),size,0,normalized);
}
function shownIn(root,mesh){
  for(let part=mesh;part&&part!==root;part=part.parent)if(!part.visible)return false;
  return true;
}
// Meshes with the same key can be drawn together: same material, order and kind of vertices. Null: it always draws itself.
function keyOf(root,mesh){
  const {geometry,material}=mesh;
  if(!mesh.isMesh||mesh.isSkinnedMesh||mesh.isInstancedMesh||mesh.isBatchedMesh||mesh.isReflector||mesh.morphTargetInfluences?.length||
    Array.isArray(material)||material.isShaderMaterial||material.transparent||material.transmission>0||!mesh.frustumCulled||mesh.layers.mask!==1||
    mesh.onBeforeRender!==plain.onBeforeRender||mesh.onAfterRender!==plain.onAfterRender||!shownIn(root,mesh))return null;
  const {attributes,drawRange}=geometry,kinds=[];
  if(!attributes.position||!attributes.normal||attributes.tangent||drawRange.start||drawRange.count!==Infinity)return null;
  for(const [name,a] of Object.entries(attributes)){
    if(!a.isBufferAttribute&&!a.isInterleavedBufferAttribute)return null;
    const {owner,array}=storeOf(a);
    if(owner.isInstancedBufferAttribute||owner.isInstancedInterleavedBuffer||owner.usage!==THREE.StaticDrawUsage)return null;   // some shapes are bent by the app
    if((name==="position"||name==="normal")&&!(a.isBufferAttribute&&array instanceof Float32Array))return null;
    kinds.push([name,array.constructor.name,a.itemSize,a.normalized].join(":"));
  }
  return [material.uuid,mesh.renderOrder,mesh.castShadow,mesh.receiveShadow,...kinds.sort()].join("|");
}
function changed(attribute,start,count){
  if(attribute.updateRanges.length>63){attribute.clearUpdateRanges();start=0;count=attribute.array.length;}
  attribute.addUpdateRange(start,count);attribute.needsUpdate=true;
}

class StillParts{
  // Works in slices of a few milliseconds. Nothing is taken out of the picture before everything is ready.
  static async make(root){
    const join=new StillParts(root),groups=new Map();
    root.updateMatrixWorld(true);
    root.traverse(mesh=>{
      const key=mesh.isMesh&&keyOf(root,mesh);if(!key)return;
      if(!groups.has(key))groups.set(key,[]);
      groups.get(key).push(mesh);
    });
    join.base.copy(root.matrixWorld);
    let began=performance.now();
    for(const meshes of groups.values())if(meshes.length>1){
      const set=join.set(meshes);let vertex=0,corner=0;
      for(const mesh of meshes){
        const part=join.part(set,mesh,vertex,corner);
        vertex+=part.vertices;corner+=part.corners;
        if(performance.now()-began>SLICE_MS){await breath();began=performance.now();}
      }
      for(const a of [set.geometry.index,...Object.values(set.geometry.attributes)])storeOf(a).owner.clearUpdateRanges();
    }
    for(const {mesh} of join.sets)root.add(mesh);
    return join;
  }
  constructor(root){
    this.root=root;this.base=new THREE.Matrix4();this.sets=[];this.parts=[];this.working=true;this.drawing=false;
  }
  set(meshes){
    const [first]=meshes,geometry=new THREE.BufferGeometry();let vertices=0,corners=0;
    for(const {geometry:own} of meshes){vertices+=own.attributes.position.count;corners+=(own.index||own.attributes.position).count;}
    for(const [name,a] of Object.entries(first.geometry.attributes))
      geometry.setAttribute(name,storage(a,vertices));
    geometry.setIndex(new THREE.BufferAttribute(new (vertices>65535?Uint32Array:Uint16Array)(corners),1));
    geometry.boundingBox=new THREE.Box3();geometry.boundingSphere=new THREE.Sphere();
    const mesh=new THREE.Mesh(geometry,first.material);
    mesh.name="Still parts "+first.material.name;mesh.visible=false;mesh.raycast=()=>{};
    mesh.renderOrder=first.renderOrder;mesh.castShadow=first.castShadow;mesh.receiveShadow=first.receiveShadow;
    const set={mesh,geometry,joined:0};this.sets.push(set);return set;
  }
  part(set,mesh,vertex,corner){
    const {geometry,material}=mesh,vertices=geometry.attributes.position.count,corners=(geometry.index||geometry.attributes.position).count;
    for(const [name,a] of Object.entries(geometry.attributes))if(name!=="position"&&name!=="normal"){
      const from=storeOf(a),to=storeOf(set.geometry.attributes[name]);
      for(let i=0;i<vertices;i++)for(let k=0;k<a.itemSize;k++)to.array[(vertex+i)*to.step+to.offset+k]=from.array[i*from.step+from.offset+k];
    }
    const part={mesh,set,geometry,material,vertex,vertices,corner,corners,mask:mesh.layers.mask,joined:false,frames:0,wait:STILL,
      world:new Float64Array(mesh.matrixWorld.elements),                                                           // where it was in the last frame
      lies:new Float64Array(matrix.multiplyMatrices(inverse.copy(this.base).invert(),mesh.matrixWorld).elements),  // the same, seen from root
      written:new Float64Array(16).fill(NaN),flipped:false};                                                      // how it lies in the joined mesh
    this.parts.push(part);this.put(part);return part;
  }
  put(part){
    const {set,geometry:own,vertex,vertices,corner,corners}=part,{index,attributes:{position,normal}}=set.geometry;
    matrix.fromArray(part.lies);
    if(differs(part.written,part.lies)){
      turn.getNormalMatrix(matrix);
      for(let i=0;i<vertices;i++){
        p.fromBufferAttribute(own.attributes.position,i).applyMatrix4(matrix);position.setXYZ(vertex+i,p.x,p.y,p.z);
        p.fromBufferAttribute(own.attributes.normal,i).applyMatrix3(turn).normalize();normal.setXYZ(vertex+i,p.x,p.y,p.z);
      }
      part.written.set(part.lies);part.flipped=matrix.determinant()<0;
      changed(normal,vertex*3,vertices*3);
    }
    changed(position,vertex*3,vertices*3);      // in any case: this tells the room culling to look again where the mesh has triangles
    for(let i=0;i<corners;i++){
      const from=part.flipped?i-i%3+(3-i%3)%3:i;
      index.setX(corner+i,vertex+(own.index?own.index.getX(from):from));
    }
    changed(index,corner,corners);
    if(!own.boundingBox)own.computeBoundingBox();
    if(!set.geometry.boundingBox)set.geometry.computeBoundingBox();
    set.geometry.boundingBox.union(box.copy(own.boundingBox).applyMatrix4(matrix)).getBoundingSphere(set.geometry.boundingSphere);
    part.joined=true;set.joined++;
  }
  // Its triangles shrink to a point, which draws nothing.
  take(part){
    const {set,corner,corners,vertex}=part,{index}=set.geometry;
    index.array.fill(vertex,corner,corner+corners);changed(index,corner,corners);
    part.joined=false;set.joined--;part.frames=0;part.wait=Math.min(LONGEST,part.wait*2);
  }
  // Before each picture, when all places are up to date.
  begin(){
    if(!this.working)return;
    if(this.drawing)this.end();                   // the last picture broke off
    const {root,base}=this;let whole=false,ready=false;
    if(!base.equals(root.matrixWorld)){base.copy(root.matrixWorld);whole=true;}
    for(const part of this.parts){
      const {mesh,world}=part,now=mesh.matrixWorld.elements;
      let moved=whole;for(let i=0;!moved&&i<16;i++)moved=now[i]!==world[i];
      if(moved){
        if(!ready){inverse.copy(base).invert();ready=true;}
        world.set(now);const {elements}=matrix.multiplyMatrices(inverse,mesh.matrixWorld);
        if(differs(elements,part.lies)){part.lies.set(elements);part.frames=0;}
      }
      const usual=mesh.material===part.material&&mesh.geometry===part.geometry&&mesh.layers.mask===part.mask&&shownIn(root,mesh);
      if(part.joined){if(!usual||differs(part.written,part.lies))this.take(part);}
      else if(!usual)part.frames=0;
      else if(++part.frames>part.wait)this.put(part);
    }
    this.drawing=true;for(const {joined,mesh} of this.parts)if(joined)mesh.layers.mask=0;
    for(const {mesh,joined} of this.sets)mesh.visible=joined>0;
  }
  end(){
    if(!this.drawing)return;
    this.drawing=false;for(const {mesh} of this.sets)mesh.visible=false;
    for(const {joined,mesh,mask} of this.parts)if(joined)mesh.layers.mask=mask;
  }
  // Every part draws itself again.
  stop(){
    this.working=false;this.end();
    for(const part of this.parts)part.joined=false;
  }
  get stats(){
    return {parts:this.parts.length,joined:this.parts.filter(part=>part.joined).length,meshes:this.sets.length,
      bytes:this.sets.reduce((sum,{geometry})=>sum+[geometry.index,...Object.values(geometry.attributes)].reduce((all,a)=>all+storeOf(a).array.byteLength,0),0)};
  }
}

const scenes=new WeakMap();
function follow(scene){
  if(scenes.has(scene))return scenes.get(scene);
  const joins=new Set(),before=scene.onBeforeRender,after=scene.onAfterRender,here=({root})=>{for(let o=root;o;o=o.parent)if(o===scene)return true;return false;};
  let depth=0;
  scene.onBeforeRender=function(gl,...rest){
    // Mirrors draw the scene again inside a picture; that must not change what the picture itself is made of.
    if(gl?.getRenderTarget?.()===null)depth=0;
    if(depth++===0)for(const join of joins)if(here(join))
      try{join.begin();}catch(error){join.stop();console.warn("The moving parts draw themselves:",error);}
    before.call(this,gl,...rest);
  };
  scene.onAfterRender=function(...rest){
    after.apply(this,rest);
    if(--depth<=0){depth=0;for(const join of joins)join.end();}
  };
  scenes.set(scene,joins);return joins;
}

// root: a home's moving parts with their final materials and light. The joined meshes become children of root, so they are placed,
// counted, owned and disposed of with it. Returns {stats, dispose()}, or null if they can't be joined; then all is drawn as before.
export async function joinStillParts({scene,root}){
  let join;
  try{join=await StillParts.make(root);}catch(error){console.warn("The moving parts draw themselves:",error);return null;}
  const joins=follow(scene);joins.add(join);
  return {root,get stats(){return join.stats;},get parts(){return join.parts;},get sets(){return join.sets;},
    dispose(){join.stop();joins.delete(join);}};
}
