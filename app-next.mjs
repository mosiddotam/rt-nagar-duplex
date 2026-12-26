import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {DRACOLoader} from "three/addons/loaders/DRACOLoader.js";
import {Reflector} from "three/addons/objects/Reflector.js";
import {move,blocked,circleRect,interactionCollision,stairHeight,EYE_HEIGHT} from "./physics.mjs";
import {twoBoneKnee} from "./ik.mjs";
import {roomMirror,trimMirrorBackings,mirrorArtPanels} from "./mirror.mjs";
import {lowerFacingCeilings,moveHingePivot} from "./scene-repairs.mjs";
import {heldLook,lookDelta,jumpStep,WALK_SPEED,RUN_SPEED} from "./navigation.mjs";
import {RecordedMotion} from "./motion.mjs";
import {seatFrame,seatApproach,seatedFootTarget} from "./seating.mjs";

const $=id=>document.getElementById(id);
const startedAt=performance.now();
const renderer=new THREE.WebGLRenderer({canvas:$("scene"),antialias:true,preserveDrawingBuffer:true});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.5));
renderer.setSize(innerWidth,innerHeight);
renderer.outputColorSpace=THREE.SRGBColorSpace;
renderer.toneMapping=THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure=1.2;
const scene=new THREE.Scene();
scene.background=new THREE.Color("#a0bac7");
const camera=new THREE.PerspectiveCamera(65,innerWidth/innerHeight,.04,120);
const loader=new GLTFLoader();
const draco=new DRACOLoader();draco.setDecoderPath("./vendor/draco/");draco.setWorkerLimit(2);
loader.setDRACOLoader(draco);
const textures=new THREE.TextureLoader();
async function loadTexture(url){
  try{return await textures.loadAsync(url);}
  catch(error){throw new Error("Texture could not load: "+url,{cause:error});}
}
const atlasScene=new THREE.Scene();
const atlasCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
const atlasQuad=new THREE.Mesh(new THREE.PlaneGeometry(2,2));
atlasScene.add(atlasQuad);
const packs=[], doorItems=[], controls=[], keys=new Set(), bones=[], surfaceMaps={},roomModels=new Map(), nativeSeats=[],legs=[];
const footwearMeshes=[];
const WALK_RADIUS=.29;
const state={position:[9.7,5.35,0],yaw:-Math.PI/2,pitch:0,mode:"third",
  entered:false,menu:false,sitting:null,preset:"evening",fire:true,sound:false,
  mouseSpeed:1.2,avatar:null,flames:null,frameCount:0,seconds:0,ready:false};
