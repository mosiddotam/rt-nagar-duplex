import * as THREE from "three";

function connectedPieces(source){
  source.updateWorldMatrix(true,false);
  const geometry=source.geometry,index=geometry.getIndex(),position=geometry.attributes.position;
  const count=(index?index.count:position.count)/3,parents=Array.from({length:count},(_,i)=>i);
  const owners=new Map(),triangles=[];
  function root(i){while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}return i;}
  for(let face=0;face<count;face++){
    const points=[];
    for(let corner=0;corner<3;corner++){
      const i=index?index.getX(face*3+corner):face*3+corner;
      const point=new THREE.Vector3().fromBufferAttribute(position,i).applyMatrix4(source.matrixWorld);
      const key=point.toArray().map(value=>Math.round(value*10000)).join(",");
      if(owners.has(key))parents[root(face)]=root(owners.get(key));
      else owners.set(key,face);
      points.push(point);
    }
    triangles.push(points);
  }
  const pieces=new Map();
  triangles.forEach((points,face)=>{
    const id=root(face);
    if(!pieces.has(id))pieces.set(id,{bounds:new THREE.Box3(),faces:[]});
    const piece=pieces.get(id);piece.faces.push(face);
    for(const point of points)piece.bounds.expandByPoint(point);
  });
  return [...pieces.values()];
}

export function mirrorPieces(source){
  return connectedPieces(source).map(piece=>piece.bounds);
}

export function trimMirrorBackings(model,mirror){
  const keep=(mirror.panelBounds||mirror.bounds).clone().expandByScalar(.1);
  const discarded=mirror.coveredPieces>1?[...mirror.unused,mirror.bounds]:mirror.unused;
  const unused=discarded.map(bounds=>bounds.clone().expandByScalar(.1));
  model.traverse(source=>{
    if(!source.isMesh||source.userData.surface!=="metal")return;
    const removed=new Set();
    for(const {bounds,faces} of connectedPieces(source)){
      const size=bounds.getSize(new THREE.Vector3());
      const panel=size.y>.4&&Math.max(size.x,size.z)>.3&&Math.min(size.x,size.z)<.08;
      if(panel&&!keep.containsBox(bounds)&&unused.some(box=>box.containsBox(bounds))){
        for(const face of faces)removed.add(face);
      }
    }
    if(!removed.size)return;
    const geometry=source.geometry,index=geometry.getIndex();
    const original=index?Array.from(index.array):Array.from({length:geometry.attributes.position.count},(_,i)=>i);
    const groups=geometry.groups.length?[...geometry.groups]:[{start:0,count:original.length,materialIndex:0}];
    const indices=[];geometry.clearGroups();
    for(const group of groups){
      const start=indices.length;
      for(let i=group.start;i<group.start+group.count;i+=3){
        if(!removed.has(i/3))indices.push(original[i],original[i+1],original[i+2]);
      }
      if(indices.length>start)geometry.addGroup(start,indices.length-start,group.materialIndex);
    }
    geometry.setIndex(indices);
  });
}

function mountedPanel(bounds,room,walls,margin=0,strict=true){
  const size=bounds.getSize(new THREE.Vector3()),center=bounds.getCenter(new THREE.Vector3());
  const eastWest=size.x<size.z,sign=Math.sign(eastWest?room.x-center.x:room.z-center.z)||1;
  if(eastWest)center.x+=sign*(size.x/2+.002);
  else center.z+=sign*(size.z/2+.002);
  const sourceSpan=eastWest?size.z:size.x,width=sourceSpan+margin*2,height=size.y+margin*2;
  const corners=[center];
  for(const horizontal of [-1,1])for(const vertical of [-1,1]){
    const point=center.clone();point.y+=vertical*height/2;
    if(eastWest)point.z+=horizontal*width/2;else point.x+=horizontal*width/2;
    corners.push(point);
  }
  const wallDistance=Math.max(...corners.map(point=>Math.min(...walls.map(wall=>wall.distanceToPoint(point)))));
  if(strict&&wallDistance>.03)throw Error(`Mirror panel is not attached to a wall: ${wallDistance.toFixed(4)} m`);
  return {center,width,height,pieceWidth:width,sourceSpan,frameMargin:margin,wallDistance,
    panelBounds:new THREE.Box3().setFromPoints(corners),clippedToWall:false,
    rotation:eastWest?sign*Math.PI/2:sign<0?Math.PI:0};
}

