import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {move,blocked,interactionCollision,EYE_HEIGHT} from "./physics.mjs";

const $=id=>document.getElementById(id);
const startedAt=performance.now();
const renderer=new THREE.WebGLRenderer({canvas:$("scene"),antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=.9;
const scene=new THREE.Scene();
scene.background=new THREE.Color("#a0bac7");
const camera=new THREE.PerspectiveCamera(65,innerWidth/innerHeight,.04,120);
const loader=new GLTFLoader();
const textures=new THREE.TextureLoader();
const atlasScene=new THREE.Scene();
const atlasCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const atlasQuad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));
atlasScene.add(atlasQuad);
const packs=[], doorItems=[], keys=new Set(), bones=[];
const state={position:[9.7,5.35,0],yaw:-Math.PI/2,pitch:.12,mode:"third",
  entered:false,menu:false,sitting:null,preset:"evening",fire:true,sound:false,
  mouseSpeed:1.2,avatar:null,flames:null,frameCount:0,seconds:0,ready:false};
let metadata, noticeTimer, nearest, drag=null, audio, gait=0;
const solidMeshes=[];
const cast=new THREE.Raycaster();
const v=(x,y,z)=>new THREE.Vector3(x,z,-y);
function notify(text,ms=5000){
  $("notice").textContent=text;$("notice").style.display="block";
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$("notice").style.display="none",ms);
}
function progress(value,text){$("loading").value=value;$("load-status").textContent=text;}
function basic(root){
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    const convert=m=>new THREE.MeshBasicMaterial({color:m.color,map:m.map,
      transparent:m.transparent,opacity:m.opacity,alphaTest:m.alphaTest,side:THREE.DoubleSide});
    obj.material=Array.isArray(obj.material)?obj.material.map(convert):convert(obj.material);
  });
}
function color(kelvin){
  if(kelvin===5500)return new THREE.Color(1,.97,.92);
  if(kelvin===1800)return new THREE.Color(1,.38,.09);
  return new THREE.Color(1,.76,.49);
}
function blendLights(){
  const settings={
    evening:[.04,1.15,1.15,state.fire?1.5:0],
    day:[.7,.3,.3,state.fire?.4:0],
    night:[0,1.4,1.4,state.fire?2:0],
  }[state.preset];
  for(const pack of packs){
    const u=pack.blend.uniforms;
    for(let i=0;i<4;i++)u["c"+i].value.copy(color(i===0?5500:i===3?1800:3000)).multiplyScalar(settings[i]);
    atlasQuad.material=pack.blend;
    renderer.setRenderTarget(pack.target);renderer.render(atlasScene,atlasCamera);
    renderer.setRenderTarget(null);
  }
  scene.background.set(state.preset==="day"?"#a0bac7":state.preset==="evening"?"#637786":"#182635");
  if(state.flames)state.flames.visible=state.fire;
  $("fire").checked=state.fire;
  document.querySelectorAll("[data-preset]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.preset===state.preset)));
}
async function loadPack(name){
  const model=await loader.loadAsync(`./assets/${name}.glb`);
  const maps=await Promise.all(["day","lower","upper","fire"].map(async group=>{
    const texture=await textures.loadAsync(`./assets/${name}-${group}.png`);
    texture.flipY=false;texture.colorSpace=THREE.SRGBColorSpace;
    return texture;
  }));
  const target=new THREE.WebGLRenderTarget(512,512,{depthBuffer:false});
  const uniforms={};
  maps.forEach((t,i)=>{uniforms["t"+i]={value:t};uniforms["c"+i]={value:new THREE.Color()};});
  const blend=new THREE.ShaderMaterial({uniforms,
    vertexShader:"varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:`varying vec2 uv0;
      uniform sampler2D t0,t1,t2,t3;uniform vec3 c0,c1,c2,c3;
      void main(){vec3 light=texture2D(t0,uv0).rgb*c0+texture2D(t1,uv0).rgb*c1+
        texture2D(t2,uv0).rgb*c2+texture2D(t3,uv0).rgb*c3;
        gl_FragColor=vec4(vec3(.07)+light,1.);}`});
  model.scene.traverse(obj=>{
    if(!obj.isMesh)return;
    obj.material=new THREE.MeshBasicMaterial({vertexColors:true,map:target.texture,side:THREE.DoubleSide});
    solidMeshes.push(obj);
  });
  scene.add(model.scene);packs.push({name,target,blend});
  blendLights();
}
async function load(){
  try{
    metadata=await fetch("./assets/metadata.json").then(r=>{if(!r.ok)throw Error("Missing scene metadata");return r.json();});
    progress(8,"Opening the lower level...");
    await loadPack("F4");progress(35,"The living, dining and kitchen are ready...");
    updateCamera();renderer.render(scene,camera);
    await loadPack("F5");progress(55,"Opening the upper rooms...");
    await loadPack("terrace");progress(72,"Preparing the terrace...");
    const interactions=await loader.loadAsync("./assets/interactions.glb");
    basic(interactions.scene);scene.add(interactions.scene);
    for(const item of metadata.interactives){
      const object=interactions.scene.getObjectByName(item.id.replaceAll(" ","_")) ||
        interactions.scene.getObjectByName(item.id);
      if(!object)throw Error(`Missing operable object: ${item.id}`);
      doorItems.push({...item,object,rest:object.quaternion.clone(),origin:object.position.clone(),progress:0,target:0});
      solidMeshes.push(object);
    }
    progress(82,"Preparing your visitor...");
    const visitor=await loader.loadAsync("./assets/visitor.glb");
    basic(visitor.scene);
    state.avatar=new THREE.Group();state.avatar.add(visitor.scene);scene.add(state.avatar);
    visitor.scene.traverse(obj=>{if(obj.isBone)bones.push({obj,rest:obj.quaternion.clone()});});
    scene.updateMatrixWorld(true);
    for(const bone of bones){
      if(!bone.obj.name.toLowerCase().includes("upperarm"))continue;
      const child=bone.obj.children.find(obj=>obj.isBone);if(!child)continue;
      const direction=child.getWorldPosition(new THREE.Vector3()).sub(bone.obj.getWorldPosition(new THREE.Vector3()));
      const angle=-(Math.atan2(Math.abs(direction.x),-direction.y)-.08)*Math.sign(direction.x);
      const world=bone.obj.getWorldQuaternion(new THREE.Quaternion());
      const local=world.clone().invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),angle)).multiply(world);
      bone.obj.quaternion.multiply(local);bone.rest.copy(bone.obj.quaternion);
    }
    const flames=await loader.loadAsync("./assets/flames.glb");
    basic(flames.scene);state.flames=flames.scene;scene.add(flames.scene);
    state.flames.traverse(obj=>{if(obj.isMesh)obj.userData.restScale=obj.scale.clone();});
    setupPlaces();
    progress(95,"Finishing the lighting...");
    blendLights();updateCamera();
    await renderer.compileAsync(scene,camera);
    renderer.render(scene,camera);
    state.ready=true;state.loadMs=performance.now()-startedAt;
    progress(100,"Your duplex is ready.");$("enter").disabled=false;
  }catch(error){
    progress(0,"The viewer could not load: "+error.message);
    notify("Local viewer load failed: "+error.message,60000);
    console.error(error);
  }
}
function doorsBlock(p){
  return doorItems.some(d=>interactionCollision(p,d,d.progress));
}
function roomAt(p){
  const level=metadata?.layout.levels.find(l=>l.id===(p[2]>=2?"F5":"F4"));
  const room=level?.rooms.find(r=>p[0]>r.rect[0]&&p[0]<r.rect[2]&&p[1]>r.rect[1]&&p[1]<r.rect[3]);
  return room?.name || (p[2]>2?"Terrace":"Private stair");
}
const places=[];
function setupPlaces(){
  for(const level of metadata.layout.levels){
    for(const room of level.rooms){
      if(["Lift","Core lobby","Building stair","Theater entry","Upper hall","Hall"].includes(room.name))continue;
      const r=room.rect,center=[(r[0]+r[2])/2,(r[1]+r[3])/2,level.elevation],candidates=[];
      for(let x=r[0]+.35;x<r[2]-.3;x+=.25)for(let y=r[1]+.35;y<r[3]-.3;y+=.25){
        const p=[x,y,level.elevation];if(!blocked(p,metadata.colliders)&&!doorsBlock(p))candidates.push(p);
      }
      candidates.sort((a,b)=>Math.hypot(a[0]-center[0],a[1]-center[1])-Math.hypot(b[0]-center[0],b[1]-center[1]));
      if(candidates.length)places.push({label:level.id+" / "+room.name,position:candidates[0]});
    }
  }
  places.push({label:"Terrace / swing",position:[2.8,4.6,3]},
    {label:"Terrace / gazebo",position:[6,7.8,3]},
    {label:"Terrace / BBQ",position:[9.2,2.7,3]});
  places.forEach((p,i)=>{const option=document.createElement("option");option.value=String(i);option.textContent=p.label;$("go-to").append(option);});
}
function setMenu(value){
  state.menu=value;$("menu").hidden=!value;keys.clear();
  if(value){document.exitPointerLock?.();$("close-menu").focus();}
}
function interactionDistance(item){
  return Math.hypot(state.position[0]-(item.rect[0]+item.rect[2])/2,state.position[1]-(item.rect[1]+item.rect[3])/2,
    state.position[2]-(item.floor==="F4"?0:3));
}
function closest(){
  const items=doorItems.map(d=>({type:"door",item:d,distance:interactionDistance(d)}));
  const pit=metadata.layout.amenities.firepit.center;
  items.push({type:"fire",distance:Math.hypot(state.position[0]-pit[0],state.position[1]-pit[1],state.position[2]-3)});
  return items.sort((a,b)=>a.distance-b.distance).find(i=>i.distance<1.55);
}
function seats(){
  const result=[];
  for(const level of metadata.layout.levels)for(const f of level.furniture){
    if(!["sofa","chair","bed","armchair","recliner"].includes(f.type)||!f.rect)continue;
    result.push({name:level.id+" "+f.type,position:[(f.rect[0]+f.rect[2])/2,(f.rect[1]+f.rect[3])/2,level.elevation],yaw:0});
  }
  const a=metadata.layout.amenities;
  result.push({name:"north-facing swing",position:[(a.swing.bench_rect[0]+a.swing.bench_rect[2])/2,(a.swing.bench_rect[1]+a.swing.bench_rect[3])/2,3],yaw:0});
  result.push({name:"gazebo sofa",position:[3.9,8.7,3],yaw:Math.PI});
  return result;
}
function nearbySeat(){
  return seats().map(s=>({...s,distance:Math.hypot(state.position[0]-s.position[0],state.position[1]-s.position[1],state.position[2]-s.position[2])}))
    .sort((a,b)=>a.distance-b.distance).find(s=>s.distance<1.5);
}
function tone(kind){
  if(!state.sound)return;
  audio ||= new AudioContext();
  if(audio.state==="suspended")audio.resume();
  const oscillator=audio.createOscillator(),gain=audio.createGain();
  oscillator.type="triangle";oscillator.frequency.value=kind==="step"?75:kind==="sit"?130:210;
  gain.gain.setValueAtTime(.035,audio.currentTime);
  gain.gain.exponentialRampToValueAtTime(.001,audio.currentTime+.12);
  oscillator.connect(gain);gain.connect(audio.destination);oscillator.start();oscillator.stop(audio.currentTime+.13);
}
function interact(){
  const candidate=closest();if(!candidate)return;
  if(candidate.type==="fire"){state.fire=!state.fire;blendLights();notify(state.fire?"Gazebo fire on - visual concept only":"Gazebo fire off");tone("door");return;}
  const item=candidate.item;
  if(item.locked){notify("Shared building core: outside this duplex walkthrough.");return;}
  item.target=item.target>.5?0:1;tone("door");
}
function sit(){
  if(state.sitting){state.position=[...state.sitting.previous];state.sitting=null;tone("sit");return;}
  const seat=nearbySeat();if(!seat)return;
  state.sitting={...seat,previous:[...state.position]};state.position=[...seat.position];state.yaw=seat.yaw;tone("sit");
}
function updateDoors(dt){
  for(const item of doorItems){
    const next=THREE.MathUtils.damp(item.progress,item.target,6,dt);
    if(!state.sitting&&interactionCollision(state.position,item,next)&&!interactionCollision(state.position,item,item.progress)){
      item.target=item.progress;notify("Step clear of the moving door or drawer.");continue;
    }
    item.progress=next;
    if(item.kind==="door"){
      item.object.quaternion.copy(item.rest).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),item.angle*next));
    }else item.object.position.copy(item.origin).addScaledVector(v(...item.delta),next);
  }
}
function animateAvatar(moving,dt){
  if(!state.avatar)return;
  gait+=moving?dt*8:0;
  state.avatar.position.copy(v(...state.position));
  if(state.sitting)state.avatar.position.y+=.40;
  state.avatar.rotation.y=state.yaw;
  state.avatar.visible=state.mode==="third";
  for(const bone of bones){
    const n=bone.obj.name.toLowerCase(),right=n.endsWith(".r")||n.endsWith("_r")||n.includes("right");
    let angle=0;
    if(n.includes("thigh")||n.includes("upperleg"))angle=state.sitting?-1.3:moving?Math.sin(gait+(right?Math.PI:0))*.32:0;
    if(n.includes("shin")||n.includes("calf")||n.includes("lowerleg"))angle=state.sitting?1.3:moving?Math.max(0,-Math.sin(gait+(right?Math.PI:0)))*.45:0;
    if(n.includes("upperarm")||n.includes("upper_arm"))angle=moving?Math.sin(gait+(right?0:Math.PI))*.18:0;
    bone.obj.quaternion.copy(bone.rest).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),angle));
  }
}
function updateCamera(){
  const head=v(state.position[0],state.position[1],state.position[2]+(state.sitting?1.3:EYE_HEIGHT));
  const forward=new THREE.Vector3(Math.sin(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch),-Math.cos(state.yaw)*Math.cos(state.pitch));
  if(state.mode==="first"){camera.position.copy(head);camera.lookAt(head.clone().add(forward));return;}
  const offset=forward.clone().multiplyScalar(-2.65);offset.y+=.35;
  scene.updateMatrixWorld(true);
  cast.set(head,offset.clone().normalize());cast.far=offset.length();
  const hits=cast.intersectObjects(solidMeshes,false).filter(h=>h.distance>.025);
  const distance=hits.length?Math.max(.12,hits[0].distance-.12):offset.length();
  camera.position.copy(head).add(offset.normalize().multiplyScalar(distance));
  camera.lookAt(head.clone().add(forward.clone().multiplyScalar(1.4)));
}
let last=performance.now(),stepClock=0,frames=0,fpsStart=last;
function frame(now){
  requestAnimationFrame(frame);
  const dt=Math.min((now-last)/1000,.05);last=now;
  let moving=false;
  if(metadata&&state.entered&&!state.menu){
    if(!state.sitting){
      const side=(keys.has("KeyD")?1:0)-(keys.has("KeyA")?1:0);
      const forward=(keys.has("KeyW")?1:0)-(keys.has("KeyS")?1:0);
      const length=Math.hypot(side,forward)||1,speed=keys.has("ShiftLeft")?2.3:1.55;
      const delta=[(forward*Math.sin(state.yaw)+side*Math.cos(state.yaw))*dt*speed/length,
        (forward*Math.cos(state.yaw)-side*Math.sin(state.yaw))*dt*speed/length];
      const previous=state.position;
      state.position=move(previous,delta,metadata.colliders,doorsBlock);
      moving=Math.hypot(previous[0]-state.position[0],previous[1]-state.position[1])>.0001;
      if(moving){stepClock+=dt;if(stepClock>.42){tone("step");stepClock=0;}}
    }
    updateDoors(dt);
    nearest=closest();const seat=nearbySeat();
    const prompt=state.sitting?"F  Stand up":nearest?.type==="fire"?"E  Toggle gazebo fire":nearest?
      (nearest.item.locked?"Shared core - closed boundary":"E  "+(nearest.item.target>.5?"Close ":"Open ")+nearest.item.id):seat?"F  Sit on "+seat.name:"";
    $("prompt").textContent=prompt;$("prompt").style.display=prompt?"block":"none";
    $("place").textContent=(state.position[2]>=2?"FLOOR 5":"FLOOR 4")+" / "+roomAt(state.position);
  }
  animateAvatar(moving,dt);
  if(state.flames)state.flames.traverse(obj=>{
    if(obj.userData.restScale){const s=1+.12*Math.sin(now*.005+obj.id);obj.scale.copy(obj.userData.restScale);obj.scale.y*=s;}
  });
  updateCamera();renderer.render(scene,camera);
  if(state.ready&&!state.menu){state.frameCount++;state.seconds+=dt;}
  frames++;
  if(now-fpsStart>1000){state.fps=frames*1000/(now-fpsStart);$("fps").textContent=Math.round(state.fps)+" FPS";frames=0;fpsStart=now;}
}
$("enter").addEventListener("click",()=>{
  state.entered=true;$("title").hidden=true;$("hud").hidden=false;$("help").hidden=false;$("crosshair").hidden=false;
  $("touch").hidden=!matchMedia("(pointer:coarse)").matches;notify("WASD to walk. Drag to look. Tab opens your visit menu.");
});
$("menu-button").onclick=()=>setMenu(true);$("close-menu").onclick=()=>setMenu(false);
document.addEventListener("keydown",event=>{
  if(["INPUT","SELECT"].includes(document.activeElement.tagName))return;
  if(["Tab","KeyW","KeyA","KeyS","KeyD","Space"].includes(event.code))event.preventDefault();
  if(!state.entered)return;
  if(event.code==="Tab"&&!event.repeat){setMenu(!state.menu);return;}
  if(event.code==="Escape"){setMenu(false);return;}
  if(state.menu)return;
  keys.add(event.code);
  if(!event.repeat&&event.code==="KeyE")interact();
  if(!event.repeat&&event.code==="KeyF")sit();
  if(!event.repeat&&event.code==="KeyV"){state.mode=state.mode==="third"?"first":"third";$("camera-mode").value=state.mode;}
});
document.addEventListener("keyup",event=>keys.delete(event.code));
window.addEventListener("blur",()=>keys.clear());
$("scene").addEventListener("pointerdown",event=>{if(state.entered&&!state.menu){drag=[event.clientX,event.clientY];$("scene").setPointerCapture(event.pointerId);}});
$("scene").addEventListener("pointermove",event=>{
  if(!drag)return;
  state.yaw-=(event.clientX-drag[0])*.003*state.mouseSpeed;
  state.pitch=THREE.MathUtils.clamp(state.pitch+(event.clientY-drag[1])*.003*state.mouseSpeed,-.65,.65);
  drag=[event.clientX,event.clientY];
});
$("scene").addEventListener("pointerup",()=>drag=null);$("scene").addEventListener("pointercancel",()=>drag=null);
$("go-to").onchange=event=>{
  const place=places[Number(event.target.value)];if(event.target.value===""||!place)return;
  state.position=[...place.position];state.sitting=null;state.pitch=.12;setMenu(false);notify(place.label);
};
document.querySelectorAll("[data-preset]").forEach(button=>button.onclick=()=>{state.preset=button.dataset.preset;blendLights();});
$("fire").onchange=event=>{state.fire=event.target.checked;blendLights();};
$("camera-mode").onchange=event=>state.mode=event.target.value;
$("mouse-speed").oninput=event=>state.mouseSpeed=Number(event.target.value);
$("sound").onchange=event=>{state.sound=event.target.checked;if(state.sound)tone("door");};
$("photo").onclick=()=>{
  renderer.render(scene,camera);
  const link=document.createElement("a");link.href=renderer.domElement.toDataURL("image/png");link.download="RT-Nagar-duplex.png";link.click();
};
document.querySelectorAll("[data-key]").forEach(button=>{
  button.onpointerdown=event=>{event.preventDefault();keys.add(button.dataset.key);button.setPointerCapture(event.pointerId);};
  button.onpointerup=()=>keys.delete(button.dataset.key);button.onpointercancel=button.onpointerup;
});
$("touch-e").onclick=interact;$("touch-f").onclick=sit;
window.addEventListener("resize",()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setSize(innerWidth,innerHeight);});
window.duplex={
  get status(){return {ready:state.ready,position:[...state.position],place:roomAt(state.position),
    mode:state.mode,preset:state.preset,sitting:state.sitting?.name||null,fps:state.fps,
    averageFps:state.seconds?state.frameCount/state.seconds:0,loadMs:state.loadMs,
    resourceBytes:performance.getEntriesByType("resource").reduce((s,r)=>s+r.encodedBodySize,0),
    drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
    dynamicLights:0,doors:doorItems.map(d=>({id:d.id,progress:d.progress,locked:d.locked}))};},
  move(delta){state.position=move(state.position,delta,metadata.colliders,doorsBlock);return [...state.position];},
};
requestAnimationFrame(frame);
load();