state.avatarYaw=state.yaw;
state.jump={height:0,velocity:0,active:false};
state.touchWalk=[0,0];
let metadata, noticeTimer, nearest, drag=null, audio, currentEnvironment, skyMaterial, ambience;
let screenMaterial;
let recordedMotion;
const solidMeshes=[],windowBounds=[],mirrorChecks=[];
const bakedAccessoryProbes=[];
const cast=new THREE.Raycaster();
const interactionWalls=[],interactionRay=new THREE.Ray(),interactionHit=new THREE.Vector3();
const v=(x,y,z)=>new THREE.Vector3(x,z,-y);
const materialList=material=>Array.isArray(material)?material:[material];
function notify(text,ms=5000){
  $("notice").textContent=text;$("notice").style.display="block";
  clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>$("notice").style.display="none",ms);
}
function progress(value,text){$("loading").value=value;$("load-status").textContent=text;}
function basic(root){
  root.traverse(obj=>{
    if(!obj.isMesh)return;
    const convert=m=>{
      const name=(m.name+" "+obj.name).toLowerCase(),
        metal=/metal|steel|knob|handle|hinge/.test(name),
        painted=metal&&/black|bbq/.test(name)&&Math.max(m.color.r,m.color.g,m.color.b)<.08,
        wood=/wood|timber|oak|walnut|wardrobe|f[45] door|dining chair/.test(name),
        suited=/toigo_male_suit/.test(name),
        cloth=suited||/linen|cloth|fabric|boucle/.test(name),
        glass=/glass|sliding|slider/.test(name),
        maps=metal&&!painted?surfaceMaps.metal:wood&&!glass?surfaceMaps.wood:cloth&&!suited?surfaceMaps.fabric:null;
      const tint=painted?new THREE.Color().setRGB(Math.max(.025,m.color.r),Math.max(.030,m.color.g),Math.max(.035,m.color.b)):m.color;
      const material=new THREE.MeshStandardMaterial({color:tint,map:maps?maps[0]:m.map,vertexColors:m.vertexColors,
        normalMap:maps?maps[1]:suited?surfaceMaps.fabric[1]:m.normalMap,
        roughnessMap:maps?maps[2]:suited?surfaceMaps.fabric[2]:m.roughnessMap,
        roughness:glass?.12:painted?.42:metal?.3:wood?.6:cloth?.9:m.roughness,metalness:metal&&!painted?.75:0,
        envMapIntensity:.8,emissive:m.emissive,emissiveMap:m.emissiveMap,emissiveIntensity:m.emissiveIntensity,
        transparent:glass||m.transparent,opacity:glass?.18:m.opacity,depthWrite:!glass,
        alphaTest:m.alphaTest,side:THREE.DoubleSide});
      const probe={value:new THREE.Color(0,0,0)},available={value:0};
      material.normalScale.setScalar(metal?.04:wood?.3:cloth?.22:1);
      material.userData.roomProbe=probe;material.userData.roomProbeAvailable=available;
      material.onBeforeCompile=shader=>{
        shader.uniforms.bakedRoomIrradiance=probe;shader.uniforms.bakedRoomAvailable=available;
        shader.fragmentShader="uniform vec3 bakedRoomIrradiance;uniform float bakedRoomAvailable;\n"+shader.fragmentShader;
        const chunk=THREE.ShaderChunk.lights_fragment_maps;
        const diffuse="iblIrradiance += getIBLIrradiance( geometryNormal );";
        if(!chunk.includes(diffuse))throw Error("Baked object lighting is incompatible with this shader");
        shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_maps>",
          chunk.replace(diffuse,"iblIrradiance += getIBLIrradiance( geometryNormal ) * (1.0-bakedRoomAvailable);")+
          "\nirradiance += bakedRoomIrradiance * PI;\n");
        if(suited)shader.fragmentShader=shader.fragmentShader.replace("#include <map_fragment>",
          "#include <map_fragment>\n"+
          "float suitDarkness=1.0-smoothstep(0.04,0.16,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));\n"+
          "diffuseColor.rgb+=vec3(0.035,0.045,0.065)*suitDarkness;\n");
      };
      material.customProgramCacheKey=()=>"baked-moving-object-diffuse-v2-"+Number(suited);
      return material;
    };
    obj.material=Array.isArray(obj.material)?obj.material.map(convert):convert(obj.material);
  });
}
function color(kelvin){
  if(kelvin===5500)return new THREE.Color(1,.97,.92);
  if(kelvin===1800)return new THREE.Color(1,.38,.09);
  return new THREE.Color(1,1.08,1.22);
}
function blendLights(){
  const settings={
    evening:[.10,.72,.72,state.fire?1.25:0],
    day:[.7,.3,.3,state.fire?.4:0],
    night:[0,.18,.24,state.fire?2:0],
  }[state.preset];
  for(const pack of packs){
    const u=pack.blend.uniforms;
    const terrace=pack.name==="terrace"||pack.name==="F5-shell";
    for(let i=0;i<4;i++)u["c"+i].value.copy(color(i===0?5500:i===3?1800:3000))
      .multiplyScalar(settings[i]*(terrace?(i===0?2.4:i===2?1.6:1):1)*
        (pack.disabled&&(i===1||i===2)?0:1));
    atlasQuad.material=pack.blend;
    renderer.setRenderTarget(pack.target);renderer.render(atlasScene,atlasCamera);
    renderer.setRenderTarget(null);
    roomModels.get(pack.name)?.model.traverse(obj=>{
      if(obj.isMesh)for(const material of materialList(obj.material))
        if(material.userData.fixtureGlow)material.emissiveIntensity=pack.disabled?0:state.preset==="day"?.12:.65;
    });
  }
  for(const {mesh,definition} of bakedAccessoryProbes){
    const pack=packs.find(pack=>pack.name===definition.id);
    const irradiance=new THREE.Color(0,0,0);
    for(const [i,group] of ["day","lower","upper","fire"].entries()){
      const rgb=definition.irradiance[group],weight=pack?.blend.uniforms["c"+i].value||
        color(i===0?5500:i===3?1800:3000).multiplyScalar(settings[i]);
      irradiance.r+=rgb[0]*weight.r;irradiance.g+=rgb[1]*weight.g;irradiance.b+=rgb[2]*weight.b;
    }
    for(const material of materialList(mesh.material)){
      material.userData.roomProbe.value.copy(irradiance);
      material.userData.roomProbeAvailable.value=1;
    }
  }
  scene.background.set(state.preset==="day"?"#a0bac7":state.preset==="evening"?"#637786":"#182635");
  if(skyMaterial){
    const shades={day:["#648eb6","#e0dcd2"],evening:["#293a5d","#aab4c7"],night:["#080f22","#394155"]}[state.preset];
    skyMaterial.uniforms.zenith.value.set(shades[0]);skyMaterial.uniforms.horizon.value.set(shades[1]);
  }
  if(state.flames)state.flames.visible=state.fire;
  $("fire").checked=state.fire;
  document.querySelectorAll("[data-preset]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.preset===state.preset)));
}
async function loadSurfaces(){
  for(const name of ["wood","fabric","stone","wall","metal","tile","parquet","marblefloor","tilefloor"]){
    const maps=await Promise.all(["albedo","normal","roughness"].map(async(kind)=>{
      const extension=["wood","parquet","marblefloor","tilefloor"].includes(name)?"jpg":"png";
      const map=await loadTexture(`./assets/surfaces/${name}-${kind}.${extension}`);
      map.flipY=false;
      map.wrapS=map.wrapT=THREE.RepeatWrapping;
      map.colorSpace=kind==="albedo"?THREE.SRGBColorSpace:THREE.NoColorSpace;
      if(name==="fabric")map.repeat.set(6,6);
      const metres={wood:1.83,stone:1.5,parquet:3.4,marblefloor:2,tilefloor:1.27}[name];
      if(metres)map.repeat.set(1/metres,1/metres);
      map.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());
      return map;
    }));
    surfaceMaps[name]=maps;
  }
  surfaceMaps.tread=surfaceMaps.wood.map(map=>{
    const rotated=map.clone();rotated.center.set(.5,.5);rotated.rotation=Math.PI/2;rotated.needsUpdate=true;return rotated;
  });
}
function replaceOuterGuards(model,definition){
  if(!definition.id.endsWith("shell"))return;
  const floor=definition.elevation,point=new THREE.Vector3();
  model.traverse(object=>{
    if(!object.isMesh||!materialList(object.material).some(m=>/^surface-(metal|glass)(\.\d+)?$/.test(m.name)))return;
    const geometry=object.geometry,positions=geometry.attributes.position,index=geometry.index;
    const count=index?index.count:positions.count,kept=[];
    for(let i=0;i<count;i+=3){
      const vertices=[];
      for(let j=0;j<3;j++)
        vertices.push(point.fromBufferAttribute(positions,index?index.getX(i+j):i+j)
          .applyMatrix4(object.matrixWorld).clone());
      const guard=vertices.every(p=>p.y>=floor-.001&&p.y<=floor+1.101)&&
        [p=>p.x<=.041,p=>p.x>=16.709,p=>p.z>=-.041,p=>p.z<=-10.609]
          .some(inside=>vertices.every(inside));
      if(!guard)for(let j=0;j<3;j++)kept.push(index?index.getX(i+j):i+j);
    }
    if(kept.length!==count)geometry.setIndex(kept);
  });
  const glass=new THREE.MeshPhysicalMaterial({color:"#d8f0f1",transparent:true,opacity:.12,
    roughness:.06,metalness:.05,depthWrite:false,side:THREE.DoubleSide,envMapIntensity:1.1});
  const rail=new THREE.MeshStandardMaterial({color:"#46515c",roughness:.25,metalness:.55});
  glass.userData.unbakedAccessory=true;rail.userData.unbakedAccessory=true;
  for(const [a,b] of [[[0,0],[0,10.65]],[[16.75,0],[16.75,10.65]],
    [[0,0],[16.75,0]],[[0,10.65],[16.75,10.65]]]){
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]),horizontal=a[1]===b[1];
    const panel=new THREE.Mesh(new THREE.BoxGeometry(horizontal?length:.012,1.05,horizontal?.012:length),glass);
    panel.position.copy(v((a[0]+b[0])/2,(a[1]+b[1])/2,floor+.55));model.add(panel);
    const top=new THREE.Mesh(new THREE.BoxGeometry(horizontal?length:.035,.035,horizontal?.035:length),rail);
    top.position.copy(v((a[0]+b[0])/2,(a[1]+b[1])/2,floor+1.1));model.add(top);
    const count=Math.ceil(length/1.8);
    for(let i=0;i<=count;i++){
      const post=new THREE.Mesh(new THREE.BoxGeometry(.035,1.1,.035),rail);
      post.position.copy(v(a[0]+(b[0]-a[0])*i/count,a[1]+(b[1]-a[1])*i/count,floor+.55));model.add(post);
    }
  }
}
function addRoomMirror(model,source,definition){
  const r=definition.rect,room=v((r[0]+r[2])/2,(r[1]+r[3])/2,definition.elevation+1.5);
  const basin=metadata.layout.levels.find(level=>level.id===definition.floor).furniture.find(item=>{
    if(item.type!=="basin")return false;
    const b=item.rect,x=(b[0]+b[2])/2,y=(b[1]+b[3])/2;
    return x>=r[0]&&x<=r[2]&&y>=r[1]&&y<=r[3];
  });
  const walls=metadata.colliders.filter(c=>new RegExp("^"+definition.floor+" wall\\d").test(c.name))
    .map(c=>new THREE.Box3(v(c.rect[0],c.rect[3],c.z0),v(c.rect[2],c.rect[1],c.z1)));
  const geometry=roomMirror(source,basin,room,walls);
  const {panels:artwork,deferred}=mirrorArtPanels(geometry,room,walls);
  for(const item of deferred)console.warn(definition.room+": "+item.reason+"; no decorative cover added.");
  for(const panel of artwork){
    const canvas=document.createElement("canvas");canvas.width=768;canvas.height=896;
    const context=canvas.getContext("2d");if(!context)throw Error("Could not create bath artwork");
    context.fillStyle="#756044";context.fillRect(0,0,768,896);
    context.fillStyle="#edf0e8";context.fillRect(22,22,724,852);
    context.fillStyle=definition.room==="Bath 2"?"#655177":"#31465e";context.fillRect(110,155,245,445);
    context.fillStyle="#ba8c63";context.beginPath();context.arc(480,345,125,0,Math.PI*2);context.fill();
    context.fillStyle="#7b9385";context.fillRect(225,535,405,175);
    const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
    const material=new THREE.MeshStandardMaterial({map:texture,roughness:1});
    const picture=new THREE.Mesh(new THREE.PlaneGeometry(panel.width,panel.height),material);
    picture.name="Framed bath artwork";picture.position.copy(panel.center);picture.rotation.y=panel.rotation;
    basic(picture);picture.material.userData.unbakedAccessory=true;
    bakedAccessoryProbes.push({mesh:picture,definition});
    model.add(picture);
  }
  const mirror=new Reflector(new THREE.PlaneGeometry(geometry.width,geometry.height),
    {textureWidth:512,textureHeight:512,clipBias:.003,color:0xbfc6ca,multisample:0});
  mirror.position.copy(geometry.center);mirror.rotation.y=geometry.rotation;
  mirrorChecks.push({room:definition.room,width:geometry.width,pieceWidth:geometry.pieceWidth,
    wallDistance:geometry.wallDistance,sourcePieces:geometry.pieces,sourceSpan:geometry.sourceSpan,
    coveredPieces:geometry.coveredPieces,clippedToWall:geometry.clippedToWall,
    deferredCovers:deferred,
    artwork:artwork.map(panel=>({width:panel.width,height:panel.height,wallDistance:panel.wallDistance,clippedToWall:panel.clippedToWall})),
    textureSize:512});
  mirror.name="Room mirror";mirror.material.userData.unbakedAccessory=true;
  const update=mirror.onBeforeRender;
  let reflectedFrame=-1;
  mirror.onBeforeRender=function(gl,world,view,...args){
    const p=state.position;
    if(view!==camera||reflectedFrame===state.frameCount||state.frameCount%4!==0||Math.abs(p[2]-definition.elevation)>.5||
      p[0]<r[0]||p[0]>r[2]||p[1]<r[1]||p[1]>r[3])return;
    reflectedFrame=state.frameCount;
    const visible=state.avatar?.visible;
    if(state.avatar)state.avatar.visible=true;
    try{update.call(this,gl,world,view,...args);}
    finally{if(state.avatar)state.avatar.visible=visible;}
  };
  model.add(mirror);
  return geometry;
}
async function loadModel(definition){
  const model=await loader.loadAsync(definition.model||`./assets/${definition.id}.glb`);
  model.scene.updateMatrixWorld(true);
  replaceOuterGuards(model.scene,definition);
  if(definition.clay){
    model.scene.traverse(obj=>{
      if(obj.isMesh){
        const glass=obj.material.name.includes("glass");
        obj.material=new THREE.MeshBasicMaterial({color:"#b9b7b2",transparent:glass,opacity:glass?.06:1,
          depthWrite:!glass,side:THREE.DoubleSide});
        solidMeshes.push(obj);
      }
    });
    scene.add(model.scene);roomModels.set(definition.id,{definition,model:model.scene,loaded:false});
    return;
  }
  const fallbackPalette={
    "Master bed":["#efd8cf",[.46,.11,.085]],"Bed 2":["#e6edda",[.16,.30,.19]],
    "Bed 3":["#dddaf0",[.45,.27,.06]],"Living":["#fff2df",[.22,.012,.055]],
    "Dining":["#e5e9ed",[.20,.035,.013]],"Kitchen":["#d9e6e8",null],
    "Upper bedroom":["#d6e4ec",[.095,.22,.30]],"Home theater":["#71667d",[.25,.02,.025]],
    "Master bath":["#cbdde0",null],"Bath 2":["#d8d4e7",null],"Common WC":["#e8d8c5",null],"Bathroom":["#cbdde0",null],
  }[definition.room];
  const style=metadata.layout.appearance?.[definition.room];
  const palette=style?[style.wall,style.upholstery]:fallbackPalette;
  const mirrors=[];
  model.scene.traverse(obj=>{
    if(!obj.isMesh||materialList(obj.material).every(m=>m.userData.unbakedAccessory))return;
    const clothVertices=new Set();
    const name=obj.material.name.replace("surface-","").replace(/\.\d+$/,"");
    if(name==="mirror"){
      mirrors.push(addRoomMirror(model.scene,obj,definition));
      obj.visible=false;
      return;
    }
    const maps=name==="wood"&&definition.id.endsWith("shell")?surfaceMaps.tread:surfaceMaps[name]||surfaceMaps.wall;
    obj.material=new THREE.MeshStandardMaterial({vertexColors:true,map:maps[0],
      normalMap:maps[1],roughnessMap:maps[2],roughness:1,
      metalness:name==="metal"?.75:0,envMapIntensity:.7,
      side:THREE.DoubleSide});
    obj.material.normalScale.setScalar({wall:.08,fabric:.22,wood:.3,metal:.04,tile:.12,stone:.015}[name]||.15);
    if(name==="glass"){
      obj.material.map=null;obj.material.normalMap=null;obj.material.roughnessMap=null;
      obj.material.roughness=.08;obj.material.transparent=true;obj.material.opacity=.06;obj.material.depthWrite=false;
    }
    if(name==="mirror"||name==="ceramic"){
      obj.material.map=null;obj.material.normalMap=null;obj.material.roughnessMap=null;
      obj.material.roughness=name==="mirror"?.02:.18;
      obj.material.metalness=name==="mirror"?1:0;
      if(name==="mirror"){obj.material.vertexColors=false;obj.material.color.set("#ffffff");}
    }
    if(name==="glow"){
      obj.material.map=null;obj.material.normalMap=null;obj.material.roughnessMap=null;
      obj.material.emissive.setRGB(1,.76,.49);obj.material.emissiveIntensity=.65;
      obj.material.userData.fixtureGlow=true;
    }
    const wallPalettes=name!=="wall"?[]:definition.id.endsWith("shell")?
      metadata.layout.levels.find(level=>level.id===definition.floor).rooms
        .filter(room=>metadata.layout.appearance?.[room.name]?.wall).map(room=>({
          rect:new THREE.Vector4(...room.rect),color:new THREE.Color(metadata.layout.appearance[room.name].wall)})):
      palette?.[0]?[{rect:new THREE.Vector4(...definition.rect),color:new THREE.Color(palette[0])}]:[];
    if(palette?.[1]&&(name==="fabric"||name==="wall")){
      const colors=obj.geometry.attributes.color;
      if(colors){
        for(let i=0;i<colors.count;i++){
          const teal=Math.abs(colors.getX(i)-.025)<.006&&Math.abs(colors.getY(i)-.30)<.006;
          const indigo=Math.abs(colors.getX(i)-.045)<.006&&Math.abs(colors.getY(i)-.08)<.006;
          if(teal||indigo){clothVertices.add(i);colors.setXYZ(i,...palette[1]);}
        }
        colors.needsUpdate=true;
      }
    }
    obj.material.onBeforeCompile=shader=>{
      const chunk=THREE.ShaderChunk.lights_fragment_maps;
      const diffuse="iblIrradiance += getIBLIrradiance( geometryNormal );";
      if(!chunk.includes(diffuse)||!shader.fragmentShader.includes("#include <lights_fragment_maps>")){
        throw Error("The installed shader no longer supports separate baked diffuse and reflections");
      }
      shader.fragmentShader=shader.fragmentShader.replace("#include <lights_fragment_maps>",chunk.replace(diffuse,""));
      if(wallPalettes.length){
        shader.uniforms.roomRects={value:wallPalettes.map(room=>room.rect)};
        shader.uniforms.roomColors={value:wallPalettes.map(room=>room.color)};
        const varyings="varying vec3 roomWorldPosition;varying vec3 roomWorldNormal;\n";
        shader.vertexShader=varyings+shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nroomWorldPosition=(modelMatrix*vec4(transformed,1.)).xyz;roomWorldNormal=normalize(mat3(modelMatrix)*normal);");
        shader.fragmentShader=varyings+
          `uniform vec4 roomRects[${wallPalettes.length}];uniform vec3 roomColors[${wallPalettes.length}];\n`+
          shader.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
            vec2 roomPoint=vec2(roomWorldPosition.x+roomWorldNormal.x*.04,-roomWorldPosition.z-roomWorldNormal.z*.04);
            if(abs(roomWorldNormal.y)<.4)for(int i=0;i<${wallPalettes.length};i++){
              vec4 bounds=roomRects[i];
              if(roomPoint.x>bounds.x-.001&&roomPoint.y>bounds.y-.001&&roomPoint.x<bounds.z+.001&&roomPoint.y<bounds.w+.001){
                diffuseColor.rgb*=roomColors[i];break;
              }
            }`);
      }
    };
    obj.material.customProgramCacheKey=()=>"baked-diffuse-static-reflections-v3-palettes-"+wallPalettes.length;
    if(definition.id==="F5-Home-theater"&&["wall","metal"].includes(name)){
      const television=metadata.layout.levels[1].furniture.find(f=>f.type==="tv");
      if(!television)throw Error("The theater has no television in the dimension source");
      const rect=television.rect,direction={N:[0,-1],S:[0,1],E:[-1,0],W:[1,0]}[television.back];
      const expected=new THREE.Vector3(direction[0],0,-direction[1]);
      const geometry=obj.geometry,indices=geometry.index.array,colors=geometry.attributes.color;
      const screen=[],other=[],a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
      for(let i=0;i<indices.length;i+=3){
        const ids=[indices[i],indices[i+1],indices[i+2]];
        [a,b,c].forEach((p,j)=>p.fromBufferAttribute(geometry.attributes.position,ids[j]).applyMatrix4(obj.matrixWorld));
        const normal=b.clone().sub(a).cross(c.clone().sub(a)).normalize();
        const dark=ids.every(j=>colors.getX(j)<.02&&colors.getY(j)<.02&&colors.getZ(j)<.02);
        const center=a.clone().add(b).add(c).multiplyScalar(1/3);
        const inScreen=center.x>rect[0]-.04&&center.x<rect[2]+.04&&
          -center.z>rect[1]-.04&&-center.z<rect[3]+.04&&center.y>4&&center.y<5.3;
        (dark&&inScreen&&normal.dot(expected)>.8?screen:other).push(...ids);
      }
      if(screen.length){
        screenMaterial=new THREE.ShaderMaterial({uniforms:{clock:{value:0},on:{value:1}},
          vertexShader:"varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
          fragmentShader:`varying vec2 p;uniform float clock,on;void main(){
            float wave=.5+.5*sin(p.x*3.+p.y*5.+clock*.3);
            vec3 colour=mix(vec3(.04,.12,.3),vec3(.8,.22,.07),wave);
            gl_FragColor=vec4(mix(vec3(.007,.011,.014),colour,on),1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`});
        const copy=geometry.clone();copy.setIndex(screen);
        const display=new THREE.Mesh(copy,screenMaterial);
        display.position.copy(obj.position);display.quaternion.copy(obj.quaternion);display.scale.copy(obj.scale);
        obj.parent.add(display);geometry.setIndex(other);
        controls.push({kind:"screen",position:[(rect[0]+rect[2])/2,(rect[1]+rect[3])/2,3],
          aim:new THREE.Box3().setFromObject(display).getCenter(new THREE.Vector3()),on:true});
      }
    }
    if(name==="wall"&&clothVertices.size){
      const geometry=obj.geometry,indices=geometry.index?.array||Array.from({length:geometry.attributes.position.count},(_,i)=>i);
      const cloth=[],other=[];
      for(let i=0;i<indices.length;i+=3){
        const target=[indices[i],indices[i+1],indices[i+2]].every(v=>clothVertices.has(v))?cloth:other;
        target.push(indices[i],indices[i+1],indices[i+2]);
      }
      const fabric=obj.material.clone();fabric.color.set("#ffffff");
      [fabric.map,fabric.normalMap,fabric.roughnessMap]=surfaceMaps.fabric;
      fabric.normalScale.setScalar(.22);
      fabric.onBeforeCompile=obj.material.onBeforeCompile;fabric.customProgramCacheKey=obj.material.customProgramCacheKey;
      geometry.setIndex([...other,...cloth]);geometry.clearGroups();
      if(other.length)geometry.addGroup(0,other.length,0);
      geometry.addGroup(other.length,cloth.length,1);obj.material=[obj.material,fabric];
    }
    if(name==="metal"){
      const geometry=obj.geometry,colors=geometry.attributes.color,indices=geometry.index?.array;
      if(colors&&indices){
        const paint=[],bare=[],vertices=new Set();
        for(let i=0;i<indices.length;i+=3){
          const ids=[indices[i],indices[i+1],indices[i+2]];
          const dark=ids.every(j=>Math.max(colors.getX(j),colors.getY(j),colors.getZ(j))<.04);
          (dark?paint:bare).push(...ids);
          if(dark)for(const j of ids)vertices.add(j);
        }
        if(paint.length){
          for(const j of vertices)colors.setXYZ(j,Math.max(.025,colors.getX(j)),Math.max(.030,colors.getY(j)),Math.max(.035,colors.getZ(j)));
          colors.needsUpdate=true;
          const finish=obj.material.clone();finish.metalness=0;finish.roughness=.42;
          finish.map=null;finish.normalMap=null;finish.roughnessMap=null;
          finish.onBeforeCompile=obj.material.onBeforeCompile;
          finish.customProgramCacheKey=obj.material.customProgramCacheKey;
          geometry.setIndex([...bare,...paint]);geometry.clearGroups();
          if(bare.length)geometry.addGroup(0,bare.length,0);
          geometry.addGroup(bare.length,paint.length,1);obj.material=[obj.material,finish];
        }
      }
    }
    if(name==="tile"){
          const geometry=obj.geometry,indices=geometry.index?.array||Array.from({length:geometry.attributes.position.count},(_,i)=>i);
          const floor=[],other=[],point=new THREE.Vector3(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
          for(let i=0;i<indices.length;i+=3){
            const points=[a,b,c];
            for(let j=0;j<3;j++)points[j].fromBufferAttribute(geometry.attributes.position,indices[i+j]).applyMatrix4(obj.matrixWorld);
            const normal=point.subVectors(b,a).cross(new THREE.Vector3().subVectors(c,a)).normalize();
            const top=normal.y>.8&&points.every(p=>Math.abs(p.y-definition.elevation)<.02);
            (top?floor:other).push(indices[i],indices[i+1],indices[i+2]);
          }
          if(floor.length){
            const finish=style?.floor||(/bed|Living|Dining|theater/i.test(definition.room)?"parquet":
              /bath|WC/i.test(definition.room)?"marblefloor":"tilefloor");
            const maps=surfaceMaps[finish],floorMaterial=obj.material.clone();
            floorMaterial.vertexColors=false;floorMaterial.color.set("#ffffff");floorMaterial.map=maps[0];
            floorMaterial.normalMap=maps[1];floorMaterial.roughnessMap=maps[2];floorMaterial.roughness=1;
            floorMaterial.normalScale.setScalar(.3);
            floorMaterial.onBeforeCompile=obj.material.onBeforeCompile;
            floorMaterial.customProgramCacheKey=obj.material.customProgramCacheKey;
            geometry.setIndex([...other,...floor]);geometry.clearGroups();
            if(other.length)geometry.addGroup(0,other.length,0);
            geometry.addGroup(other.length,floor.length,1);
            obj.material=[obj.material,floorMaterial];
          }
    }
    obj.userData.surface=name;
    solidMeshes.push(obj);
  });
  for(const mirror of mirrors)trimMirrorBackings(model.scene,mirror);
  if(definition.floor==="F5"){
    for(const {mesh,center} of lowerFacingCeilings(model.scene,definition.elevation)){
      const own=metadata.pack_manifest.find(pack=>pack.floor==="F4"&&!pack.id.endsWith("shell")&&
        center.x>=pack.rect[0]&&center.x<=pack.rect[2]&&-center.z>=pack.rect[1]&&-center.z<=pack.rect[3])||
        metadata.pack_manifest.find(pack=>pack.id==="F4-shell");
      if(!own?.irradiance)throw Error("Missing lower-floor ceiling irradiance");
      basic(mesh);
      for(const material of materialList(mesh.material)){
        material.userData.unbakedAccessory=true;material.normalScale.setScalar(.12);
        material.map=surfaceMaps.wall[0];material.normalMap=surfaceMaps.wall[1];material.roughnessMap=surfaceMaps.wall[2];
      }
      bakedAccessoryProbes.push({mesh,definition:own});
      solidMeshes.push(mesh);
    }
  }
  if(definition.id==="F5-Home-theater"&&!screenMaterial)throw Error("The theater screen face was not identified");
  if(definition.id==="F4-Dining")replaceDiningGlasses(model.scene);
  scene.add(model.scene);roomModels.set(definition.id,{definition,model:model.scene,loaded:false});
}
function replaceDiningGlasses(model){
  const centres=[8.48,9.48].flatMap(x=>[1.63,2.23].map(y=>[x,y]));
  const point=new THREE.Vector3(),centre=new THREE.Vector3();
  model.updateMatrixWorld(true);
  model.traverse(object=>{
    if(!object.isMesh)return;
    const geometry=object.geometry,positions=geometry.getAttribute("position"),index=geometry.getIndex(),kept=[];
    const count=index?index.count:positions.count;
    for(let i=0;i<count;i+=3){
      centre.set(0,0,0);
      for(let j=0;j<3;j++){
        point.fromBufferAttribute(positions,index?index.getX(i+j):i+j).applyMatrix4(object.matrixWorld);
        centre.add(point);
      }
      centre.multiplyScalar(1/3);
      const glass=centre.y>=.821&&centre.y<=1.106&&centres.some(([x,y])=>
        Math.abs(centre.x-x)<.047&&Math.abs(centre.z+y)<.047);
      if(!glass)for(let j=0;j<3;j++)kept.push(index?index.getX(i+j):i+j);
    }
    if(kept.length!==count)geometry.setIndex(kept);
  });
  const glass=new THREE.MeshPhysicalMaterial({color:"#ffffff",roughness:.045,transmission:.95,
    thickness:.001,ior:1.45,envMapIntensity:1.3,side:THREE.DoubleSide});
  glass.userData.unbakedAccessory=true;
  const rim=glass.clone();rim.transmission=.35;rim.transparent=true;rim.opacity=.28;rim.depthWrite=false;
  rim.userData.unbakedAccessory=true;
  const bowl=new THREE.LatheGeometry([[.003,0],[.016,.008],[.034,.03],[.043,.067],[.041,.106]]
    .map(([x,y])=>new THREE.Vector2(x,y)),32);
  const parts=[[new THREE.CylinderGeometry(.035,.035,.003,24),.827,glass],
    [new THREE.CylinderGeometry(.003,.003,.172,12),.913,glass],
    [bowl,1,glass],[new THREE.TorusGeometry(.041,.0012,6,32),1.106,rim]];
  for(const [geometry,height,material] of parts){
    const instances=new THREE.InstancedMesh(geometry,material,centres.length),dummy=new THREE.Object3D();
    instances.name="Clear dining wine glasses";
    for(const [i,[x,y]] of centres.entries()){
      dummy.position.set(x,height,-y);dummy.rotation.set(geometry.type==="TorusGeometry"?Math.PI/2:0,0,0);
      dummy.updateMatrix();instances.setMatrixAt(i,dummy.matrix);
    }
    model.add(instances);
  }
}
function loadPack(definition){
  const room=roomModels.get(definition.id);
  room.loading ||= performLoadPack(definition);
  return room.loading;
}
async function performLoadPack(definition,preview=false,entry=false){
  const name=definition.id,model=roomModels.get(name).model;
  const encoded=await Promise.all(["day","lower","upper","fire"].map(async group=>{
    const texture=await loadTexture(`./assets/${preview?"previews/":""}${name}-${group}${entry?"-entry":""}.png`);
    texture.flipY=false;texture.colorSpace=THREE.NoColorSpace;
    return texture;
  }));
  const size=preview?(entry?512:128):definition.resolution;
  if(encoded.some(texture=>texture.image.width!==size||texture.image.height!==size))
    throw Error("Lightmap dimensions do not match the room bake: "+name);
  // Decode before filtering: interpolation of RGBM channels causes false shading contours.
  const mapTargets=encoded.map((texture,index)=>{
    const group=["day","lower","upper","fire"][index];
    const range=definition.ranges?.[group]??(definition.encoding==="RGBM32"?32:null);
    if(!Number.isFinite(range)||range<32)throw Error("Missing or invalid HDR range: "+name+"/"+group);
    texture.minFilter=THREE.NearestFilter;texture.magFilter=THREE.NearestFilter;texture.generateMipmaps=false;
    const decoded=new THREE.WebGLRenderTarget(size,size,{depthBuffer:false,type:THREE.HalfFloatType});
    const decode=new THREE.ShaderMaterial({uniforms:{source:{value:texture},range:{value:range}},toneMapped:false,
      vertexShader:"varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}",
      fragmentShader:"varying vec2 p;uniform sampler2D source;uniform float range;void main(){vec4 c=texture2D(source,p);gl_FragColor=vec4(c.rgb*c.a*range,1.);}"});
    atlasQuad.material=decode;renderer.setRenderTarget(decoded);renderer.render(atlasScene,atlasCamera);
    renderer.setRenderTarget(null);texture.dispose();decode.dispose();
    return decoded;
  });
  const maps=mapTargets.map(target=>target.texture);
  const target=new THREE.WebGLRenderTarget(size,size,
    {depthBuffer:false,type:THREE.HalfFloatType});
  target.texture.channel=1;
  const uniforms={};
  maps.forEach((t,i)=>{uniforms["t"+i]={value:t};uniforms["c"+i]={value:new THREE.Color()};});
  const blend=new THREE.ShaderMaterial({uniforms,
    vertexShader:"varying vec2 uv0; void main(){uv0=uv;gl_Position=vec4(position.xy,0.,1.);}",
    fragmentShader:`varying vec2 uv0;
      uniform sampler2D t0,t1,t2,t3;uniform vec3 c0,c1,c2,c3;
      vec3 hdr(sampler2D tex){return texture2D(tex,uv0).rgb;}
      void main(){vec3 light=hdr(t0)*c0+hdr(t1)*c1+hdr(t2)*c2+hdr(t3)*c3;
        gl_FragColor=vec4(light,1.);}`});
  model.traverse(obj=>{
    if(!obj.isMesh)return;
    for(const material of materialList(obj.material)){
      if(material.userData.unbakedAccessory)continue;
      material.lightMap=target.texture;material.lightMapIntensity=Math.PI;material.needsUpdate=true;
    }
  });
  const previous=packs.findIndex(p=>p.name===name);
  if(previous>=0){
    const old=packs[previous];old.target.dispose();
    for(const input of old.mapTargets)input.dispose();
    old.blend.dispose();packs.splice(previous,1);
  }
  packs.push({name,target,blend,mapTargets,preview,disabled:controls.find(c=>c.kind==="light"&&c.room===name)?.on===false});
  if(!preview)roomModels.get(name).loaded=true;
  blendLights();
}
function bakeReflection(definition){
  const room=roomModels.get(definition.id);if(!room||definition.clay)return;
  const r=definition.rect;
  const place=(definition.id==="terrace"?terraceProbePlace():null)||
    places.find(p=>p.label===definition.floor+" / "+definition.room)||
    (definition.id==="terrace"||definition.id==="F5-shell"?places.find(p=>p.label==="Terrace / gazebo"):null);
  const center=place?v(place.position[0],place.position[1],definition.elevation+1.5):
    definition.id==="F4-shell"?v(1,5.35,1.5):v((r[0]+r[2])/2,(r[1]+r[3])/2,definition.elevation+1.5);
  const cube=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
  const capture=new THREE.CubeCamera(.05,150,cube);capture.position.copy(center);
  const avatarVisible=state.avatar?.visible;
  if(state.avatar)state.avatar.visible=false;
  room.model.traverse(obj=>{if(obj.isMesh)for(const m of materialList(obj.material)){m.envMap=null;m.needsUpdate=true;}});
  capture.update(renderer,scene);
  if(state.avatar)state.avatar.visible=avatarVisible;
  const pmrem=new THREE.PMREMGenerator(renderer);
  const environment=pmrem.fromCubemap(cube.texture);
  room.environmentTarget?.dispose();room.environmentTarget=environment;room.environment=environment.texture;
  room.environmentPreset=environmentKey(room);
  room.model.traverse(obj=>{if(obj.isMesh)for(const m of materialList(obj.material)){m.envMap=environment.texture;m.needsUpdate=true;}});
  currentEnvironment=null;
  cube.dispose();pmrem.dispose();
}
function environmentFor(x,y,z){
  const floor=z>=2?"F5":"F4";
  return [...roomModels.values()].find(r=>(r.loaded||r.environment)&&r.definition.floor===floor&&
    !r.definition.id.endsWith("shell")&&r.definition.id!=="terrace"&&
    x>=r.definition.rect[0]&&y>=r.definition.rect[1]&&x<=r.definition.rect[2]&&y<=r.definition.rect[3])||
    roomModels.get(floor==="F5"?"terrace":"F4-shell");
}
function applyEnvironment(){
  if(!state.avatar)return;
  const room=environmentFor(...state.position);
  if(room?.loaded&&room.environmentPreset!==environmentKey(room))bakeReflection(room.definition);
  if(!room?.environment)return;
  currentEnvironment=room.environment;
  const probes=new Map();
  const set=(object,own,environment)=>{
    const center=object.getWorldPosition(new THREE.Vector3()),pit=metadata.layout.amenities.firepit.center;
    const fire=own.definition.id==="terrace"?.35*Math.max(0,1-Math.hypot(center.x-pit[0],-center.z-pit[1])/3):1;
    const probeKey=own.definition.id+"/"+fire.toFixed(2);
    if(!probes.has(probeKey)){
      const mean=new THREE.Color(0,0,0),pack=packs.find(p=>p.name===own.definition.id);
      for(const [i,group] of ["day","lower","upper","fire"].entries()){
        const rgb=own.definition.irradiance?.[group],weight=pack?.blend.uniforms["c"+i].value;
        const factor=i===3?fire:1;
        if(rgb&&weight){mean.r+=rgb[0]*weight.r*factor;mean.g+=rgb[1]*weight.g*factor;mean.b+=rgb[2]*weight.b*factor;}
      }
      probes.set(probeKey,mean);
    }
    object.traverse(obj=>{if(obj.isMesh)for(const m of materialList(obj.material)){
      if(m.envMap!==environment){m.envMap=environment;m.needsUpdate=true;}
      if(m.userData.roomProbe){
        m.userData.roomProbe.value.copy(probes.get(probeKey));
        m.userData.roomProbeAvailable.value=Object.keys(own.definition.irradiance||{}).length?1:0;
      }
    }});
  };
  set(state.avatar,room,room.environment);
  for(const item of doorItems){
    const r=item.rect,x=(r[0]+r[2])/2,y=(r[1]+r[3])/2;
    const candidates=[...roomModels.values()].filter(p=>p.loaded&&p.definition.floor===item.floor&&
      !p.definition.id.endsWith("shell")&&p.definition.id!=="terrace");
    const distance=p=>{const a=p.definition.rect;return Math.hypot(x-THREE.MathUtils.clamp(x,a[0],a[2]),y-THREE.MathUtils.clamp(y,a[1],a[3]));};
    const own=candidates.sort((a,b)=>distance(a)-distance(b))[0]||
      environmentFor(x,y,item.floor==="F4"?0:3);
    const environment=own?.environment||roomModels.get(item.floor+"-shell")?.environment||room.environment;
    if(environment)set(item.object,own||room,environment);
  }
}
function environmentKey(room){
  return state.preset+":"+state.fire+":"+Boolean(packs.find(p=>p.name===room.definition.id)?.disabled)+
    ":"+packs.find(p=>p.name===room.definition.id)?.target.width+
    (room.definition.id==="F5-Home-theater"?":"+Boolean(controls.find(c=>c.kind==="screen")?.on):"")+
    (room.definition.id==="terrace"?":"+terraceProbePlace()?.label:"");
}
function terraceProbePlace(){
  return places.filter(p=>p.label.startsWith("Terrace /")).sort((a,b)=>
    Math.hypot(a.position[0]-state.position[0],a.position[1]-state.position[1])-
    Math.hypot(b.position[0]-state.position[0],b.position[1]-state.position[1]))[0];
}
function sceneLightCount(){
  let count=0;scene.traverse(object=>{if(object.isLight)count++;});return count;
}
function backdrop(){
  skyMaterial=new THREE.ShaderMaterial({side:THREE.BackSide,depthWrite:false,
    uniforms:{zenith:{value:new THREE.Color("#293a5d")},horizon:{value:new THREE.Color("#aab4c7")}},
    vertexShader:"varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader:`varying vec3 p;uniform vec3 zenith,horizon;void main(){
      float t=smoothstep(-.12,.35,normalize(p).y);gl_FragColor=vec4(mix(horizon,zenith,t),1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`});
  const sky=new THREE.Mesh(new THREE.SphereGeometry(100,32,16),skyMaterial);scene.add(sky);
  const ground=new THREE.Mesh(new THREE.PlaneGeometry(140,140),new THREE.MeshBasicMaterial({color:"#55534d"}));
  ground.rotation.x=-Math.PI/2;ground.position.y=-12;scene.add(ground);
  for(const [x,y,w,d,h,c] of [[-20,24,9,12,18,"#a8b0b8"],[31,4,9,14,14,"#c4bdad"],[5,-32,12,8,13,"#a0aab0"],[32,-24,8,9,17,"#b8b7aa"]]){
    const geometry=new THREE.BoxGeometry(w,h,d),base=new THREE.Color(c),colours=[];
    for(let i=0;i<geometry.attributes.normal.count;i++){
      const normal=new THREE.Vector3().fromBufferAttribute(geometry.attributes.normal,i);
      const shade=normal.y>.5?1.05:normal.y<-.5?.6:normal.x>.5?.96:normal.x<-.5?.78:normal.z>.5?.87:.74;
      colours.push(base.r*shade,base.g*shade,base.b*shade);
    }
    geometry.setAttribute("color",new THREE.Float32BufferAttribute(colours,3));
    const building=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({vertexColors:true}));
    building.position.set(x,h/2-12,-y);scene.add(building);
    const rows=Math.floor(h/2.55),columns=4;
    const windows=new THREE.InstancedMesh(new THREE.PlaneGeometry(.8,1.25),new THREE.MeshBasicMaterial(),rows*columns*4);
    const dummy=new THREE.Object3D();
    let index=0;
    for(let face=0;face<4;face++)for(let row=0;row<rows;row++)for(let column=0;column<columns;column++){
      const across=(column-(columns-1)/2)/columns,height=-10.4+row*2.55;
      const positions=[[x+across*w,height,-y+d/2+.015,0],
        [x+w/2+.015,height,-y+across*d,Math.PI/2],
        [x+across*w,height,-y-d/2-.015,Math.PI],
        [x-w/2-.015,height,-y+across*d,-Math.PI/2]];
      const [wx,wy,wz,rotation]=positions[face];
      dummy.position.set(wx,wy,wz);dummy.rotation.set(0,rotation,0);dummy.updateMatrix();
      windows.setMatrixAt(index,dummy.matrix);
      windows.setColorAt(index,new THREE.Color(index%7===0?"#ccb687":"#657588"));index++;
    }
    scene.add(windows);
  }
}
async function load(){
  try{
    metadata=await fetch("./assets/metadata.json").then(r=>{if(!r.ok)throw Error("Missing scene metadata");return r.json();});
    addNativeFurnitureBounds();
    progress(8,"Opening the lower level...");
    await loadSurfaces();backdrop();
    for(const definition of metadata.pack_manifest)await loadModel(definition);
    const lit=metadata.pack_manifest.filter(p=>!p.clay);
    const heroes=lit.filter(p=>p.id==="F4-Living");
    for(const definition of lit)await performLoadPack(definition,true);
    for(const definition of heroes)await performLoadPack(definition,true,true);
    progress(55,"Opening the textured living space...");
    updateCamera();renderer.render(scene,camera);
    progress(72,"Preparing your visitor...");
    const interactions=await loader.loadAsync("./assets/interactions.glb");
    basic(interactions.scene);scene.add(interactions.scene);
    for(const item of metadata.interactives){
      const object=interactions.scene.getObjectByName(item.id.replaceAll(" ","_")) ||
        interactions.scene.getObjectByName(item.id);
      if(!object)throw Error(`Missing operable object: ${item.id}`);
      if(item.id==="BBQ lid"){
        item.pivot=[item.rect[0],item.rect[1],item.z0];item.angle=Math.PI/2;
        moveHingePivot(object,v(...item.pivot));
      }
      if(item.glazed){
        const materials=Array.isArray(object.material)?object.material:[object.material];
        for(const material of materials){material.transparent=true;material.opacity=.18;material.depthWrite=false;}
      }
      object.updateWorldMatrix(true,true);
      const r=item.rect,height=item.z0!=null?(item.z0+item.z1)/2:
        new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()).y;
      const aimLocal=object.worldToLocal(v((r[0]+r[2])/2,(r[1]+r[3])/2,height));
      doorItems.push({...item,object,aimLocal,rest:object.quaternion.clone(),origin:object.position.clone(),progress:0,target:0});
      solidMeshes.push(object);
    }
    controls.push(...(metadata.controls||[]).filter(c=>c.kind==="light"&&!roomModels.get(c.room)?.definition.clay).map(c=>({...c,on:true})));
    setupLightMenu();
    const waterControls=(metadata.controls||[]).filter(c=>c.kind==="water");
    if(waterControls.length){
      const water=await loader.loadAsync("./assets/water.glb");scene.add(water.scene);
      for(const definition of waterControls){
        const object=water.scene.getObjectByName(definition.object.replaceAll(" ","_"))||water.scene.getObjectByName(definition.object);
        if(!object)throw Error("Missing water fixture: "+definition.id);
        object.visible=false;
        object.traverse(o=>{
          if(o.isMesh)o.material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
            uniforms:{clock:{value:0},droplets:{value:definition.id.includes("shower")?1:0},phase:{value:o.id*.37}},
            vertexShader:"varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
            fragmentShader:`varying vec2 p;uniform float clock,droplets,phase;void main(){
              float band=fract(p.y*60.-clock*30.+phase);
              float rain=smoothstep(.2,.35,band)*(1.-smoothstep(.7,.8,band));
              float alpha=mix(.25+.1*sin(p.y*80.+clock*12.),rain*.5,droplets);
              gl_FragColor=vec4(.68,.85,.93,alpha);
              #include <tonemapping_fragment>
              #include <colorspace_fragment>
            }`});
        });
        controls.push({...definition,object,aim:new THREE.Box3().setFromObject(object).getCenter(new THREE.Vector3()),
          on:false,label:definition.id.includes("shower")?"the shower":"the tap"});
      }
    }
    progress(82,"Preparing your visitor...");
    const visitor=await loader.loadAsync("./assets/visitor.glb");
    const receipt=await (await fetch("./assets/motion.json")).json();
    const initialBounds=new THREE.Box3().setFromObject(visitor.scene,true);
    const factor=1.778/(initialBounds.max.y-initialBounds.min.y);
    visitor.scene.scale.multiplyScalar(factor);
    visitor.scene.position.y-=initialBounds.min.y*factor;
    for(const clip of Object.values(receipt.clips))clip.speed_mps*=factor;
    state.visitorScale=factor;
    basic(visitor.scene);
    state.avatar=new THREE.Group();state.avatar.add(visitor.scene);scene.add(state.avatar);
    visitor.scene.traverse(obj=>{
      if(obj.isBone)bones.push({obj,rest:obj.quaternion.clone()});
      if(!obj.isSkinnedMesh)return;
      const joints=new Set(obj.skeleton.bones.flatMap((bone,index)=>
        /^Bip01 [LR] (Foot|Toe0)/.test(bone.name.replaceAll("_"," "))?[index]:[]));
      const {position,skinIndex,skinWeight}=obj.geometry.attributes,vertices=[];
      for(let i=0;i<position.count;i++){
        let weight=0;
        for(let component=0;component<4;component++)if(joints.has(skinIndex.getComponent(i,component)))
          weight+=skinWeight.getComponent(i,component);
        if(weight>=.5)vertices.push(i);
      }
      if(vertices.length)footwearMeshes.push({mesh:obj,vertices});
    });
    recordedMotion=new RecordedMotion(visitor.scene,visitor.animations,receipt);
    recordedMotion.mixer.update(0);
    scene.updateMatrixWorld(true);
    initializeLegs();
    const flames=await loader.loadAsync("./assets/flames.glb");
    basic(flames.scene);state.flames=flames.scene;scene.add(flames.scene);
    state.flames.traverse(obj=>{
      if(!obj.isMesh)return;
      obj.geometry.computeBoundingBox();
      const bounds=obj.geometry.boundingBox;
      obj.userData.restScale=obj.scale.clone();
      obj.material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
        uniforms:{clock:{value:0},phase:{value:obj.id*.173},
          bottom:{value:bounds.min.y},height:{value:Math.max(.001,bounds.max.y-bounds.min.y)}},
        vertexShader:`varying vec2 uv0;uniform float clock,phase,bottom,height;
          void main(){uv0=vec2(uv.x,1.-uv.y);vec3 p=position;float h=clamp((p.y-bottom)/height,0.,1.);
          p.xz*=1.-.20*h;p.y+=.08*h*sin(clock*4.+phase);
          p.x+=sin(clock*5.+p.y*8.+phase)*.09*h*h;
          p.z+=cos(clock*4.+p.y*7.+phase)*.07*h*h;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
        fragmentShader:`varying vec2 uv0;uniform float clock,phase;
          void main(){float wave=sin(uv0.y*18.-clock*6.+phase)*.10+
          sin(uv0.x*22.+clock*4.)*.07;float edge=1.-abs(uv0.x-.5)*2.;
          float alpha=smoothstep(.04,.55,edge+wave)*(1.-smoothstep(.35,1.,uv0.y))*.62;
          vec3 c=mix(vec3(1.,.30,.008),vec3(.85,.04,.001),smoothstep(.2,1.,uv0.y));
          float hot=smoothstep(.45,.9,edge)*(1.-smoothstep(.3,.65,uv0.y));
          c=mix(c,vec3(1.,.65,.08),hot*.6);
          gl_FragColor=vec4(c*.9,alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          }`});
    });
    const emberMaterial=new THREE.MeshBasicMaterial({color:new THREE.Color(1,.14,.015).multiplyScalar(1.2),
      transparent:true,opacity:.9,blending:THREE.AdditiveBlending,depthWrite:false});
    const embers=new THREE.InstancedMesh(new THREE.SphereGeometry(.026,8,6),emberMaterial,16);
    const pit=metadata.layout.amenities.firepit.center,dummy=new THREE.Object3D();
    for(let i=0;i<16;i++){
      const angle=i*2.39996,radius=.32*Math.sqrt((i+.5)/16);
      dummy.position.copy(v(pit[0]+Math.cos(angle)*radius,pit[1]+Math.sin(angle)*radius,3.477));
      dummy.scale.set(1,.35,1);dummy.updateMatrix();embers.setMatrixAt(i,dummy.matrix);
    }
    state.flames.add(embers);
    setupPlaces();
    progress(95,"Finishing the lighting...");
    blendLights();updateCamera();
    for(const definition of heroes)bakeReflection(definition);
    applyEnvironment();
    await renderer.compileAsync(scene,camera);
    renderer.render(scene,camera);
    state.ready=true;state.loadMs=performance.now()-startedAt;
    state.entryBytes=performance.getEntriesByType("resource").reduce((s,r)=>s+r.encodedBodySize,0);
    progress(100,"Your duplex is ready.");$("enter").disabled=false;
    const priority=["F4-Living","F4-Kitchen","F4-Dining","F4-Landing","F4-shell","F5-shell","terrace"];
    const rank=p=>priority.includes(p.id)?priority.indexOf(p.id):priority.length;
    const later=lit.sort((a,b)=>rank(a)-rank(b));
    for(const definition of later){
      await loadPack(definition);
      if(definition.id.endsWith("shell"))bakeReflection(definition);
    }
  }catch(error){
    progress(0,"The viewer could not load: "+error.message);
    notify("Local viewer load failed: "+error.message,60000);
    console.error(error);
  }
}
function doorsBlock(p){
  const swing=doorItems.find(d=>d.kind==="swing");
  if(p[2]>=2&&!state.sitting?.swingAnchor&&swing&&(swing.target>.01||swing.progress>.01)&&
    circleRect(p[0],p[1],metadata.layout.amenities.swing.sweep_rect,WALK_RADIUS))return true;
  return doorItems.some(d=>interactionCollision(p,d,d.progress,WALK_RADIUS));
}
function roomAt(p){
  const level=metadata?.layout.levels.find(l=>l.id===(p[2]>=2?"F5":"F4"));
  const room=level?.rooms.find(r=>p[0]>r.rect[0]&&p[0]<r.rect[2]&&p[1]>r.rect[1]&&p[1]<r.rect[3]);
  return room?.name || (p[2]>2?"Terrace":"Private stair");
}
function firstPersonPitch(){
  if(/bath|WC/i.test(roomAt(state.position)))return .45;
  if(/Closet/i.test(roomAt(state.position)))return .12;
  if(/Kitchen/i.test(roomAt(state.position)))return .16;
  if(state.position[2]>2&&Math.hypot(state.position[0]-2.8,state.position[1]-4.6)<.7)return .40;
  if(state.position[2]>2&&Math.hypot(state.position[0]-9.2,state.position[1]-2.7)<.7)return .45;
  return 0;
}
const places=[];
function addNativeFurnitureBounds(){
  for(const level of metadata.layout.levels)for(const [index,item] of level.furniture.entries()){
    if(item.type==="shower"){
      const r=item.rect;
      metadata.colliders=metadata.colliders.filter(c=>c.name!==level.id+" shower"+index);
      metadata.colliders.push({name:"Shower glass",rect:[r[2]-.005,r[1],r[2]+.005,r[3]],
        z0:level.elevation+.06,z1:level.elevation+2.025});
    }
    if(item.type==="dining_table"){
      if(metadata.interactives.some(i=>i.subtype==="chair"))continue;
      const r=item.rect;
      const positions=[];
      for(const x of [r[0]+.4,r[2]-.4])positions.push([x,r[1]-.5,0],[x,r[3]+.5,Math.PI]);
      positions.push([r[0]-.5,(r[1]+r[3])/2,Math.PI/2],[r[2]+.5,(r[1]+r[3])/2,-Math.PI/2]);
      for(const [x,y,yaw] of positions){
        metadata.colliders.push({name:"Dining chair",rect:[x-.245,y-.245,x+.245,y+.245],z0:level.elevation,z1:level.elevation+.87});
        nativeSeats.push({name:"dining chair",rect:[x-.245,y-.245,x+.245,y+.245],position:[x,y,level.elevation],height:.515,yaw});
      }
    }
    if(item.type==="wc"){
      const dir={N:[0,-1],S:[0,1],E:[-1,0],W:[1,0]}[item.back];
      const center=[item.at[0]+dir[0]*.26,item.at[1]+dir[1]*.26];
      const points=[-.26,.32].flatMap(a=>[-.185,.185].map(b=>[center[0]+dir[0]*a-dir[1]*b,center[1]+dir[1]*a+dir[0]*b]));
      metadata.colliders.push({name:"Toilet",rect:[Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),
        Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))],z0:level.elevation+.325,z1:level.elevation+1.165});
    }
  }
}
function setupPlaces(){
  interactionWalls.length=0;
  for(const wall of metadata.colliders.filter(c=>/^F[45] wall\d/.test(c.name))){
    interactionWalls.push(new THREE.Box3(v(wall.rect[0],wall.rect[3],wall.z0),v(wall.rect[2],wall.rect[1],wall.z1)));
  }
  for(const level of metadata.layout.levels){
    for(const room of level.rooms){
      if(["Lift","Core lobby","Building stair","Theater entry","Upper hall","Hall"].includes(room.name))continue;
      const r=room.rect,center=[room.name==="Dining"?7.75:room.name==="Kitchen"?13.1:
        room.name==="Closet"?r[2]-.4:(r[0]+r[2])/2,
        room.name==="Dining"?2.7:room.name==="Kitchen"?1.3:
        room.name==="Closet"?r[3]-.4:(r[1]+r[3])/2,level.elevation],candidates=[];
      for(let x=r[0]+.35;x<r[2]-.3;x+=.25)for(let y=r[1]+.35;y<r[3]-.3;y+=.25){
        const p=[x,y,level.elevation];if(!blocked(p,metadata.colliders,WALK_RADIUS)&&!doorsBlock(p))candidates.push(p);
      }
      candidates.sort((a,b)=>Math.hypot(a[0]-center[0],a[1]-center[1])-Math.hypot(b[0]-center[0],b[1]-center[1]));
      if(candidates.length){
        const position=candidates[0];
        const fixtures=level.furniture.filter(f=>(f.rect||f.at)&&["basin","wc","shower","bed","sofa","kitchen","wardrobe","dining_table","tv"].includes(f.type))
          .filter(f=>{const [x,y]=f.rect?[(f.rect[0]+f.rect[2])/2,(f.rect[1]+f.rect[3])/2]:f.at;return x>=r[0]-.01&&x<=r[2]+.01&&y>=r[1]-.01&&y<=r[3]+.01;});
        const fixture=(room.name==="Home theater"?fixtures.find(f=>f.type==="tv"):null)||fixtures.find(f=>f.type==="basin")||fixtures[0];
        const target=fixture?(fixture.rect?[(fixture.rect[0]+fixture.rect[2])/2,(fixture.rect[1]+fixture.rect[3])/2]:[...fixture.at]):
          room.name==="Open lounge"?[8.2,5]:[(r[0]+r[2])/2,r[3]];
        if(room.name==="Kitchen"){target[0]=13.35;target[1]=2.95;}
        if(room.name==="Closet"){target[0]=position[0];target[1]=r[1]+.15;}
        if(fixture?.type==="wc"){
          const direction={N:[0,-1],S:[0,1],E:[-1,0],W:[1,0]}[fixture.back];
          target[0]+=direction[0]*.31;target[1]+=direction[1]*.31;
        }
        const height=room.name==="Closet"?1.4:
          ({basin:1.35,wc:.65,shower:1.4,bed:.8,sofa:.85,kitchen:1.1,wardrobe:1.25,dining_table:1.0,tv:1.5}[fixture?.type]??1.4);
        places.push({label:level.id+" / "+room.name,position,
          yaw:Math.atan2(target[0]-position[0],target[1]-position[1]),
          pitch:THREE.MathUtils.clamp(Math.atan2(EYE_HEIGHT-height,1.4+Math.hypot(target[0]-position[0],target[1]-position[1])),.08,.4)});
      }
    }
  }
  places.push({label:"Terrace / swing",position:[2.8,4.6,3],yaw:Math.PI,pitch:.04},
    {label:"Terrace / gazebo",position:[4.8,7.3,3],yaw:-.25,pitch:.20},
    {label:"Terrace / BBQ",position:[9.2,2.7,3],yaw:Math.atan2(-.15,-1.05),pitch:.52});
  places.forEach((p,i)=>{const option=document.createElement("option");option.value=String(i);option.textContent=p.label;$("go-to").append(option);});
  for(const level of metadata.layout.levels)for(const op of level.openings){
    if(op.type!=="window")continue;
    const r=op.at,z=level.elevation;
    windowBounds.push(new THREE.Box3().setFromPoints([v(r[0],r[1],z+(op.sill??.9)),v(r[2],r[3],z+(op.head??2.2))]));
  }
}
function setMenu(value){
  state.menu=value;$("menu").hidden=!value;keys.clear();
  if(value){document.exitPointerLock?.();$("close-menu").focus();}
}
function interactionAim(item){
  return item.object.localToWorld(item.aimLocal.clone());
}
function closest(){
  const items=doorItems.map(item=>{
    const aim=interactionAim(item);
    let distance=Math.hypot(state.position[0]-aim.x,state.position[1]+aim.z,
      state.position[2]-(item.floor==="F4"?0:3));
    if(item.kind==="hinge")distance=Math.min(distance,Math.hypot(
      state.position[0]-(item.rect[0]+item.rect[2])/2,
      state.position[1]-(item.rect[1]+item.rect[3])/2,
      state.position[2]-(item.floor==="F4"?0:3)));
    return {type:"door",item,aim,distance};
  });
  const pit=metadata.layout.amenities.firepit.center;
  items.push({type:"fire",distance:Math.hypot(state.position[0]-pit[0],state.position[1]-pit[1],state.position[2]-3)});
  for(const control of controls)items.push({type:control.kind,item:control,
    distance:Math.hypot(...state.position.map((p,i)=>p-control.position[i]))});
  const score=entry=>{
    const p=entry.item?.position||(entry.item?.rect?
      [(entry.item.rect[0]+entry.item.rect[2])/2,(entry.item.rect[1]+entry.item.rect[3])/2]:pit);
    const height=entry.item?.z0!=null?(entry.item.z0+entry.item.z1)/2:
      entry.type==="door"?entry.item.position[2]:
      (entry.item?.position?.[2]??3)+(entry.type==="fire"?.45:1.05);
    const aim=entry.aim||entry.item?.aim||v(p[0],p[1],height);
    const origin=v(state.position[0],state.position[1],state.position[2]+1.45);
    const direction=aim.clone().sub(origin),distance=direction.length();
    interactionRay.set(origin,direction.normalize());
    if(interactionWalls.some(wall=>!wall.containsPoint(aim)&&interactionRay.intersectBox(wall,interactionHit)&&
      interactionHit.distanceTo(origin)<distance-.04))return Infinity;
    const facing=camera.getWorldDirection(new THREE.Vector3()).dot(aim.clone().sub(camera.position).normalize());
    return facing>.65?entry.distance+32*(1-facing):Infinity;
  };
  return items.filter(i=>i.distance<1.55).map(entry=>({...entry,score:score(entry)}))
    .filter(entry=>Number.isFinite(entry.score)).sort((a,b)=>a.score-b.score)[0];
}
function seats(){
  const result=[...nativeSeats];
  const table=metadata.layout.levels[0].furniture.find(f=>f.type==="dining_table")?.rect;
  for(const item of doorItems.filter(i=>i.subtype==="chair")){
    const point=item.object.getWorldPosition(new THREE.Vector3());
    result.push({name:item.id,position:[point.x,-point.z,0],height:.515,
      yaw:Math.atan2((table[0]+table[2])/2-point.x,(table[1]+table[3])/2+point.z)});
  }
  for(const level of metadata.layout.levels)for(const f of level.furniture){
    if(!["sofa","chair","bed","armchair","recliner"].includes(f.type)||!f.rect)continue;
    result.push({name:level.id+" "+f.type,rect:f.rect,position:[(f.rect[0]+f.rect[2])/2,(f.rect[1]+f.rect[3])/2,level.elevation],
      yaw:{N:Math.PI,S:0,E:-Math.PI/2,W:Math.PI/2}[f.back]??0,
      height:f.type==="bed"?.58:f.type==="sofa"?.52:.48});
  }
  const a=metadata.layout.amenities;
  result.push({name:"north-facing swing",rect:a.swing.bench_rect,position:[(a.swing.bench_rect[0]+a.swing.bench_rect[2])/2,(a.swing.bench_rect[1]+a.swing.bench_rect[3])/2,3],yaw:0,height:.65});
  const sofa=a.gazebo.sofa_rect;
  result.push({name:"gazebo sofa",rect:sofa,position:[(sofa[0]+sofa[2])/2,(sofa[1]+sofa[3])/2,3],yaw:Math.PI,height:.52});
  for(const r of a.gazebo.chairs){
    const x=(r[0]+r[2])/2,y=(r[1]+r[3])/2;
    result.push({name:"gazebo chair",rect:r,position:[x,y,3],height:.52,
      yaw:Math.atan2(a.firepit.center[0]-x,a.firepit.center[1]-y)});
  }
  return result.map((seat,index)=>seatFrame({...seat,id:seat.name+":"+index}));
}
function nearbySeat(){
  const isBlocked=p=>blocked(p,metadata.colliders,WALK_RADIUS)||doorsBlock(p);
  const swing=doorItems.find(d=>d.kind==="swing");
  return seats().filter(seat=>seat.name!=="north-facing swing"||!swing||(swing.target<.01&&swing.progress<.01))
    .filter(seat=>Math.hypot(state.position[0]-seat.front[0],state.position[1]-seat.front[1])<1.8)
    .map(seat=>seatApproach(state.position,seat,isBlocked)).filter(Boolean)
    .sort((a,b)=>a.distance-b.distance)[0];
}
function tone(kind){
  if(!state.sound)return;
  ensureAudio();
  const duration=kind==="step"?.10:kind==="sit"?.17:.28;
  const buffer=audio.createBuffer(1,Math.ceil(audio.sampleRate*duration),audio.sampleRate);
  const samples=buffer.getChannelData(0);
  for(let i=0;i<samples.length;i++)samples[i]=(Math.random()*2-1)*Math.exp(-i/samples.length*5);
  const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
  source.buffer=buffer;filter.type="lowpass";filter.frequency.value=kind==="step"?650:kind==="sit"?1400:850;
  gain.gain.value=kind==="step"?.10:kind==="sit"?.035:.06;
  source.connect(filter);filter.connect(gain);gain.connect(audio.destination);source.start();
  source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
}
function ensureAudio(){
  audio ||= new AudioContext();
  if(audio.state==="suspended")audio.resume().catch(error=>{notify("Sound could not start: "+error.message);console.error(error);});
  if(ambience)return;
  const buffer=audio.createBuffer(1,audio.sampleRate*2,audio.sampleRate),samples=buffer.getChannelData(0);
  let previous=0;
  for(let i=0;i<samples.length;i++){previous=(previous+.02*(Math.random()*2-1))/1.02;samples[i]=previous*3.5;}
  ambience={};
  for(const [name,cutoff] of [["wind",300],["fire",950]]){
    const source=audio.createBufferSource(),filter=audio.createBiquadFilter(),gain=audio.createGain();
    source.buffer=buffer;source.loop=true;filter.type="lowpass";filter.frequency.value=cutoff;
    gain.gain.value=0;source.connect(filter);filter.connect(gain);gain.connect(audio.destination);source.start();
    ambience[name]=gain;
  }
}
function updateSound(){
  if(!ambience)return;
  const outside=state.position[2]>=2&&roomAt(state.position)==="Terrace";
  const pit=metadata.layout.amenities.firepit.center;
  const distance=Math.hypot(state.position[0]-pit[0],state.position[1]-pit[1],state.position[2]-3);
  ambience.wind.gain.setTargetAtTime(state.sound?(outside?.014:.002):0,audio.currentTime,.1);
  ambience.fire.gain.setTargetAtTime(state.sound&&state.fire?.016/Math.max(1,distance):0,audio.currentTime,.1);
}
function setRoomLight(item,on){
  const pack=packs.find(p=>p.name===item.room);
  if(!pack){notify("This room's lighting is unavailable.",60000);throw Error("Missing light pack: "+item.room);}
  item.on=on;pack.disabled=!on;blendLights();
  if($("room-light")?.value===item.room)$("room-light-on").checked=on;
}
function setupLightMenu(){
  const lights=controls.filter(c=>c.kind==="light");
  if(!lights.length)return;
  const label=document.createElement("label");label.textContent="Room lights";
  const select=document.createElement("select");select.id="room-light";
  for(const light of lights){
    const option=document.createElement("option");option.value=light.room;
    option.textContent=light.room.slice(0,2)+" / "+light.label;select.append(option);
  }
  select.value=lights.find(c=>c.room==="F4-Living")?.room||lights[0].room;label.append(select);
  const toggle=document.createElement("label");toggle.className="inline";toggle.textContent="This room's lamps";
  const input=document.createElement("input");input.id="room-light-on";input.type="checkbox";input.checked=true;toggle.append(input);
  select.onchange=()=>input.checked=lights.find(c=>c.room===select.value).on;
  input.onchange=()=>setRoomLight(lights.find(c=>c.room===select.value),input.checked);
  $("light-buttons").parentElement.append(label,toggle);
}
function interact(){
  const candidate=closest();if(!candidate)return;
  if(candidate.type==="fire"){state.fire=!state.fire;$("fire").checked=state.fire;blendLights();notify(state.fire?"Gazebo fire on - visual concept only":"Gazebo fire off");tone("door");return;}
  const item=candidate.item;
  if(candidate.type==="water"){item.on=!item.on;item.object.visible=item.on;tone("door");return;}
  if(candidate.type==="screen"){item.on=!item.on;screenMaterial.uniforms.on.value=Number(item.on);return;}
  if(candidate.type==="light"){
    setRoomLight(item,!item.on);return;
  }
  if(item.locked){notify("Shared building core: outside this duplex walkthrough.");return;}
  const target=item.target>.5?0:1;
  if(item.kind==="swing"&&target&&!state.sitting?.swingAnchor&&
    circleRect(state.position[0],state.position[1],metadata.layout.amenities.swing.sweep_rect,WALK_RADIUS)){
    notify("Sit on the stopped swing, or step outside its sweep before moving it.");return;
  }
  for(const member of item.pair?doorItems.filter(d=>d.pair===item.pair):[item])member.target=target;
  tone("door");
}
function plainName(item){
  if(item.pair)return item.pair_label;
  if(item.kind==="swing")return "the swing";
  if(/washbasin cabinet/i.test(item.id))return "the washbasin cabinet";
  if(item.subtype==="wardrobe"){
    const position=[(item.rect[0]+item.rect[2])/2,(item.rect[1]+item.rect[3])/2,item.floor==="F5"?3:0];
    return /bath|WC/i.test(roomAt(position))?"the washbasin cabinet":"the wardrobe";
  }
  if(item.subtype==="vanity")return "the washbasin cabinet";
  if(item.subtype==="cabinet")return "the kitchen cabinet";
  if(item.subtype==="fridge")return item.id.toLowerCase().includes("freezer")?"the freezer":"the fridge";
  if(item.subtype==="chair")return "the dining chair";
  if(item.id.includes("drawer"))return "the kitchen drawer";
  if(item.kind==="slider")return "the balcony sliding door";
  if(item.id.includes("BBQ"))return "the BBQ lid";
  if(item.id.includes("Oven"))return "the oven";
  const x=(item.rect[0]+item.rect[2])/2,y=(item.rect[1]+item.rect[3])/2;
  const level=metadata.layout.levels.find(l=>l.id===item.floor);
  const room=level.rooms.find(r=>x>=r.rect[0]-.16&&x<=r.rect[2]+.16&&y>=r.rect[1]-.16&&y<=r.rect[3]+.16&&
    ["bath","bedroom"].includes(r.use));
  if(room)return "the "+room.name.toLowerCase()+" door";
  return "the door";
}
function sit(){
  if(state.jump.active)return;
  if(state.seatStandPending)return;
  if(state.seatApproach){state.seatApproach=null;notify("Seat approach cancelled.");return;}
  if(state.sitting){
    if(recordedMotion.name==="sit"){notify("Finish sitting before standing up.");return;}
    const swing=state.sitting.swingAnchor&&doorItems.find(d=>d.kind==="swing");
    if(swing&&(swing.target>.005||swing.progress>.005)){
      swing.target=0;state.seatStandPending=true;notify("Stopping the swing before standing.");return;
    }
    const candidates=[state.sitting.standPoint,...state.sitting.standPoints];
    const free=candidates.find(p=>!blocked(p,metadata.colliders,WALK_RADIUS)&&!doorsBlock(p));
    if(!free){notify("Make room in front of the seat before standing up.");return;}
    state.avatarTransition={kind:"stand",from:[...state.position],seat:state.sitting,
      fromPelvis:state.pelvis.getWorldPosition(new THREE.Vector3())};
    state.position=[...free];state.sitting=null;tone("sit");return;
  }
  if(state.avatarTransition?.kind==="stand")return;
  const seat=nearbySeat();if(!seat)return;
  keys.clear();state.seatApproach={seat,stage:"walk"};
}
function settleSeat(seat){
  state.sitting={...seat};state.position=[...seat.position];state.yaw=seat.yaw;tone("sit");
  state.seatApproach=null;
  state.avatarTransition={kind:"sit",from:[...seat.standPoint],seat,
    fromPelvis:state.pelvis.getWorldPosition(new THREE.Vector3())};
  const carrier=doorItems.find(i=>i.subtype==="chair"&&i.id===seat.name);
  if(carrier)state.sitting.carrier=carrier.id;
  if(seat.name==="north-facing swing"){
    const swing=doorItems.find(i=>i.kind==="swing");
    if(swing){
      swing.object.updateMatrixWorld(true);
      state.sitting.swingAnchor=swing.object.worldToLocal(v(seat.position[0],seat.position[1],3+seat.height));
      state.sitting.swingFrontAnchor=swing.object.worldToLocal(v(seat.front[0],seat.front[1],3+seat.height));
    }
  }
}
function updateDoors(dt){
  for(const item of doorItems){
    if(state.sitting?.carrier===item.id&&Math.abs(item.target-item.progress)>.001){
      item.target=item.progress;notify("Stand up before moving the chair.");
    }
    const next=THREE.MathUtils.damp(item.progress,item.target,6,dt);
    if(item.kind!=="swing"&&state.sitting?.carrier!==item.id&&interactionCollision(state.position,item,next,WALK_RADIUS)&&!interactionCollision(state.position,item,item.progress,WALK_RADIUS)){
      item.target=item.progress;notify("Step clear of the moving door or drawer, then press E again.");continue;
    }
    item.progress=next;
    if(item.kind==="door"||item.kind==="hinge"){
      const axis=item.kind==="hinge"?v(...item.axis):new THREE.Vector3(0,1,0);
      item.object.quaternion.copy(item.rest).multiply(new THREE.Quaternion().setFromAxisAngle(axis,item.angle*next));
    }else if(item.kind==="swing"){
      const angle=Math.sin(performance.now()*.0018)*item.angle*next;
      item.object.quaternion.copy(item.rest).multiply(new THREE.Quaternion().setFromAxisAngle(v(...item.axis),angle));
      if(state.sitting?.swingAnchor){
        item.object.updateMatrixWorld(true);
        const point=item.object.localToWorld(state.sitting.swingAnchor.clone());
        state.position=[point.x,-point.z,3];state.sitting.height=point.y-3;state.sitting.swingAngle=angle;
        const front=item.object.localToWorld(state.sitting.swingFrontAnchor.clone());
        state.sitting.front=[front.x,-front.z,3];state.sitting.position=[...state.position];
      }
    }else item.object.position.copy(item.origin).addScaledVector(v(...item.delta),next);
  }
}
function initializeLegs(){
  state.avatar.updateMatrixWorld(true);
  state.avatar.traverse(object=>{if(object.isSkinnedMesh)object.skeleton.update();});
  const sole=new THREE.Box3().setFromObject(state.avatar,true).min.y;
  state.pelvis=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Pelvis").obj;
  const idle=state.pelvis.getWorldPosition(new THREE.Vector3()).sub(state.avatar.position);
  state.idlePelvisHeight=idle.y;state.idlePelvisOffset=new THREE.Vector3(idle.x,0,idle.z);
  for(const side of ["L","R"]){
    const get=name=>bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 "+side+" "+name)?.obj;
    const hip=get("Thigh"),knee=get("Calf"),ankle=get("Foot"),toe=get("Toe0");
    if(!hip||!knee||!ankle||!toe)throw Error("The visitor rig is missing a complete leg");
    const h=hip.getWorldPosition(new THREE.Vector3()),k=knee.getWorldPosition(new THREE.Vector3()),a=ankle.getWorldPosition(new THREE.Vector3());
    legs.push({hip,knee,ankle,toe,toeRest:toe.quaternion.clone(),floorRotation:ankle.getWorldQuaternion(new THREE.Quaternion()),
      upper:h.distanceTo(k),lower:k.distanceTo(a),anchor:null,
      footwear:footwearMeshes.map(({mesh,vertices})=>{
        const joints=new Set(mesh.skeleton.bones.flatMap((bone,index)=>
          new RegExp("^Bip01 "+side+" (Foot|Toe0)").test(bone.name.replaceAll("_"," "))?[index]:[]));
        const {skinIndex,skinWeight}=mesh.geometry.attributes;
        return {mesh,vertices:vertices.filter(index=>{
          let weight=0;
          for(let component=0;component<4;component++)if(joints.has(skinIndex.getComponent(index,component)))
            weight+=skinWeight.getComponent(index,component);
          return weight>=.5;
        })};
      }),
      previousNative:null,offset:new THREE.Vector3(),
      ankleHeight:a.y-sole,stance:false,contactError:0,reachError:0});
  }
  }
  function footSoleHeight(leg){
    let minimum=Infinity;const point=new THREE.Vector3();
    for(const {mesh,vertices} of leg.footwear){
      mesh.skeleton.update();
      for(const index of vertices){
        point.fromBufferAttribute(mesh.geometry.attributes.position,index);
        mesh.applyBoneTransform(index,point).applyMatrix4(mesh.matrixWorld);
        minimum=Math.min(minimum,point.y);
      }
    }
    if(!Number.isFinite(minimum))throw Error("Missing skinned shoe contact points");
    return minimum;
  }
function aimBone(bone,child,target){
  const position=bone.getWorldPosition(new THREE.Vector3());
  const from=child.getWorldPosition(new THREE.Vector3()).sub(position).normalize();
  const to=target.clone().sub(position).normalize();
  const desired=new THREE.Quaternion().setFromUnitVectors(from,to).multiply(bone.getWorldQuaternion(new THREE.Quaternion()));
  bone.quaternion.copy(bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(desired));
  bone.updateMatrixWorld(true);
}
function groundAt(point){
  const floor=stairHeight(point.x,-point.z,state.position[2]);
  const level=metadata.layout.levels.find(l=>l.id===(floor>=2?"F5":"F4"));
  const tray=level.furniture.find(f=>f.type==="shower"&&point.x>f.rect[0]&&point.x<f.rect[2]&&
    -point.z>f.rect[1]&&-point.z<f.rect[3]);
  return tray?level.elevation+.06:floor;
}
function correctRecordedFeet(dt){
  const facing=new THREE.Vector3(Math.sin(state.avatarYaw),0,-Math.cos(state.avatarYaw));
  for(const leg of legs){
    const seat=state.sitting||state.avatarTransition?.seat||state.seatApproach?.seat;
    const native=leg.ankle.getWorldPosition(new THREE.Vector3());
    const approachNeedsClearance=state.seatApproach&&seat&&
      (native.x-seat.front[0])*seat.forward[0]+(-native.z-seat.front[1])*seat.forward[1]<.16;
    if(seat&&(!state.seatApproach||approachNeedsClearance)){
      const original=leg.ankle.getWorldPosition(new THREE.Vector3()),hip=leg.hip.getWorldPosition(new THREE.Vector3());
      const target=v(...seatedFootTarget([original.x,-original.z,original.y],[hip.x,-hip.z,hip.y],
        seat,leg.ankleHeight,leg.upper+leg.lower));
      if(state.seatApproach)target.y=Math.max(original.y,target.y);
      const rotation=state.seatApproach?leg.ankle.getWorldQuaternion(new THREE.Quaternion()):
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI-state.avatarYaw).multiply(leg.floorRotation);
      const solution=twoBoneKnee(hip.toArray(),target.toArray(),leg.upper,leg.lower,facing.toArray());
      aimBone(leg.hip,leg.knee,new THREE.Vector3(...solution.knee));
      aimBone(leg.knee,leg.ankle,new THREE.Vector3(...solution.ankle));
      leg.ankle.quaternion.copy(leg.ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation));
      if(!state.seatApproach)leg.toe.quaternion.copy(leg.toeRest);
      leg.ankle.updateMatrixWorld(true);
      leg.stance=false;leg.anchor=null;leg.previousNative=null;leg.offset.set(0,0,0);
      leg.contactError=leg.ankle.getWorldPosition(new THREE.Vector3()).distanceTo(target);
      leg.reachError=solution.reachError;continue;
    }
    const original=leg.ankle.getWorldPosition(new THREE.Vector3()),floor=groundAt(original);
    const sole=state.seatApproach?footSoleHeight(leg):null;
    const ground=floor+(sole==null?leg.ankleHeight:original.y-sole);
    const velocity=leg.previousNative?Math.hypot(original.x-leg.previousNative.x,original.z-leg.previousNative.z)/dt:0;
    leg.previousNative=original.clone();
    const stance=!state.sitting&&!state.jump.active&&original.y<=ground+.035&&velocity<.45;
    leg.stance=stance;leg.contactError=0;leg.reachError=0;
    const desired=new THREE.Vector3();
    if(stance){
      if(!leg.anchor)leg.anchor=original.clone();
      const vertical=ground-original.y;
      if(onStairs()||Math.abs(vertical)<.06)desired.y=THREE.MathUtils.clamp(vertical,-.05,.20);
      const slide=new THREE.Vector3(leg.anchor.x-original.x,0,leg.anchor.z-original.z);
      if(slide.length()>.08)leg.anchor.lerp(original,1-Math.exp(-8*dt));
      desired.add(slide.clampLength(0,.045));
    }else leg.anchor=null;
    if(sole!=null&&sole<floor)desired.y=Math.max(desired.y,floor-sole);
    leg.offset.lerp(desired,1-Math.exp(-20*dt));
    if(sole!=null)leg.offset.y=desired.y;
    if(leg.offset.lengthSq()<1e-8)continue;
    const target=original.clone().add(leg.offset);
    const rotation=leg.ankle.getWorldQuaternion(new THREE.Quaternion()),hip=leg.hip.getWorldPosition(new THREE.Vector3());
    const solution=twoBoneKnee(hip.toArray(),target.toArray(),leg.upper,leg.lower,facing.toArray());
    aimBone(leg.hip,leg.knee,new THREE.Vector3(...solution.knee));
    aimBone(leg.knee,leg.ankle,new THREE.Vector3(...solution.ankle));
    leg.ankle.quaternion.copy(leg.ankle.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(rotation));
    leg.ankle.updateMatrixWorld(true);
    leg.contactError=leg.ankle.getWorldPosition(new THREE.Vector3()).distanceTo(target);
    leg.reachError=solution.reachError;
  }
}
function animateAvatar(moving,dt,distance,direction){
  if(!state.avatar)return;
  const previousYaw=state.avatarYaw;
  if(state.sitting){
    const seat=state.sitting;
    const t=recordedMotion.name==="sit"?Math.min(1,recordedMotion.elapsed/recordedMotion.actions.get("sit").getClip().duration):1;
    const difference=Math.atan2(Math.sin(seat.yaw-seat.approachYaw),Math.cos(seat.yaw-seat.approachYaw));
    state.avatarYaw=seat.approachYaw+difference*t;
  }
  else if(state.seatApproach?.stage==="turn"){
    const target=state.seatApproach.seat.approachYaw;
    const difference=Math.atan2(Math.sin(target-state.avatarYaw),Math.cos(target-state.avatarYaw));
    state.avatarYaw+=difference*(1-Math.exp(-8*dt));
    if(Math.abs(difference)<.035)settleSeat(state.seatApproach.seat);
  }
  else if(moving){
    const target=Math.atan2(direction.x,-direction.z);
    const difference=Math.atan2(Math.sin(target-state.avatarYaw),Math.cos(target-state.avatarYaw));
    state.avatarYaw+=difference*(1-Math.exp(-8*dt));
  }
  state.avatar.position.copy(v(...state.position));
  state.avatar.position.y+=state.jump.height;
  state.avatar.rotation.set(state.sitting?.swingAngle||0,Math.PI-state.avatarYaw,0);
  state.avatar.visible=state.mode==="third";
  for(const bone of bones)bone.obj.quaternion.copy(bone.rest);
  recordedMotion?.update(dt,distance/dt,(state.avatarYaw-previousYaw)/dt,Boolean(state.sitting),state.menu);
  const transition=state.avatarTransition;
  if(transition){
    const tail=transition.kind==="stand"&&recordedMotion.name==="idle"&&
      recordedMotion.actions.get("stand").getEffectiveWeight()>.001;
    if(moving||recordedMotion.name!==transition.kind&&!tail)state.avatarTransition=null;
    else{
      const duration=recordedMotion.actions.get(transition.kind).getClip().duration;
      const t=tail?1:Math.min(1,recordedMotion.elapsed/duration),blend=t*t*(3-2*t);
      state.avatar.position.copy(v(...transition.from).lerp(v(...state.position),blend));
    }
  }
  if(state.sitting){
    state.avatar.updateMatrixWorld(true);
    const pelvis=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Pelvis");
    if(pelvis){
      if(!state.avatarTransition)
        state.avatar.position.y+=state.position[2]+state.sitting.height+.10-pelvis.obj.getWorldPosition(new THREE.Vector3()).y;
    }
  }
  if(state.sitting||state.avatarTransition){
      state.avatar.updateMatrixWorld(true);
      const pelvis=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Pelvis").obj;
      const actual=pelvis.getWorldPosition(new THREE.Vector3());
      const transition=state.avatarTransition;
      const duration=transition?recordedMotion.actions.get(transition.kind).getClip().duration:1;
      const t=transition&&recordedMotion.name===transition.kind?Math.min(1,recordedMotion.elapsed/duration):1,blend=t*t*(3-2*t);
      const desired=v(...state.position);
      desired.y+=transition?.kind==="stand"?state.idlePelvisHeight:state.sitting.height+.10;
      if(transition?.kind==="stand")desired.add(state.idlePelvisOffset.clone().applyQuaternion(state.avatar.quaternion));
      if(transition)desired.lerpVectors(transition.fromPelvis,desired.clone(),blend);
      state.avatar.position.y+=desired.y-actual.y;
      state.avatar.position.x+=desired.x-actual.x;state.avatar.position.z+=desired.z-actual.z;
  }
  state.avatar.updateMatrixWorld(true);
  correctRecordedFeet(dt);
  applyEnvironment();
}
function updateCamera(dt=1/60){
  state.cameraGround=state.cameraGround==null?state.position[2]:
    THREE.MathUtils.damp(state.cameraGround,state.position[2],14,dt);
  const head=v(state.position[0],state.position[1],state.cameraGround+state.jump.height+(state.sitting?1.3:1.66));
  if((state.sitting||state.avatarTransition)&&state.avatar){
    const bone=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 Head").obj;
    head.copy(bone.getWorldPosition(new THREE.Vector3()));head.y+=.05;
  }
  const forward=new THREE.Vector3(Math.sin(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch),-Math.cos(state.yaw)*Math.cos(state.pitch));
  if(state.mode==="first"){
    if(camera.fov!==55){camera.fov=55;camera.updateProjectionMatrix();}
    camera.position.copy(head);camera.lookAt(head.clone().add(forward));return;
  }
  const level=metadata?.layout.levels.find(l=>l.id===(state.position[2]>=2?"F5":"F4"));
  const room=level?.rooms.find(r=>state.position[0]>r.rect[0]&&state.position[0]<r.rect[2]&&state.position[1]>r.rect[1]&&state.position[1]<r.rect[3]);
  const area=room?(room.rect[2]-room.rect[0])*(room.rect[3]-room.rect[1]):100;
  const stair=onStairs(),fov=stair?85:area<15?80:65;
  if(camera.fov!==fov){camera.fov=fov;camera.updateProjectionMatrix();}
  const kitchen=room?.name==="Kitchen";
  const offset=forward.clone().multiplyScalar(-(stair?1.5:kitchen?1.65:area<8?1.05:2.65));
  offset.y+=stair?0:.25;
  offset.add(new THREE.Vector3(Math.cos(state.yaw),0,Math.sin(state.yaw))
    .multiplyScalar((stair?-.25:kitchen?.7:-1)*Math.min(1,camera.aspect)));
  scene.updateMatrixWorld(true);
  cast.set(head,offset.clone().normalize());cast.far=offset.length();
  const hits=cast.intersectObjects(solidMeshes,false).filter(h=>h.distance>.025);
  let distance=hits.length?Math.max(.12,hits[0].distance-.12):offset.length();
  for(const box of windowBounds){
    const hit=cast.ray.intersectBox(box,new THREE.Vector3());
    if(hit)distance=Math.min(distance,Math.max(.12,hit.distanceTo(head)-.12));
  }
  camera.position.copy(head).add(offset.normalize().multiplyScalar(distance));
  if(state.avatar)state.avatar.visible=distance>.45;
  camera.lookAt(head);
}
function onStairs(){
  const [x,y]=state.position;
  return x>=8.3&&x<=10.5&&y>=6.8&&y<=10.4;
}
function jumpClearance(){
  scene.updateMatrixWorld(true);
  let clearance=.53;
  for(const [x,y] of [[0,0],[-.2,0],[.2,0],[0,-.2],[0,.2]]){
    cast.set(v(state.position[0]+x,state.position[1]+y,state.position[2]+1.85),new THREE.Vector3(0,1,0));
    cast.far=.7;
    const hit=cast.intersectObjects(solidMeshes,false).find(hit=>hit.distance>.001);
    if(hit)clearance=Math.min(clearance,Math.max(0,hit.distance-.05));
  }
  return clearance;
}
function jump(){
  if(state.sitting||state.jump.active||onStairs())return;
  const clearance=jumpClearance();
  if(clearance<.08){notify("Not enough headroom to jump here.");return;}
  state.jump={height:0,velocity:Math.min(3.2,Math.sqrt(2*9.81*clearance)),active:true};
}
let last=performance.now(),stepClock=0,frames=0,fpsStart=last;
function frame(now){
  requestAnimationFrame(frame);
  const elapsed=(now-last)/1000,dt=Math.min(elapsed,.05);last=now;
  let moving=false,distance=0,direction=new THREE.Vector3(Math.sin(state.yaw),0,-Math.cos(state.yaw));
  if(metadata&&state.entered&&!state.menu){
    Object.assign(state,heldLook(keys,state.yaw,state.pitch,dt));
    if(state.jump.active)state.jump=jumpStep(state.jump,dt,jumpClearance());
    if(!state.sitting&&!state.seatApproach){
      const side=(keys.has("KeyD")?1:0)-(keys.has("KeyA")?1:0)+state.touchWalk[0];
      const forward=(keys.has("KeyW")?1:0)-(keys.has("KeyS")?1:0)+state.touchWalk[1];
      const length=Math.hypot(side,forward)||1,speed=onStairs()?(keys.has("ShiftLeft")?.8:.55):
        keys.has("ShiftLeft")||keys.has("ShiftRight")?RUN_SPEED:WALK_SPEED;
      const delta=[(forward*Math.sin(state.yaw)+side*Math.cos(state.yaw))*dt*speed/length,
        (forward*Math.cos(state.yaw)-side*Math.sin(state.yaw))*dt*speed/length];
      const previous=state.position;
      state.position=move(previous,delta,metadata.colliders,doorsBlock,WALK_RADIUS);
      const level=metadata.layout.levels.find(l=>l.id===(state.position[2]>=2?"F5":"F4"));
      const tray=level.furniture.find(f=>f.type==="shower"&&state.position[0]>f.rect[0]&&
        state.position[0]<f.rect[2]&&state.position[1]>f.rect[1]&&state.position[1]<f.rect[3]);
      if(tray)state.position[2]=level.elevation+.06;
      distance=Math.hypot(previous[0]-state.position[0],previous[1]-state.position[1]);
      moving=distance>.0001;
      if(moving)direction.set(state.position[0]-previous[0],0,previous[1]-state.position[1]).normalize();
      if(moving){stepClock+=dt;if(stepClock>.42){tone("step");stepClock=0;}}
    }
    if(state.seatApproach?.stage==="walk"){
      const seat=state.seatApproach.seat,point=seat.standPoint;
      const dx=point[0]-state.position[0],dy=point[1]-state.position[1],remaining=Math.hypot(dx,dy);
      if(remaining<.015){state.position=[...point];state.seatApproach.stage="turn";}
      else{
        const amount=Math.min(remaining,dt*WALK_SPEED),previous=state.position;
        state.position=move(previous,[dx/remaining*amount,dy/remaining*amount],metadata.colliders,doorsBlock,WALK_RADIUS);
        distance=Math.hypot(state.position[0]-previous[0],state.position[1]-previous[1]);moving=distance>.0001;
        if(moving)direction.set(state.position[0]-previous[0],0,previous[1]-state.position[1]).normalize();
        else{state.seatApproach=null;notify("The approach to this seat is blocked.");}
      }
    }
    updateDoors(dt);
    if(state.seatStandPending&&doorItems.find(d=>d.kind==="swing").progress<.005){
      state.seatStandPending=false;sit();
    }
    nearest=closest();const seat=nearbySeat();
    const action=nearest?.type==="fire"?"E  Toggle gazebo fire":
      nearest?.type==="water"?"E  "+(nearest.item.on?"Stop ":"Run ")+nearest.item.label:
      nearest?.type==="screen"?"E  Turn "+(nearest.item.on?"off":"on")+" the theater screen":
      nearest?.type==="light"?"E  Turn "+(nearest.item.on?"off ":"on ")+nearest.item.label:
      nearest?.item?.locked?"Shared core - closed boundary":
      nearest?"E  "+(nearest.item.kind==="swing"?(nearest.item.target>.5?"Stop ":"Move "):
        nearest.item.subtype==="chair"?(nearest.item.target>.5?"Push in ":"Pull out "):
        nearest.item.target>.5?"Close ":"Open ")+plainName(nearest.item):"";
    const prompt=state.seatStandPending?"Stopping the swing before standing...":
      state.seatApproach?"Approaching the open side · F  Cancel":
      state.avatarTransition?.kind==="stand"?"Standing up...":
      state.sitting?(recordedMotion.name==="sit"?"Sitting down...":"F  Stand up")+(action?" · "+action:""):
      [action,seat?"F  Sit on "+seat.name.replace(/^F[45] /,"the "):""].filter(Boolean).join(" · ");
    $("prompt").textContent=prompt;$("prompt").style.display=prompt?"block":"none";
    const current=[...roomModels.values()].find(r=>r.definition.floor===(state.position[2]>=2?"F5":"F4")
      &&r.definition.room===roomAt(state.position));
    $("place").textContent=(state.position[2]>=2?"FLOOR 5":"FLOOR 4")+" / "+roomAt(state.position)+
      (current?.definition.clay?" / clay - lighting unfinished":current&&!current.loaded?" / preview lighting":"");
  }
  animateAvatar(moving,dt,distance,direction);
  updateSound();
  if(state.flames)state.flames.traverse(obj=>{
    if(obj.userData.restScale){const s=1+.12*Math.sin(now*.005+obj.id);obj.scale.copy(obj.userData.restScale);obj.scale.y*=s;
      obj.material.uniforms.clock.value=now*.001;}
  });
  if(screenMaterial)screenMaterial.uniforms.clock.value=now*.001;
  for(const control of controls.filter(c=>c.kind==="water"&&c.on))
    control.object.traverse(obj=>{if(obj.isMesh)obj.material.uniforms.clock.value=now*.001;});
  updateCamera(dt);renderer.render(scene,camera);
  if(state.ready&&!state.menu){state.frameCount++;state.seconds+=elapsed;}
  frames++;
  if(now-fpsStart>1000){state.fps=frames*1000/(now-fpsStart);$("fps").textContent=Math.round(state.fps)+" FPS";frames=0;fpsStart=now;}
}
$("enter").addEventListener("click",()=>{
  state.entered=true;$("title").hidden=true;$("hud").hidden=false;$("help").hidden=false;$("crosshair").hidden=false;
  $("touch").hidden=!matchMedia("(pointer:coarse)").matches;notify("WASD walks; arrows or drag look. Click for mouse look, Esc releases. Shift runs, Space jumps.");
});
$("menu-button").onclick=()=>setMenu(true);$("close-menu").onclick=()=>setMenu(false);
document.addEventListener("keydown",event=>{
  if(["INPUT","SELECT"].includes(document.activeElement.tagName))return;
  if(["Tab","KeyW","KeyA","KeyS","KeyD","Space","ArrowLeft","ArrowRight","ArrowUp","ArrowDown","Enter"].includes(event.code))event.preventDefault();
  if(!state.entered)return;
  if(event.code==="Tab"&&!event.repeat){setMenu(!state.menu);return;}
  if(event.code==="Escape"){document.exitPointerLock?.();setMenu(false);return;}
  if(state.menu)return;
  keys.add(event.code);
  if(!event.repeat&&["KeyE","Enter"].includes(event.code))interact();
  if(!event.repeat&&event.code==="Space")jump();
  if(!event.repeat&&event.code==="KeyF")sit();
  if(!event.repeat&&event.code==="KeyV"){state.mode=state.mode==="third"?"first":"third";if(state.mode==="first")state.pitch=firstPersonPitch();$("camera-mode").value=state.mode;}
});
document.addEventListener("keyup",event=>keys.delete(event.code));
window.addEventListener("blur",()=>{keys.clear();state.touchWalk=[0,0];drag=null;});
$("scene").addEventListener("pointerdown",event=>{
  if(!state.entered||state.menu||document.pointerLockElement===$("scene"))return;
  drag={x:event.clientX,y:event.clientY,startX:event.clientX,startY:event.clientY,
    moved:0,touch:event.pointerType==="touch",walk:event.pointerType==="touch"&&event.clientX<innerWidth*.45};
  $("scene").setPointerCapture(event.pointerId);
});
$("scene").addEventListener("pointermove",event=>{
  if(document.pointerLockElement===$("scene")){
    Object.assign(state,lookDelta(state.yaw,state.pitch,event.movementX*.003*state.mouseSpeed,event.movementY*.003*state.mouseSpeed));return;
  }
  if(!drag)return;
  drag.moved+=Math.hypot(event.clientX-drag.x,event.clientY-drag.y);
  if(drag.walk){
    state.touchWalk=[THREE.MathUtils.clamp((event.clientX-drag.startX)/60,-1,1),
      THREE.MathUtils.clamp((drag.startY-event.clientY)/60,-1,1)];
  }else Object.assign(state,lookDelta(state.yaw,state.pitch,(event.clientX-drag.x)*.003*state.mouseSpeed,
    (event.clientY-drag.y)*.003*state.mouseSpeed));
  drag.x=event.clientX;drag.y=event.clientY;
});
$("scene").addEventListener("pointerup",async()=>{
  const click=drag&&!drag.touch&&drag.moved<4;drag=null;state.touchWalk=[0,0];
  if(click){
    if(!$("scene").requestPointerLock){notify("Mouse look is unavailable; use arrows or hold and drag.");return;}
    try{await $("scene").requestPointerLock();notify("Move the mouse to look. Esc releases; Tab opens the menu.");}
    catch(error){notify("Mouse look was not granted; use arrows or hold and drag.");console.warn("Pointer lock unavailable:",error.message);}
  }
});
$("scene").addEventListener("pointercancel",()=>{drag=null;state.touchWalk=[0,0];});
document.addEventListener("pointerlockchange",()=>{drag=null;keys.clear();});
$("go-to").onchange=async event=>{
  const place=places[Number(event.target.value)];if(event.target.value===""||!place)return;
  const floor=place.position[2]>=2?"F5":"F4";
  const definition=metadata.pack_manifest.find(p=>p.floor===floor&&p.room===place.label.split(" / ")[1])||
    metadata.pack_manifest.find(p=>p.id==="terrace");
  try{
    if(definition&&!definition.clay&&!roomModels.get(definition.id).loaded){
      notify("Preparing this room's lighting...");
      await loadPack(definition);bakeReflection(definition);
    }
  }catch(error){notify("Room lighting could not load: "+error.message,60000);console.error(error);return;}
  state.position=[...place.position];state.sitting=null;state.seatApproach=null;state.avatarTransition=null;state.seatStandPending=false;
  recordedMotion.wasSeated=false;recordedMotion.wasMoving=false;recordedMotion.transition=null;recordedMotion.play("idle",.15);
  state.jump={height:0,velocity:0,active:false};state.pitch=state.mode==="first"?firstPersonPitch():place.pitch??.12;
  for(const leg of legs){leg.anchor=null;leg.lastTarget=null;leg.plantedRotation=null;}
  state.avatarGround=null;
  state.cameraGround=null;
  state.yaw=place.yaw??state.yaw;state.avatarYaw=state.yaw;setMenu(false);notify(place.label);
  if(place.label==="F4 / Kitchen"){
    state.position=[12.9,2.25,0];state.yaw=Math.PI/6;state.avatarYaw=state.yaw;state.pitch=0;
  }
};
document.querySelectorAll("[data-preset]").forEach(button=>button.onclick=()=>{state.preset=button.dataset.preset;blendLights();});
$("fire").onchange=event=>{state.fire=event.target.checked;blendLights();};
$("camera-mode").onchange=event=>{state.mode=event.target.value;if(state.mode==="first")state.pitch=firstPersonPitch();};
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
    mode:state.mode,yaw:state.yaw,avatarYaw:state.avatarYaw,pitch:state.pitch,preset:state.preset,fire:state.fire,sitting:state.sitting?.name||null,
    seatApproach:state.seatApproach?.stage||null,seat:state.sitting?{id:state.sitting.id,rect:state.sitting.rect,front:state.sitting.front,standPoint:state.sitting.standPoint,height:state.sitting.height}:null,fps:state.fps,
    averageFps:state.seconds?state.frameCount/state.seconds:0,loadMs:state.loadMs,entryBytes:state.entryBytes,
    jump:{...state.jump},motion:recordedMotion?.status,visitorScale:state.visitorScale,
    resourceBytes:performance.getEntriesByType("resource").reduce((s,r)=>s+r.encodedBodySize,0),
    drawCalls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
    dynamicLights:sceneLightCount(),lightingPacks:packs.map(p=>({id:p.name,width:p.target.width,height:p.target.height,preview:p.preview,hdr:p.target.texture.type===THREE.HalfFloatType})),
    mirrors:mirrorChecks.map(check=>({...check})),
    controls:controls.map(c=>({id:c.id||c.kind,kind:c.kind,on:c.on,position:c.position})),
    avatarFeet:legs.map(l=>({stance:l.stance,contactError:l.contactError,reachError:l.reachError,position:l.ankle.getWorldPosition(new THREE.Vector3()).toArray()})),
    doors:doorItems.map(d=>{const aim=interactionAim(d);return {
      id:d.id,pair:d.pair,progress:d.progress,locked:d.locked,aim:[aim.x,-aim.z,aim.y]};})};},
  move(delta){state.position=move(state.position,delta,metadata.colliders,doorsBlock,WALK_RADIUS);return [...state.position];},
  measureBody(){
    state.avatar.updateMatrixWorld(true);
    return new THREE.Box3().setFromObject(state.avatar,true).getSize(new THREE.Vector3()).toArray();
  },
  measureFootwear(){
    const bounds=new THREE.Box3();state.avatar.updateMatrixWorld(true);
    const point=new THREE.Vector3();
    for(const {mesh,vertices} of footwearMeshes)for(const index of vertices){
      point.fromBufferAttribute(mesh.geometry.attributes.position,index);
      mesh.applyBoneTransform(index,point).applyMatrix4(mesh.matrixWorld);
      bounds.expandByPoint(point);
    }
    if(bounds.isEmpty())throw Error("The visitor's footwear was not found");
    return {minimum:bounds.min.toArray(),maximum:bounds.max.toArray(),floor:state.position[2]};
  },
};
requestAnimationFrame(frame);
load();
