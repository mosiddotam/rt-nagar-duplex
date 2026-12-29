import * as THREE from "three";

export function lowerFacingCeilings(model,elevation){
  model.updateWorldMatrix(true,true);
  const sources=[],result=[];
  model.traverse(mesh=>{
    if(mesh.isMesh&&["ceiling","wall","tile"].includes(mesh.userData.surface))sources.push(mesh);
  });
  for(const source of sources){
    const geometry=source.geometry,index=geometry.getIndex(),positions=geometry.attributes.position;
    const original=index?Array.from(index.array):Array.from({length:positions.count},(_,i)=>i);
    const groups=geometry.groups.length?[...geometry.groups]:[{start:0,count:original.length,materialIndex:0}];
    const lower=[],remaining=[],lowerGroups=[],remainingGroups=[],bounds=new THREE.Box3();
    const points=[new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()],normal=new THREE.Vector3();
    for(const group of groups){
      const starts=[lower.length,remaining.length];
      for(let i=group.start;i<group.start+group.count;i+=3){
        points.forEach((point,corner)=>point.fromBufferAttribute(positions,original[i+corner]).applyMatrix4(source.matrixWorld));
        normal.subVectors(points[1],points[0]).cross(new THREE.Vector3().subVectors(points[2],points[0])).normalize();
        const down=normal.y<-.9&&points.every(point=>point.y<elevation-.01&&point.y>=elevation-.25);
        (down?lower:remaining).push(original[i],original[i+1],original[i+2]);
        if(down)for(const point of points)bounds.expandByPoint(point);
      }
      if(lower.length>starts[0])lowerGroups.push({start:starts[0],count:lower.length-starts[0],materialIndex:group.materialIndex});
      if(remaining.length>starts[1])remainingGroups.push({start:starts[1],count:remaining.length-starts[1],materialIndex:group.materialIndex});
    }
    if(!lower.length)continue;
    const mesh=source.clone(false);mesh.geometry=geometry.clone();
    mesh.name="Lower-facing ceiling";mesh.userData.surface="lower-facing ceiling";
    mesh.geometry.setIndex(lower);mesh.geometry.clearGroups();
    for(const group of lowerGroups)mesh.geometry.addGroup(group.start,group.count,group.materialIndex);
    geometry.setIndex(remaining);geometry.clearGroups();
    for(const group of remainingGroups)geometry.addGroup(group.start,group.count,group.materialIndex);
    source.parent.add(mesh);
    result.push({mesh,center:bounds.getCenter(new THREE.Vector3())});
  }
  return result;
}

export function moveHingePivot(object,point){
  if(!object.isMesh)throw Error("A re-hinged lid must be a mesh");
  object.updateWorldMatrix(true,false);
  const shift=object.worldToLocal(point.clone());
  object.geometry=object.geometry.clone().translate(-shift.x,-shift.y,-shift.z);
  object.position.copy(object.parent?object.parent.worldToLocal(point.clone()):point);
  object.updateWorldMatrix(true,false);
}
