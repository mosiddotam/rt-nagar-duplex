import * as THREE from "three";

export async function loadWallArt({loader,metadata,roomModels,basic,probes}){
  const response=await fetch("./assets/wall-art.json");
  if(!response.ok)throw Error("Wall artwork placement table could not load");
  const design=await response.json();
  const loaded=await loader.loadAsync("./assets/wall-art.glb");
  const checks=[];
  for(const item of design.paintings){
    if(metadata.pack_manifest.find(pack=>pack.id===item.pack)?.indian)continue;
    const object=loaded.scene.getObjectByName(item.id);
    const room=roomModels.get(item.pack);
    if(!object||!room)throw Error("Missing wall artwork or room: "+item.id);
    const definition=metadata.pack_manifest.find(pack=>pack.id===item.pack);
    const walls=metadata.colliders.filter(wall=>wall.name.startsWith(definition.floor+" wall"));
    const [x,y,height]=item.center,[width,frameHeight,depth]=item.frame;
    const face=item.wall_face??(item.wall==="E"?x:y);
    const along=item.wall==="E"?y:x;
    const wall=walls.find(wall=>{
      const r=wall.rect,plane=item.wall==="E"?r[0]:r[1];
      const lo=item.wall==="E"?r[1]:r[0],hi=item.wall==="E"?r[3]:r[2];
      return Math.abs(plane-face)<.001&&along-width/2>=lo-.001&&along+width/2<=hi+.001&&
        height-frameHeight/2>=wall.z0-definition.elevation&&height+frameHeight/2<=wall.z1-definition.elevation;
    });
    if(!wall)throw Error("Artwork does not fit one solid wall face: "+item.id);
    if(depth>.03)throw Error("Artwork frame is too far proud: "+item.id);
    if(along-width/2<item.wall_span[0]||along+width/2>item.wall_span[1])
      throw Error("Artwork exceeds its clear wall piece: "+item.id);
    if(item.center_rule!=="bed"&&Math.abs(along-(item.wall_span[0]+item.wall_span[1])/2)>.01)
      throw Error("Artwork is not centred on its wall piece: "+item.id);
    object.updateWorldMatrix(true,true);
    const actual=object.getWorldPosition(new THREE.Vector3());
    const expected=new THREE.Vector3(x,definition.elevation+height,-y);
    if(actual.distanceTo(expected)>.0001)throw Error("Artwork model differs from placement table: "+item.id);
    const normal=new THREE.Vector3(0,0,1).transformDirection(object.matrixWorld);
    const expectedNormal=item.wall==="E"?new THREE.Vector3(-1,0,0):new THREE.Vector3(0,0,1);
    if(normal.distanceTo(expectedNormal)>.0001)throw Error("Artwork is not level on its wall: "+item.id);
    const actualGap=item.wall==="E"?face-actual.x:face+actual.z;
    if(Math.abs(actualGap-(item.surface_thickness||0))>.0001)
      throw Error("Artwork back is not on its wall finish: "+item.id);
    basic(object);
    object.traverse(mesh=>{
      if(!mesh.isMesh)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        material.userData.unbakedAccessory=true;
        if(material.map){material.map.anisotropy=4;material.map.needsUpdate=true;}
      }
      probes.push({mesh,definition});
    });
    room.model.add(object);
    checks.push({id:item.id,pack:item.pack,title:item.title,center:item.center,frame:item.frame,
      source:item.source,wall:wall.name,wallFace:face,backGap:actualGap-(item.surface_thickness||0),accentThickness:item.surface_thickness||0,
      level:true,centerRule:item.center_rule});
  }
  return checks;
}
