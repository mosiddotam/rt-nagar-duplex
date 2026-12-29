const remove=(list,gone)=>{
  let count=0;
  for(const entry of list)if(!gone.has(entry))list[count++]=entry;
  list.length=count;
};

export function namespaceTypicalModel(root,floor){
  if(!/^F[123]$/.test(floor))throw Error("Unknown model floor: "+floor);
  root.traverse(object=>{
    const room=object.userData.room;
    if(room===undefined)return;
    if(typeof room!=="string"||!room.startsWith("T-")&&!room.startsWith(floor+"-"))
      throw Error("Typical model contains a foreign room: "+room);
    object.userData.room=room.replace(/^T-/,floor+"-");
  });
  return root;
}

export function placeTypicalRoomModel(root,definition){
  if(!definition.template_id)return root;
  if(root.userData.placedTypicalFloor!==undefined){
    if(root.userData.placedTypicalFloor!==definition.floor)
      throw Error("A prepared room cannot be shared between floors");
    return root;
  }
  namespaceTypicalModel(root,definition.floor);
  root.position.y+=definition.elevation;
  root.userData.placedTypicalFloor=definition.floor;
  return root;
}

// Keep app loaders/reflections in their existing pipeline, but give each staged
// floor private descriptors, material factories and solids until atomic mounting.
export function createAppFloorRooms({THREE,scene,metadata,roomModels,packs,doorItems,
  solidMeshes,bakedAccessoryProbes,mirrorChecks,roomShades,
  loadRooms,convertMoving,warmMoving,warmSolids,syncInteractions,relight,cancelRoomJobs,measureResident}){
  if(![loadRooms,convertMoving,warmMoving,warmSolids,syncInteractions,relight,cancelRoomJobs,measureResident]
    .every(value=>typeof value==="function"))
    throw Error("Typical rooms require all app preparation and cleanup hooks");
  const keptLights=new Map();
  return ({floor,home,definitions,scope})=>{
    if(!home||home.floor!==floor)throw Error("Typical room plan does not match its floor");
    const ids=new Set(definitions.map(definition=>definition.id));
    if(ids.size!==definitions.length||definitions.some(definition=>roomModels.has(definition.id)))
      throw Error("Typical room descriptors are duplicate or already registered");
    const root=scope.root(new THREE.Group()),solids=[],descriptors=new Map();
    root.name=floor+" staged home";
    let mounted=false,disposed=false,moving=null,still=null;
    // Comes with the first home, not with the start of the app. Without it all parts draw themselves, as before.
    const joiner=import("./typical-batch.mjs").catch(error=>{console.warn("The moving parts draw themselves:",error);return null;});
    const assertLive=()=>{if(disposed)throw Error("Typical room stage is disposed");};
    for(const definition of definitions){
      const model=scope.root(new THREE.Group());model.name=definition.id;model.visible=false;
      root.add(model);
      const own={definition,model,loaded:false,modelReady:false,presented:false,
        resources:scope,floorMounted:false,floorSolids:solids,floorPlan:home.level,floorColliders:home.colliders};
      descriptors.set(definition.id,own);roomModels.set(definition.id,own);
    }
    function unmount(){
      if(!mounted)return;
      mounted=false;
      for(const room of descriptors.values())room.floorMounted=false;
      keptLights.set(floor,new Map(packs.filter(pack=>ids.has(pack.name))
        .map(pack=>[pack.name,pack.disabled])));
      root.removeFromParent();
      remove(solidMeshes,new Set(solids));
      remove(metadata.pack_manifest,new Set(definitions));
    }
    function ownRoomResources(){
      for(const pack of packs)if(ids.has(pack.name)){
        scope.own(pack.target);scope.own(pack.blend);
        for(const texture of pack.encoded)scope.own(texture);
      }
      for(const own of descriptors.values()){
        if(own.environmentTarget)scope.own(own.environmentTarget);
        own.model.traverse(object=>{
          if(object.isReflector)scope.own(object.getRenderTarget());
        });
      }
    }
    return {
      async load(){
        assertLive();
        const results=await Promise.allSettled(definitions.map(definition=>
          scope.task(()=>loadRooms([definition]))));
        const errors=results.filter(result=>result.status==="rejected").map(result=>result.reason);
        if(errors.length)throw new AggregateError(errors,"Typical room loading failed: "+floor);
        await warmSolids(solids);
        ownRoomResources();
      },
      async prepareMoving(object){
        assertLive();
        namespaceTypicalModel(object,floor);moving=object;
        convertMoving(object);
        await warmMoving(object,definitions);
        const meshes=[];object.traverse(part=>{if(part.isMesh)meshes.push(part);});
        await warmSolids(meshes);
        // Last of all: parts with their final materials and light that lie still are drawn together.
        still=await (await joiner)?.joinStillParts({scene,root:object});
        if(disposed)still?.dispose();
      },
      convertMoving,
      // What is about to come into the scene: [mesh, its place there]. The rooms lie in their place already. Null once nobody waits for this home.
      comingRooms(){
        if(disposed)return null;
        root.updateMatrixWorld(true);
        const parts=[];root.traverse(part=>{if(part.isMesh)parts.push([part,part.matrixWorld.clone()]);});return {parts,stopped:()=>disposed};
      },
      // The same for the moving parts, with the leaves of the room doors and the axis across each. at(run) holds them in their place on this
      // floor while run() works; afterwards they lie as before.
      comingParts(){
        if(disposed)return null;
        const parts=[],leaves=[],doors=new Map(home.items.filter(item=>item.kind==="door"&&!item.subtype&&!item.glazed).map(item=>[item.node,item.rect]));
        const at=run=>{const {y}=moving.position;moving.position.y=home.z;moving.updateMatrixWorld(true);try{return run();}finally{moving.position.y=y;moving.updateMatrixWorld(true);}};
        at(()=>moving.traverse(part=>{
          if(part.isMesh)parts.push([part,part.matrixWorld.clone()]);
          const r=doors.get(floor+" "+part.userData.name);if(r)leaves.push([part,r[2]-r[0]>r[3]-r[1]?1:0]);
        }));
        return {parts,leaves,at,stopped:()=>disposed};
      },
      frontDoor:()=>doorItems.find(item=>item.id===floor+" entrance_door/entrance_leaf#0"),
      mount(){
        assertLive();
        if(mounted)return;
        if([...descriptors.values()].some(room=>!room.loaded||!room.furniture)||!moving)
          throw Error("Cannot mount an incomplete typical home: "+floor);
        for(const pack of packs)if(ids.has(pack.name)){
          const disabled=keptLights.get(floor)?.get(pack.name);
          if(disabled!==undefined)pack.disabled=disabled;
        }
        scene.add(root);root.updateMatrixWorld(true);
        metadata.pack_manifest.push(...definitions);solidMeshes.push(...solids);
        for(const room of descriptors.values())room.floorMounted=true;
        mounted=true;
      },
      unmount,
      relight:()=>{syncInteractions();relight(ids);},
      residentBytes:async object=>measureResident({roots:[root,object],
        packs:packs.filter(pack=>ids.has(pack.name)),rooms:[...descriptors.values()],
        materials:scope.materials,extraTextures:await Promise.all(scope.pack.textures.values())}),
      dispose(){
        if(disposed)return;
        const errors=[];
        still?.dispose();
        try{unmount();}catch(error){errors.push(error);}
        try{cancelRoomJobs(ids);}catch(error){errors.push(error);}
        // Reflection jobs must be detached before their targets or materials go.
        try{ownRoomResources();}catch(error){errors.push(error);}
        remove(packs,new Set(packs.filter(pack=>ids.has(pack.name))));
        remove(bakedAccessoryProbes,new Set(bakedAccessoryProbes.filter(probe=>ids.has(probe.definition.id))));
        remove(mirrorChecks,new Set(mirrorChecks.filter(check=>ids.has(check.roomId))));
        for(const [id,own] of descriptors){
          if(roomModels.get(id)===own)roomModels.delete(id);
          roomShades.delete(id);
        }
        root.removeFromParent();disposed=true;
        if(errors.length)throw new AggregateError(errors,"Typical room cleanup failed: "+floor);
      },
    };
  };
}