function wallFittedPanel(bounds,room,walls,margin,required=true){
  const full=mountedPanel(bounds,room,walls,margin,false);
  const size=bounds.getSize(new THREE.Vector3()),axis=size.x<size.z?"x":"z",horizontal=axis==="x"?"z":"x";
  if(full.wallDistance<=.03&&walls.some(wall=>
    full.center[axis]>=wall.min[axis]-.03&&full.center[axis]<=wall.max[axis]+.03&&
    ["y",horizontal].every(dimension=>full.panelBounds.min[dimension]>=wall.min[dimension]+.003&&
      full.panelBounds.max[dimension]<=wall.max[dimension]-.003)))return full;
  const candidates=[];
  for(const wall of walls){
    if(full.center[axis]<wall.min[axis]-.03||full.center[axis]>wall.max[axis]+.03)continue;
    const clipped=full.panelBounds.clone();
    for(const dimension of ["y",horizontal]){
      clipped.min[dimension]=Math.max(clipped.min[dimension],wall.min[dimension]+.003);
      clipped.max[dimension]=Math.min(clipped.max[dimension],wall.max[dimension]-.003);
    }
    const width=clipped.max[horizontal]-clipped.min[horizontal],height=clipped.max.y-clipped.min.y;
    if(width>=.2&&height>=.18)candidates.push({bounds:clipped,area:width*height});
  }
  candidates.sort((a,b)=>b.area-a.area);
  if(!candidates.length){
    const reason="The legacy mirror footprint crosses an opening and has no clear solid-wall mounting area";
    if(required)throw Error(reason);
    return {deferred:{reason,sourceBounds:[bounds.min.toArray(),bounds.max.toArray()]}};
  }
  const fitted=mountedPanel(candidates[0].bounds,room,walls);
  return {...fitted,sourceSpan:full.sourceSpan,frameMargin:full.frameMargin,clippedToWall:true};
}

export function mirrorArtPanels(mirror,room,walls){
  const panels=[],deferred=[];
  for(const bounds of mirror.unused){
    const result=wallFittedPanel(bounds,room,walls,.05,false);
    if(result.deferred)deferred.push(result.deferred);else panels.push(result);
  }
  return {panels,deferred};
}

function nativeSurface(source,panel){
  const inverse=new THREE.Matrix4().compose(panel.center,
    new THREE.Quaternion().setFromEuler(new THREE.Euler(0,panel.rotation,0)),new THREE.Vector3(1,1,1)).invert();
  const geometry=source.geometry,index=geometry.getIndex(),position=geometry.attributes.position,faces=[];
  for(let offset=0;offset<(index?index.count:position.count);offset+=3){
    const points=[0,1,2].map(corner=>new THREE.Vector3().fromBufferAttribute(position,index?index.getX(offset+corner):offset+corner)
      .applyMatrix4(source.matrixWorld).applyMatrix4(inverse));
    const normal=points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]));
    if(normal.lengthSq()<1e-16||Math.abs(normal.normalize().z)<.99)continue;
    faces.push({points,depth:points.reduce((sum,point)=>sum+point.z,0)/3,reverse:normal.z<0});
  }
  if(!faces.length)throw Error("A native mirror needs a planar reflective face");
  const depth=Math.max(...faces.map(face=>face.depth)),vertices=[];
  for(const face of faces){
    if(Math.abs(face.depth-depth)>.0001)continue;
    for(const corner of face.reverse?[0,2,1]:[0,1,2]){
      const point=face.points[corner];vertices.push(point.x,point.y,0);
    }
  }
  const surface=new THREE.BufferGeometry();
  surface.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));
  surface.computeVertexNormals();surface.computeBoundingBox();surface.computeBoundingSphere();
  return surface;
}

export function roomMirror(source,basin,room,walls,{native=false}={}){
  if(native){
    const bounds=new THREE.Box3().setFromObject(source),size=bounds.getSize(new THREE.Vector3());
    if(bounds.isEmpty()||size.y<=0||Math.max(size.x,size.z)<=0)
      throw Error("A native mirror needs a nonempty upright surface");
    const pieces=mirrorPieces(source).length;
    const panel=mountedPanel(bounds,room,walls,0,false);
    return {...panel,surface:nativeSurface(source,panel),pieces,coveredPieces:pieces,bounds,unused:[]};
  }
  if(!basin)throw Error("A mirror needs a basin to select its own wall piece");
  const r=basin.rect,eastWest=["E","W"].includes(basin.back);
  const anchor=new THREE.Vector3(
    basin.back==="E"?r[2]:basin.back==="W"?r[0]:(r[0]+r[2])/2,
    0,-(basin.back==="N"?r[3]:basin.back==="S"?r[1]:(r[1]+r[3])/2));
  const allPieces=mirrorPieces(source),pieces=allPieces.filter(bounds=>{
    const size=bounds.getSize(new THREE.Vector3());
    return size.y>.1&&Math.max(size.x,size.z)>.1&&(size.x<size.z)===eastWest;
  });
  if(!pieces.length)throw Error("No mirror piece matches the basin's wall");
  pieces.sort((a,b)=>{
    const distance=bounds=>bounds.distanceToPoint(anchor.clone().setY(bounds.getCenter(new THREE.Vector3()).y));
    return distance(a)-distance(b);
  });
  const primary=pieces[0],axis=eastWest?"x":"z",plane=primary.getCenter(new THREE.Vector3())[axis];
  const covered=pieces.filter(piece=>Math.abs(piece.getCenter(new THREE.Vector3())[axis]-plane)<.025&&
    primary.clone().expandByScalar(.025).intersectsBox(piece));
  const bounds=primary.clone();
  for(const piece of covered)bounds.union(piece);
  const panel=covered.length>1?wallFittedPanel(bounds,room,walls,.03):mountedPanel(bounds,room,walls);
  return {...panel,pieces:allPieces.length,
    coveredPieces:covered.length,bounds,unused:allPieces.filter(piece=>!covered.includes(piece))};
}
