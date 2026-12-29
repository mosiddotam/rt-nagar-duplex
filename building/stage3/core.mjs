// The shared part of the building: lobby, lift and stairs on every floor, and the ground floor from x = 0 eastward.
// Plan coordinates as everywhere in the app: x east, y north, z up, floor 4 at 0, the ground floor at -12.
// createCore() costs nothing until load() is called, and next to nothing while the visitor is at home with the door shut.
import * as THREE from "three";
import {Reflector} from "three/addons/objects/Reflector.js";
import {move} from "../physics.mjs";
import {createSounds} from "../sounds.mjs";
import {createCubeCleaner} from "../finished/clean-cube.mjs";

export const LEVELS=["4","3","2","1","G"].map((key,i)=>({key,id:key,name:key==="G"?"Ground floor":"Floor "+key,z:-3*i}));
const BOTTOM=-12,STOREY=3,RISER=1/6,CEILING=2.7;
const LOBBY=[12.65,3.55,13.93,5.03],OPENING=[13.93,3.55,14.05,4.45],STAIR=[14.05,3.55,16.55,6.6],CAR=[12.74,5.25,13.84,6.5],DOOR=[12.84,13.74],FRONT=[12.53,3.85,12.65,4.85];
const BOX=[12.65,3.55,16.55,6.6];
const HEAD=1.66,RADIUS=.29,UP=new THREE.Vector3(0,1,0);
// The ground floor: parking, bicycles, watchman's room (rectangles x0, y0, x1, y1)
const PARKING=[0,-.02,12.65,10.67],BIKES=[12.53,.2,16.55,3.43],WATCH=[12.53,6.72,16.55,10.45],WAY=[0,3.735,12.65,4.965],GRATE=[0,-.02,.15,10.67];
const SWINGS={exit:{name:"the glass door",pivot:[12.572,3.868],width:.96,turn:92,both:true,node:"ground_exit_leaf",open:"glass door open",shut:"glass door shut"},
  watch:{name:"the watchman's door",pivot:[12.632,7.745],width:.91,turn:-88,node:"ground_watch_door",open:"door open",shut:"door shut"}};
const COLUMNS=[.2,6.1,12.05].flatMap(x=>[.05,3.17,7.18,10.3].map(y=>[x,y,x+.3,y+.3]));
export const CORE_PLACES=[
  {label:"Lobby",core:true,position:[13.42,4.05,0],yaw:-.12,pitch:.10},
  {label:"Ground floor lobby",core:true,position:[13.45,4.32,BOTTOM],yaw:-Math.PI/2,pitch:.06},
  {label:"Parking",core:true,position:[1.6,4.35,BOTTOM],yaw:Math.PI/2,pitch:.05}];

const v=(x,y,z)=>new THREE.Vector3(x,z,-y);
const list=value=>Array.isArray(value)?value:[value];
const clamp=THREE.MathUtils.clamp,smooth=t=>t*t*(3-2*t);
const within=(x,y,r,e=0)=>x>=r[0]-e&&x<=r[2]+e&&y>=r[1]-e&&y<=r[3]+e;
const touches=(x,y,r,radius)=>(x-clamp(x,r[0],r[2]))**2+(y-clamp(y,r[1],r[3]))**2<radius**2-1e-8;
const levelAt=z=>LEVELS[clamp(Math.round(-z/STOREY),0,4)];

// ---- One storey of the stairs, from its upper landing down: the same rectangles as core.stairs in layout-k.json ------
const STEPS=(()=>{
  const steps=[[[14.05,3.55,15.05,4.45],0]];
  for(let i=1;i<6;i++)steps.push([[14.05,4.2+i*.25,15.05,4.45+i*.25],-i*RISER]);
  steps.push([[14.05,5.7,15.05,6.6],-1],[[15.05,5.7,15.3,6.6],-7*RISER],[[15.3,5.7,15.55,6.6],-8*RISER],[[15.55,5.7,16.55,6.6],-1.5]);
  for(let i=1;i<6;i++)steps.push([[15.55,5.7-i*.25,16.55,5.95-i*.25],-1.5-i*RISER]);
  steps.push([[15.55,3.55,16.55,4.45],-2.5],[[15.3,3.55,15.55,4.45],-16*RISER],[[15.05,3.55,15.3,4.45],-17*RISER]);
  return steps;
})();
function stairAt(x,y,near){
  let best=null;
  for(const [rect,z] of STEPS)if(within(x,y,rect,1e-6))for(let top=0;top>=BOTTOM;top-=STOREY){
    if(top===BOTTOM&&z<0)continue;
    if(best==null||Math.abs(top+z-near)<Math.abs(best-near))best=top+z;
  }
  return best;
}

// ---- What he can't walk through. Heights as in physics.mjs: z0 and z1 are absolute ------------------------------------
// The wall on both sides of the front door.
const BESIDE=[[12.53,3.43,12.65,3.85],[12.53,4.85,12.65,6.6]];
function walls(){
  const all=(rect,z0=BOTTOM-.5,z1=2.7)=>({name:"Core wall",rect,z0,z1}),out=[
    all([12.65,3.43,16.55,3.55]),all([14.05,6.6,16.55,6.72]),all([16.55,3.43,16.75,6.72]),all([13.93,4.45,14.05,6.72]),
    ...BESIDE.map(rect=>all(rect,BOTTOM-.5,BOTTOM+CEILING)),      // further up these belong to the homes
    all([12.65,5.03,DOOR[0],5.25]),all([DOOR[1],5.03,13.93,5.25]),all([12.65,5.25,12.74,6.6]),all([13.84,5.25,13.93,6.6]),all([12.65,6.5,13.93,6.72]),
    {name:"Core guard",rect:[15,3.55,15.05,4.45],z0:-.1,z1:1.2},{name:"Core stair foot",rect:[14.05,4.45,15.05,4.57],z0:BOTTOM-.5,z1:BOTTOM+1.6}];
  for(let top=0;top>BOTTOM;top-=STOREY)for(const [rect,z0,z1] of [[[15,4.4,15.05,5.75],-1,1.2],[[15,5.7,15.6,5.75],-1.5,.2],[[15.55,4.4,15.6,5.75],-2.5,-.3],[[15,4.4,15.6,4.45],-3,-1.3]])
    out.push({name:"Core balustrade",rect,z0:top+z0,z1:top+z1});
  return out;
}
function groundWalls(cars){
  const low=(name,rect,high=2.7,from=-.5)=>({name,rect,z0:BOTTOM+from,z1:BOTTOM+high}),out=[];
  for(const [a,b] of [[-.1,.6],[2.4,3.85],[4.85,7.745],[8.655,10.75]])out.push(low("Parking wall",[12.53,a,12.65,b]));
  out.push(low("Planted strip",[0,-1,12.53,-.02]),low("Planted strip",[0,10.67,12.53,11.6]));
  for(const rect of COLUMNS)out.push(low("Column",rect));
  for(const rect of cars)out.push(low("Parked car",rect,1.5));
  out.push(low("Meter panel",[12.35,5.25,12.53,6.17],1.9),low("Hose cabinet",[12.3,6.36,12.53,7],1.55),low("Extinguisher",[12.36,2.77,12.53,2.95],1),low("Downpipe",[12.36,10.13,12.53,10.27]),
    low("Bicycle room wall",[12.53,0,16.75,.2]),low("Bicycle room wall",[16.55,0,16.75,3.43]),low("Bicycle room wall",[12.53,3.43,16.75,3.55]),low("Two-wheelers",[14.24,1.42,16.5,3.43],1.3),low("Bicycles",[14.05,.2,16.02,1.18],1.2),
    low("Watchman's wall",[12.65,6.6,16.75,6.72]),low("Watchman's wall",[12.53,10.45,16.75,10.65]),low("Watchman's wall",[16.55,6.6,16.75,10.65]),low("Desk",[12.65,8.98,13.34,10.45],1.2),low("Chair",[13.30,9.34,13.94,9.98],.95),low("Basin",[16.18,7.1,16.55,7.6],1));
  return out;
}
// A rectangle without the part that lies inside another one.
function without(r,h){
  const [x0,y0,x1,y1]=[Math.max(r[0],h[0]),Math.max(r[1],h[1]),Math.min(r[2],h[2]),Math.min(r[3],h[3])];
  if(x1-x0<1e-4||y1-y0<1e-4)return [r];
  return [[r[0],r[1],x0,r[3]],[x1,r[1],r[2],r[3]],[x0,r[1],x1,y0],[x0,y1,x1,r[3]]].filter(q=>q[2]-q[0]>1e-4&&q[3]-q[1]>1e-4);
}

// ---- Numerals of the displays and buttons: one line of even width, like the brass numbers on the walls ----------------
function strokes(key){
  const arc=(x,y,rx,ry,a,b)=>Array.from({length:25},(_,i)=>{const t=(a+(b-a)*i/24)*Math.PI/180;return [x+rx*Math.cos(t),y+ry*Math.sin(t)];});
  return {"4":[.62,[[[.45,0],[.45,1]],[[.45,.98],[0,.285],[.62,.285]]]],"3":[.58,[arc(.275,.745,.255,.255,150,-88),arc(.275,.255,.275,.255,92,-150)]],
    "2":[.58,[[...arc(.285,.715,.285,.285,165,-38),[.02,.04],[.58,.04]]]],"1":[.34,[[[.03,.77],[.27,.98],[.27,0]]]],
    "G":[.74,[[...arc(.37,.5,.37,.5,48,318),[.7,.5],[.4,.5]]]]}[key];
}
function drawKey(ctx,key,x,y,size,width){
  const [wide,lines]=strokes(key);
  ctx.lineWidth=width;ctx.lineJoin="round";ctx.lineCap="round";ctx.beginPath();
  for(const line of lines)line.forEach(([px,py],i)=>ctx[i?"lineTo":"moveTo"](x+(px-wide/2)*size,y+(.5-py)*size));
  ctx.stroke();
}
function drawArrow(ctx,x,y,size,way){
  if(!way)return;
  ctx.beginPath();ctx.moveTo(x-size/2,y+way*size/4);ctx.lineTo(x,y-way*size/4);ctx.lineTo(x+size/2,y+way*size/4);ctx.stroke();
}
function picture(width,height){
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
  return {ctx:canvas.getContext("2d"),texture,material:new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false})};
}

// ---- The sun in the parking: drawn live with the shadow pictures of the street front, so that the gate's shadow runs on over the floor
// and moves with the gate. The baked light of the ground floor holds everything except the direct sun. ----------------------------------
const SUN_HEAD=/* glsl */`uniform sampler2DShadow coreNear,coreFar,coreBody;uniform mat4 coreNearM,coreFarM,coreBodyM;uniform vec3 coreSunDir,coreSun;uniform vec2 coreSunOn;varying vec3 vCorePos,vCoreFace;
float coreTap(sampler2DShadow map,vec3 q,float r,float turn){float s=0.;for(int i=0;i<4;i++){float a=turn+float(i*2+1)*2.39996,l=sqrt((float(i*2+1)+.5)/8.)*r;s+=textureGrad(map,vec3(q.xy+l*vec2(cos(a),sin(a)),q.z),vec2(0.),vec2(0.));}if(s<.01||s>3.99)return s*.25;for(int i=0;i<4;i++){float a=turn+float(i*2)*2.39996,l=sqrt((float(i*2)+.5)/8.)*r;s+=textureGrad(map,vec3(q.xy+l*vec2(cos(a),sin(a)),q.z),vec2(0.),vec2(0.));}return s*.125;}
float coreSunlight(vec3 p,vec3 g){
  float turn=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,s=1.,off=g.y>.95&&p.y<-11.9?.012:.045;
  vec3 q=(coreNearM*vec4(p+g*off,1.)).xyz;
  if(all(greaterThan(q,vec3(.003)))&&all(lessThan(q,vec3(.997))))s=coreTap(coreNear,vec3(q.xy,q.z-.00016),.00055,turn);
  else{q=(coreFarM*vec4(p+g*max(off,.05),1.)).xyz;if(all(greaterThan(q,vec3(.002)))&&all(lessThan(q,vec3(.998))))s=coreTap(coreFar,vec3(q.xy,q.z-.0004),.00050,turn);}
  if(coreSunOn.y>.5&&s>0.){q=(coreBodyM*vec4(p+g*.01,1.)).xyz;if(all(greaterThan(q,vec3(.01)))&&all(lessThan(q,vec3(.99))))s*=coreTap(coreBody,vec3(q.xy,q.z-.003),.0060,turn);}
  return s;
}
`;
// Reflections on the car paint: the picture is taken in the middle of the parking; this finds what lies in that direction from the car itself,
// so that ceiling lines, columns and the bright gate side sit where they belong.
const ROOM_HEAD=/* glsl */`vec3 coreInRoom(vec3 r){vec3 a=vec3(0.,-12.,-10.65),b=vec3(12.53,-9.3,0.),q=clamp(vCorePos,a+.01,b-.01),s=max((b-q)/r,(a-q)/r);return normalize(q+r*min(min(s.x,s.y),s.z)-vec3(6.6,-10.65,-5.6));}
`,ROOM_FROM="reflectVec = inverseTransformDirection( reflectVec, viewMatrix );";
// The sun only reaches a strip behind the gate and one along the south side.
const SUN_BODY=/* glsl */`if(coreSunOn.x>.5&&(vCorePos.x<3.1||vCorePos.z>-2.1)){vec3 coreG=normalize(vCoreFace);if(dot(coreG,coreSunDir)>0.){float coreS=coreSunlight(vCorePos,coreG);if(coreS>0.){
  IncidentLight coreLight;coreLight.direction=normalize((viewMatrix*vec4(coreSunDir,0.)).xyz);coreLight.color=coreSun*PI*coreS;coreLight.visible=true;
  RE_Direct(coreLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);}}}
`;

import {pageLifecycle} from "../finished/page-lifecycle.mjs";

export function createCore({scene,camera,renderer,state,metadata,doorItems,solidMeshes,roomModels,indianPack,indianMaterials,notify,audio,culling,solidDistance,doorsBlock,typicalHomes=false,sun=()=>null,casters=()=>{},homeReady=()=>true,gateSolids=()=>[],floors=null,liftWaits="4",version="",url="./indian-pack/core/",files=["core.glb","ground.glb"],detailFiles=["ground-detail.glb"],laterFiles=["lobby-detail.glb?v=80eeb51985b92a5d"],onApproach=null,cleanCube=null,prepareArrival=null}){
  const group=new THREE.Group();group.name="Shared core";group.visible=false;group.userData.alwaysDraw=true;
  const car=new THREE.Group();car.name="Lift car";group.add(car);
  const atFirst=LEVELS.find(l=>l.id===String(liftWaits)).z,lift={z:atFirst,v:0,a:0,doors:0,open:false,calls:new Set(),target:null,way:0,rest:0,from:atFirst};
  const parkingGlow=new Set(),paints=[],placed=[],glows=[],environments=new Map(),AIR={};
  let loading=null,ready=false,front=null,wantsOut=false,wantsIn=null,asking=false,weights=null,stale=[],mirror=null,dummy=null,rooms=null,passing=null,PANEL=null,CARS=[];
  // Until the street is there, an empty shadow picture stands in: with none at all the graphics card refuses to draw the parking.
  const noShade=new THREE.WebGLRenderTarget(1,1);noShade.depthTexture=new THREE.DepthTexture(1,1,THREE.UnsignedIntType);noShade.depthTexture.compareFunction=THREE.LessEqualCompare;noShade.depthTexture.magFilter=noShade.depthTexture.minFilter=THREE.LinearFilter;renderer.initRenderTarget(noShade);
  const sunlight={coreNear:{value:noShade.depthTexture},coreFar:{value:noShade.depthTexture},coreBody:{value:noShade.depthTexture},coreNearM:{value:new THREE.Matrix4()},coreFarM:{value:new THREE.Matrix4()},coreBodyM:{value:new THREE.Matrix4()},coreSunDir:{value:new THREE.Vector3(0,1,0)},coreSun:{value:new THREE.Color(0,0,0)},coreSunOn:{value:new THREE.Vector2(0,0)}};
  let sunFrames=0,sunHeld=null;const shadeMakers=new Map();
  const homes=new Map(),leaves=new Map(),swings={};      // the front door item of each home, by height; the lobby side of each front door; doors of the ground floor
  for(const [key,d] of Object.entries(SWINGS))swings[key]={...d,key,progress:0,target:0,object:null};

  // ---- Where he is ---------------------------------------------------------------------------------------------------
  const inCar=(p=state.position)=>within(p[0],p[1],[12.6,5.12,13.98,6.6])&&Math.abs(p[2]-lift.z)<.8;
  const inLobby=(p=state.position)=>within(p[0],p[1],[12.59,3.5,13.99,5.12]);
  const inStair=(p=state.position)=>p[0]>13.99&&within(p[0],p[1],STAIR,.05);
  // On floor 4 the core begins in the middle of the front door.
  const down=p=>p[2]<BOTTOM+1.5;
  const inPark=(p=state.position)=>down(p)&&p[0]>=0&&!within(p[0],p[1],[12.59,3.5,16.6,6.65])&&(within(p[0],p[1],PARKING)||within(p[0],p[1],BIKES)||within(p[0],p[1],WATCH));
  const inside=(p=state.position)=>ready&&p[2]<1.5&&(within(p[0],p[1],[12.59,3.5,16.6,6.65])||inPark(p));
  const inStreet=(p=state.position)=>ready&&down(p)&&p[0]<0;
  function height(x,y,previous){
    if(!ready||previous>=2)return null;
    if(previous<BOTTOM+1.5&&x>=0&&!within(x,y,[12.65,3.5,16.6,6.65]))return within(x,y,[0,-1,16.75,11.6])?BOTTOM:null;
    if(!within(x,y,[12.45,3.5,16.6,6.65]))return null;
    if(x<12.65)return previous<-1.5?levelAt(previous).z:null;
    if(y>5.12&&x<13.99)return Math.abs(previous-lift.z)<1?lift.z:levelAt(previous).z;
    if(x<14.05)return levelAt(previous).z;
    return stairAt(clamp(x,STAIR[0],STAIR[2]),clamp(y,STAIR[1],STAIR[3]),previous);
  }
  // The landing level with the lobby counts as stairs only near its steps.
  const onStairs=(p=state.position)=>ready&&p[2]<1.5&&p[0]>14.05&&within(p[0],p[1],STAIR,.05)&&!(p[1]<4.05&&p[0]<14.7&&Math.abs(p[2]-levelAt(p[2]).z)<.01);
  function place(p=state.position){
    if(!inside(p))return null;
    if(inPark(p))return p[0]<12.6?"Parking":p[1]<5?"Bicycles":"Watchman's room";
    return inCar(p)?"Lift":p[0]>13.99&&!(p[1]<4.45&&p[0]<15.05&&Math.abs(p[2]-levelAt(p[2]).z)<.01)?"Stairs":"Lobby";
  }
  const label=()=>inside()?(inCar()&&lift.target!=null?"LIFT":levelAt(state.position[2]).name.toUpperCase()+" / "+place()):null;

  // The lift doors are the only thing that moves in his way.
  const gap=()=>.225*smooth(lift.doors)*2;
  const doorAt=z=>Math.abs(z-lift.z)<.05&&lift.target==null?gap():0;
  // A leaf seen from above is a short line that turns about its hinge.
  function leafHits(d,p,radius,progress=d.progress){
    const a=Math.PI/2+d.turn*progress*Math.PI/180,x=p[0]-d.pivot[0],y=p[1]-d.pivot[1],t=clamp(x*Math.cos(a)+y*Math.sin(a),0,d.width);
    return Math.hypot(x-t*Math.cos(a),y-t*Math.sin(a))<radius+.022;
  }
  function moveSwings(dt){
    for(const d of Object.values(swings)){
      if(d.progress===d.target){
        // The glass door has a closer: it shuts by itself once nobody stands in its way.
        if(d.both&&d.progress===1){
          const near=down(state.position)&&Math.hypot(state.position[0]-d.pivot[0],state.position[1]-d.pivot[1])<d.width+RADIUS+.05;
          d.rest=near?0:(d.rest||0)+dt;if(d.rest>2.5)d.target=0;
        }
        continue;
      }
      d.rest=0;
      const next=clamp(d.progress+Math.sign(d.target-d.progress)*dt/.95,0,1);
      if(down(state.position)&&leafHits(d,state.position,RADIUS,smooth(next))){      // it waits for him
        d.waits=(d.waits||0)+dt;if(d.waits>.6&&d.waits-dt<=.6)notify("Step back a little, the door needs room.",2500);continue;
      }
      d.waits=0;
      d.progress=next;if(next===0)sounds.play(d.shut,{at:[...d.pivot,BOTTOM+1]});
    }
  }
  function swing(d){
    // The glass door swings both ways: it opens away from him.
    if(d.both&&d.progress<.001&&d.target<.5)d.turn=Math.abs(d.turn)*(state.position[0]<d.pivot[0]?-1:1);
    d.target=d.target>.5?0:1;if(d.target)sounds.play(d.open,{at:[...d.pivot,BOTTOM+1]});}
  function blocks(p,radius=RADIUS){
    if(ready&&down(p)&&p[0]>-.5)for(const d of Object.values(swings))if(leafHits({...d,progress:smooth(d.progress)},p,radius))return true;
    // The homes on floors 1 to 3: without a home behind it, the front of the lobby is one closed wall.
    if(ready&&p[2]<1.5&&!down(p)&&p[0]<13&&p[0]>12.2&&!doorOf(levelAt(p[2]).z)&&[FRONT,...BESIDE].some(rect=>touches(p[0],p[1],rect,radius)))return true;
    if(!inside(p)||inPark(p)||p[1]+radius<=5.072||p[1]-radius>=5.226||p[0]>14)return false;
    const half=doorAt(p[2]),middle=(DOOR[0]+DOOR[1])/2;
    return touches(p[0],p[1],[DOOR[0],5.072,middle-half,5.226],radius)||touches(p[0],p[1],[middle+half,5.072,DOOR[1],5.226],radius);
  }
  // His step. The stairs and doors are narrow: where he would only catch the edge of an opening, he steps aside into it.
  function walk(from,delta){
    if(!inside(from))return null;
    const go=(p,d)=>move(p,d,metadata.colliders,doorsBlock,RADIUS),far=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
    const to=go(from,delta),wish=Math.hypot(...delta);
    if(wish<1e-6||far(to,from)>.5*wish)return to;
    const d=delta.map(q=>q/wish);
    for(let a=.03;a<.27;a+=.03)for(const way of [1,-1]){
      const side=[d[1]*way,-d[0]*way],there=go(from,side.map(q=>q*a));
      if(far(there,from)<a*.6||far(go(there,d.map(q=>q*.06)),there)<.055)continue;
      return go(from,side.map(q=>q*Math.min(a,wish*.8)));
    }
    return to;
  }
  const inDoorway=()=>{const p=state.position;return p[0]>12.6&&p[0]<13.98&&p[1]>4.76&&p[1]<5.53&&Math.abs(p[2]-lift.z)<.4;};

  // ---- Lift ----------------------------------------------------------------------------------------------------------
  // STAY: how long the doors stand open at a stop while others wait. A button pressed in the car ends that.
  const TOP=1.65,PULL=.95,STAY=3;
  const stopping=()=>lift.v**2/(2*PULL)+lift.v*.35;
  // prepareArrival(id): what the app wants to have ready before he steps out there, as a promise, or nothing. It is asked as soon as the floor is
  // chosen. On arrival the doors wait for it, 2 s at most; then they open in any case, and at once if it fails.
  const GRACE=2000,pending=new Set();
  function prepare({id}){
    if(!prepareArrival||pending.has(id))return;
    const job=(async()=>prepareArrival(id))();pending.add(id);
    job.catch(error=>console.warn("Floor "+id+" could not be prepared for his arrival",error)).finally(()=>pending.delete(id));
  }
  const waits=()=>!lift.open&&inCar()&&pending.has(levelAt(lift.z).id);
  function call(level){
    prepare(level);
    if(lift.target==null&&Math.abs(lift.z-level.z)<.01){if(!lift.open)sound.door(true);lift.open=true;lift.rest=0;lift.stay=STAY;return;}
    if(!lift.calls.has(level.z)){lift.calls.add(level.z);sound.click();redraw();}
    if(inCar()){lift.stay=0;approach(level);}
  }
  // Goes on in the direction it is going, stops where it is asked to on the way, then turns round.
  function next(){
    const calls=[...lift.calls];if(!calls.length)return null;
    const ahead=way=>calls.filter(z=>way*(z-lift.z)>(lift.v?stopping()+.02:.01)).sort((a,b)=>Math.abs(a-lift.z)-Math.abs(b-lift.z))[0];
    const way=lift.way||Math.sign(calls.sort((a,b)=>Math.abs(a-lift.z)-Math.abs(b-lift.z))[0]-lift.z);
    return ahead(way)??(lift.v?null:ahead(-way))??null;
  }
  function moveLift(dt){
    if(lift.target==null){
      if(lift.until){
        if(waits()&&performance.now()<lift.until)return;
        lift.until=0;if(!lift.open){lift.open=true;sound.door(true);redraw();}
      }
      if(lift.open&&(inDoorway()||state.menu))lift.rest=0;
      if(lift.open){
        lift.rest+=dt;
        if(lift.rest>(lift.calls.size?Math.max(.7,lift.stay||0):inCar()?9:5)+1.1){lift.open=false;sound.door(false);}
      }else if(lift.doors>0&&inDoorway()){lift.open=true;lift.rest=0;sound.door(true);}
      lift.doors=clamp(lift.doors+(lift.open?1:-1)*dt/(lift.open?1.1:1.5),0,1);
      if(lift.doors||lift.open)return;
      const target=next();
      if(target==null){lift.way=0;return;}
      lift.target=target;lift.from=lift.z;lift.a=0;lift.way=Math.sign(target-lift.z);redraw();sound.hum(true);sounds.play("lift start",{at:liftAt()});return;
    }
    // On the way it only ever changes to a nearer stop; the others wait their turn.
    const target=next();
    if(target!=null&&Math.sign(target-lift.z)===lift.way&&Math.abs(target-lift.z)<Math.abs(lift.target-lift.z)-.01)lift.target=target;
    // Gentle: the pull grows slowly, and the last hand's breadth is taken ever more slowly.
    const left=Math.abs(lift.target-lift.z),fastest=Math.min(TOP,Math.sqrt(2*PULL*Math.max(left,0)),1.75*left+.035);
    lift.a=Math.min(PULL,lift.a+1.9*dt);lift.v=Math.min(fastest,lift.v+lift.a*dt);
    const step=Math.min(left,lift.v*dt),before=levelAt(lift.z).key;
    lift.z+=lift.way*step;
    if(left-step<.0015){
      lift.z=lift.target;lift.calls.delete(lift.target);lift.target=null;lift.v=0;lift.open=false;lift.until=waits()?performance.now()+GRACE:0;lift.open=!lift.until;lift.rest=0;lift.stay=STAY;
      const more=next();lift.way=more==null?0:Math.sign(more-lift.z);
      sound.hum(false);sounds.play("lift stop",{at:liftAt()});sound.bell();if(lift.open)sound.door(true);redraw();
    }else if(levelAt(lift.z).key!==before)redraw();
  }

  // ---- Sound: made here, only while Sound is on ------------------------------------------------------------------------
  const sounds=createSounds({context:audio,enabled:()=>Boolean(state.sound),listener:()=>({at:[state.position[0],state.position[1],state.position[2]+HEAD],yaw:state.yaw}),
    space:()=>!ready?null:inCar()?"lift":inPark()?"parking":inStair()?"stairs":inside()?"lobby":inStreet()?"street":null});
  const liftAt=()=>[13.29,5.3,lift.z+1.2],motor=sounds.loop("lift"),fan=sounds.loop("fan");
  const sound={bell:()=>sounds.play("bell",{at:liftAt()}),door:opening=>sounds.play(opening?"lift doors open":"lift doors close",{at:liftAt()}),click:()=>sounds.play("button"),
    hum(on){if(!on)motor.stop();},
    follow(){if(lift.target!=null&&(group.visible||inside()))motor.level((inCar()?1:.45)*(.30+.70*lift.v/TOP),inCar()?null:liftAt());else if(motor.running)motor.stop();
      // A quiet fan: in the lift car, and under the ceiling of the watchman's room.
      const air=inCar()?.45:inPark()&&within(state.position[0],state.position[1],WATCH)&&state.position[0]>12.65?1:0;
      if(air)fan.level(air);else if(fan.running)fan.stop();}};

  // ---- Displays, button lights, and the buttons on the screen ----------------------------------------------------------
  const display=picture(256,104),pad=document.createElement("nav");
  const ring={on:new THREE.MeshBasicMaterial({color:"#ffd894",toneMapped:false}),off:new THREE.MeshBasicMaterial({color:"#8b6d42"})},callRings=new Map();
  const MORE={open:{sign:"\u25c2\u2009\u25b8",name:"Open the doors"},close:{sign:"\u25b8\u2009\u25c2",name:"Close the doors"},bell:{sign:"\u{1f514}\ufe0e",name:"Ring the bell"}};
  let rings=null,ringing=0;
  pad.id="lift-pad";pad.hidden=true;pad.setAttribute("aria-label","Lift buttons");
  for(const level of LEVELS){
    const button=document.createElement("button");button.textContent=level.key;button.dataset.level=level.key;button.setAttribute("aria-label",level.name);
    button.onclick=()=>{press(level.key);button.blur();};pad.append(button);
  }
  for(const [key,{sign,name}] of Object.entries(MORE)){
    const button=document.createElement("button");button.textContent=sign;button.dataset.more=key;button.setAttribute("aria-label",name);button.title=name;
    button.onclick=()=>{press(key);button.blur();};pad.append(button);
  }
  const style=document.createElement("style");
  style.textContent=`#lift-pad{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);display:flex;gap:8px;padding:8px 12px;border-radius:32px;max-width:calc(100vw - 20px);box-sizing:border-box;background:#152228b8;border:1px solid #ffffff20}
#lift-pad button{width:46px;height:46px;padding:0;border-radius:50%;background:#1d2d34;color:#f0dfbd;border:1.5px solid #b98a34;font:16px system-ui;touch-action:manipulation}
#lift-pad button[data-more]{font-size:13px;border-color:#8a7650;color:#d9c7a2}#lift-pad button:hover:not(:disabled){background:#2a3f48}#lift-pad button[aria-pressed=true]{background:#e6bd7e;color:#15252c}
@media(max-width:650px){#lift-pad{bottom:245px;gap:5px;padding:7px 8px}#lift-pad button{width:38px;height:38px;font-size:14px}}`;
  document.head.append(style);document.body.append(pad);
  function redraw(){
    const key=levelAt(lift.z).key,way=lift.target!=null?lift.way:0;
    const show=(ctx,x,y,size)=>{ctx.strokeStyle="#ffe2ad";drawKey(ctx,key,x+(way?size*.42:0),y,size,size*.085);ctx.lineWidth=size*.085;drawArrow(ctx,x-size*.62,y,size*.62,way);};
    display.ctx.fillStyle="#070809";display.ctx.fillRect(0,0,256,104);show(display.ctx,128,52,62);display.texture.needsUpdate=true;
    if(rings){
      const lit=new THREE.Color("#ffd894"),dark=new THREE.Color("#4a3c28");
      rings.userData.keys.forEach((key,i)=>rings.setColorAt(i,(key==="open"?lift.open&&lift.doors<1:key==="close"?!lift.open&&lift.doors>0:key==="bell"?ringing>0:lift.calls.has(LEVELS.find(l=>l.key===key).z))?lit:dark));
      rings.instanceColor.needsUpdate=true;
    }
    for(const [z,mesh] of callRings)mesh.material=lift.calls.has(z)?ring.on:ring.off;
    for(const button of pad.children)if(button.dataset.level)button.setAttribute("aria-pressed",String(lift.calls.has(LEVELS.find(l=>l.key===button.dataset.level).z)));
  }
  function press(key){
    const level=LEVELS.find(l=>l.key===key);
    if(!ready||!inCar()||state.menu)return false;
    if(key==="bell"){sounds.play("button");sounds.play("alarm");ringing=1.2;redraw();return true;}
    if(key==="open"||key==="close"){
      if(lift.target!=null)return false;
      sounds.play("button");
      if(key==="open")call(levelAt(lift.z));else if(lift.open&&!inDoorway()){lift.open=false;sound.door(false);}
      redraw();return true;
    }
    if(!level)return false;
    call(level);return true;
  }
  // From outside, for the app: a floor by its id.
  function requestStop(id){const level=LEVELS.find(l=>l.id===String(id));if(!ready||!level)return false;call(level);return true;}
  // Says early that he is on his way to a floor, so that the home there can load in time.
  const said=new Map();
  function approach(level){
    if(!onApproach||["4","G"].includes(level.id)||performance.now()-(said.get(level.id)??-1e9)<8000)return;
    said.set(level.id,performance.now());onApproach(level.id);
  }
  // ---- The homes on floors 1 to 3 --------------------------------------------------------------------------------------
  // "floors" gives the app's floor loading (createTypicalFloorRuntime), or null while it is not there yet. It loads by where he
  // stands; from here it hears what it can't know. In the lift he has chosen a floor before the doors shut: time to load, but a
  // home that is mounted stays until they are shut, he may still see it. On the stairs he passes doors he doesn't want: nothing
  // starts and nothing goes there, only in a lobby.
  function followHomes(){
    const loading=floors?.();if(!loading)return;
    if(wantsIn!=null&&!asking){
      // He pressed E at the door of a home that is not there yet. It opens by itself when the home comes, see setHome.
      asking=true;const level=levelAt(wantsIn);
      loading.visit("F"+level.id).catch(error=>{
        console.error("The home on floor "+level.id+" could not load",error);
        if(wantsIn===level.z){wantsIn=null;notify("This home could not load. Press E to try again.",15000);}
      });
      return;
    }
    if(inside()&&inStair())return;
    const ride=core.ride,early=ride.inside&&ride.next!=null&&(ride.moving||loading.status.active==null);
    loading.update(state.position,early?{...ride,moving:true,to:ride.next}:ride);
  }
  const KEYS={Digit4:"4",Digit3:"3",Digit2:"2",Digit1:"1",Digit0:"G",KeyG:"G",Numpad4:"4",Numpad3:"3",Numpad2:"2",Numpad1:"1",Numpad0:"G"};

  // ---- What E does -----------------------------------------------------------------------------------------------------
  // Out here this decides alone, the front door included; at home it returns undefined and the app decides as always.
  // It goes by where he looks, not by the camera, which has to stand well to his side in these small rooms.
  function candidate(){
    if(!inside())return undefined;
    const p=state.position,base=levelAt(p[2]).z,level=levelAt(p[2]),found=[],item=doorOf(base);
    const look=new THREE.Vector3(Math.sin(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch),-Math.cos(state.yaw)*Math.cos(state.pitch)),eye=v(p[0],p[1],p[2]+HEAD*(state.size||1));
    // Right in front of a door its handle or button is far below his eyes. There it only matters that he faces the door.
    const NORTH=p[1]>4.43?look.dot(v(0,1,0)):-1,WEST=p[0]<13.25&&p[1]>3.75&&p[1]<4.95?look.dot(v(-1,0,0)):-1;
    const add=(at,entry,reach=1.55,bonus=0,close=-1)=>{
      const aim=v(...at),distance=Math.hypot(at[0]-p[0],at[1]-p[1]),facing=Math.max(close,look.dot(aim.clone().sub(eye).normalize()));
      if(distance<reach&&facing>.6)found.push({type:"core",item:{},aim,distance,score:distance+32*(1-facing)-bonus,...entry});
    };
    const addSwing=d=>{
      const along=t=>{const a=Math.PI/2+d.turn*smooth(d.progress)*Math.PI/180;return [d.pivot[0]+t*Math.cos(a),d.pivot[1]+t*Math.sin(a),BOTTOM+1.15];},entry={prompt:"E  "+(d.target>.5?"Close ":"Open ")+d.name,act:()=>swing(d)};
      const near=Math.abs(p[1]-d.pivot[1]-d.width/2)<.75&&Math.abs(p[0]-d.pivot[0])<1.2?look.dot(v(p[0]<d.pivot[0]?1:-1,0,0)):-1;
      for(const at of d.progress>.05?[along(d.width-.12),[d.pivot[0],d.pivot[1]+d.width/2,BOTTOM+1.15]]:[along(d.width*.7)])add(at,entry,1.95,0,d.progress>.05?-1:near);
    };
    if(inPark()){for(const d of Object.values(swings))addSwing(d);return found.sort((a,b)=>a.score-b.score)[0]||null;}
    if(inCar()){
      if(lift.target!=null)return {type:"core",score:0,prompt:(lift.way>0?"Going up":"Going down")+" to "+LEVELS.find(l=>l.z===lift.target).name.toLowerCase(),act(){},item:{}};
      // A button he looks straight at is pressed with E; the keys and the buttons on the screen always work.
      let best=null,most=.992;
      for(const [key,at] of Object.entries(PANEL.keys)){const c=look.dot(v(at[0],at[1],lift.z+at[2]).sub(eye).normalize());if(c>most){most=c;best=key;}}
      if(best)return {type:"core",score:0,prompt:"E  "+(MORE[best]?.name||LEVELS.find(l=>l.key===best).name),act:()=>press(best),item:{}};
      const keys="Press 4, 3, 2, 1 or G to choose a floor";
      return {type:"core",score:0,prompt:lift.doors<.5&&!lift.open?"E  Open the doors · "+keys:keys,act:()=>call(levelAt(lift.z)),item:{}};
    }
    if(inLobby()&&Math.abs(p[2]-base)<.05){
      const here=Math.abs(lift.z-base)<.05&&lift.target==null&&lift.doors>.3&&lift.open;
      const waiting=lift.calls.has(base);
      if(!here)for(const [at,bonus] of [[[13.862,5.02,base+1.06],.05],[[13.29,5.02,base+1.25],0]])
        add(at,waiting?{prompt:"The lift is on its way",act(){}}:{prompt:"E  Call the lift",act:()=>call(level)},1.7,bonus,NORTH);
      if(base===BOTTOM)addSwing(swings.exit);
      else if(!item){
        const text=base===0?"Your home is still being prepared":typicalHomes||floors||onApproach?"This home is still loading":"This home is still loading",asks=base<0&&floors;
        add([12.62,4.35,base+1.25],asks&&wantsIn!==base?{prompt:"E  Open the front door",act:()=>{wantsIn=base;asking=false;notify("This home is getting ready. One moment.",8000);}}:{prompt:asks?"The door opens in a moment":text,act:()=>asks||notify(text+".")},1.5,0,WEST);
      }
      // Open, the door stands inside the home: he can close it by looking at it or through the doorway.
      else for(const at of open(base)?[[12.6,4.35,base+1.2],[12.05,4.85,base+1.2]]:[[12.6,4.35,base+1.2]])add(at,{type:"door",item},1.9,0,WEST);
    }
    return found.sort((a,b)=>a.score-b.score)[0]||null;
  }

  // ---- The model -------------------------------------------------------------------------------------------------------
  const materialRoom=name=>/^core_stair/.test(name)?"core-stair":/^ground_bike/.test(name)?"core-rooms":/^ground_watch/.test(name)?"core-watch":null;
  async function load(){
    return loading??=build().catch(error=>{loading=null;throw error;});
  }
  // Puts the parts of loaded files into the scene; called again when the details of the ground floor arrive.
  function place_(loaded){
    const file={scene:new THREE.Group()};
    for(const part of loaded){
      Object.assign(AIR,part.scene.userData.air);if(part.scene.userData.panel)PANEL=part.scene.userData.panel;if(part.scene.userData.cars)CARS=part.scene.userData.cars;
      for(const child of [...part.scene.children])file.scene.add(child);
    }
    const lit=new Set();
    file.scene.traverse(object=>{
      if(!object.isMesh)return;
      let owner=object;while(owner&&!owner.userData.light)owner=owner.parent;
      const {room,light}=owner.userData,key=materialRoom(owner.userData.name||owner.name)||room;
      lit.add(key);
      const convert=source=>{
        const material=indianMaterials.vertex(source,key,light);
        // Brass and mirror-like stone take all their light from the reflections, and these are taken at one place only.
        material.envMapIntensity=/metal/.test(material.name)?1.6:/car paint/.test(material.name)?.75:key==="core-car"&&/teak/.test(material.name)?.5:1;
        // Clear lacquer over the colour: smooth, and by day a little stronger (see lights), because the shade is even.
        if(/car paint/.test(material.name)&&material.isMeshPhysicalMaterial){material.clearcoat=.9;material.clearcoatRoughness=.09;if(!paints.includes(material))paints.push(material);}
        // The plaster's picture has a faint cloud in it. On these tall, evenly lit walls that looks like stains, so they get
        // its plain average colour and keep only its fine surface.
        if(material.name==="IND plaster"&&key!=="core-ground"&&material.map){
          material.map=material.roughnessMap=material.metalnessMap=material.aoMap=null;material.color.multiplyScalar(.923);material.roughness=.46;material.metalness=0;
        }
        if(/^core-(ground|rooms|watch)$/.test(key)&&!/glow|backlight|street wall|sky/i.test(material.name))sunny(material);
        if(!material.userData.coreGlow&&/glow|backlight|street wall/i.test(material.name)){material.userData.coreGlow=material.emissiveIntensity||1;glows.push(material);if(key==="core-ground"&&/lamp shade glow/i.test(material.name))parkingGlow.add(material);}
        return material;
      };
      object.material=Array.isArray(object.material)?object.material.map(convert):convert(object.material);
    });
    rooms=[...new Set([...(rooms||[]),...lit])];
    const parts=new Map([...file.scene.children].map(object=>[object.userData.name||object.name,object]));
    for(const [name,object] of parts)for(const at of object.userData.at){
      const copy=object.userData.at.length>1?object.clone():object;
      if(at==="car"){car.add(copy);if(object.userData.moving)placed.push({name,object:copy,rest:copy.position.x,open:object.userData.open_m,car:true,fast:/_fast$/.test(name)});}
      else{
        copy.position.y+=at;group.add(copy);
        // The lobby's copy of the front door's frame: a hair narrower and lower than the home's own, so that the two never share a plane in the open doorway.
        if(name==="core_front_frame"){copy.scale.y*=.9996;copy.position.y=at+(copy.position.y-at)*.9996;copy.scale.z*=.9984;copy.position.z=-4.35+(copy.position.z+4.35)*.9984;}
        placed.push({name,object:copy,at,kind:name.replace(/_(left|right)_(slow|fast)$|_[1-4G]$/,""),rest:copy.position.x,open:object.userData.open_m,
          fast:/_fast$/.test(name),far:/_far$/.test(name),middle:object.userData.middle||null,bare:/^core_(lobby|stair)/.test(name)?copy.children.filter(part=>part.isMesh&&!/plaster|marble/.test(list(part.material)[0].name)):null});
      }
    }
    casters(shades());
    return parts;
  }
  function sunny(material){
    if(material.userData.coreSun)return;
    material.userData.coreSun=true;const paint=/car paint/.test(material.name),compile=material.onBeforeCompile,name=material.customProgramCacheKey;
    material.customProgramCacheKey=()=>name.call(material)+"-core-sun-1"+(paint?"-paint":"");
    material.onBeforeCompile=(shader,r)=>{
      compile.call(material,shader,r);const at="#include <lights_fragment_end>",to="#include <project_vertex>";
      if(!shader.fragmentShader.includes(at)||!shader.vertexShader.includes(to))throw Error("The installed shader cannot take the sun of the parking");
      Object.assign(shader.uniforms,sunlight);
      shader.vertexShader="varying vec3 vCorePos,vCoreFace;\n"+shader.vertexShader.replace(to,to+"\nvCorePos=(modelMatrix*vec4(transformed,1.)).xyz;vCoreFace=mat3(modelMatrix)*normal;");
      shader.fragmentShader=SUN_HEAD+shader.fragmentShader.replace(at,SUN_BODY+at);
      if(paint){
        const name="#include <envmap_physical_pars_fragment>",chunk=THREE.ShaderChunk.envmap_physical_pars_fragment;
        if(!shader.fragmentShader.includes(name)||!chunk.includes(ROOM_FROM))throw Error("The installed shader cannot place the reflections on the cars");
        shader.fragmentShader=shader.fragmentShader.replace(name,()=>ROOM_HEAD+chunk.replace(ROOM_FROM,ROOM_FROM+" reflectVec=coreInRoom(reflectVec);"));
      }
    };
  }
  // What throws a shadow in the parking, for the sun of the street front: the building, plants, and the simple cars.
  function shades(){
    for(const q of placed)if(q.at===BOTTOM&&(/^(ground_(shell|green|bike_room|watch)|core_lobby_ground|core_stair_ground)$/.test(q.kind)||q.far)){
      q.object.updateWorldMatrix(true,true);
      q.object.traverse(o=>{if(!o.isMesh||shadeMakers.has(o)||/glass|glow|sky|mark|mirror/i.test(list(o.material)[0].name))return;const m=new THREE.Mesh(o.geometry);m.name="core shade";m.matrixAutoUpdate=false;m.matrix.copy(o.matrixWorld);m.matrixWorld.copy(o.matrixWorld);shadeMakers.set(o,m);});
    }
    return [...shadeMakers.values()];
  }
  function followSun(){
    const s=sun();if(s){sunHeld=s;sunFrames++;}
    // The first shadow pictures are drawn in the frame in which the street appears; until then there is no sun here.
    const on=state.preset==="day"&&sunHeld&&sunFrames>2&&sunHeld.colour.x>0,u=sunlight;
    if(on&&!u.coreSunOn.value.x&&!stale.includes("core-ground"))stale.push("core-ground");      // the reflections show the sun as well
    u.coreSunOn.value.set(on?1:0,on&&s&&s.bodyOn.value>.5?1:0);if(!on)return;
    u.coreNear.value=sunHeld.near;u.coreFar.value=sunHeld.far;u.coreBody.value=sunHeld.body;u.coreNearM.value=sunHeld.nearMatrix;u.coreFarM.value=sunHeld.farMatrix;u.coreBodyM.value=sunHeld.bodyMatrix;
    u.coreSunDir.value.copy(sunHeld.direction);u.coreSun.value.setRGB(sunHeld.colour.x,sunHeld.colour.y,sunHeld.colour.z);
  }
  async function compiled(objects){
    const small=new THREE.WebGLRenderTarget(4,4,{type:THREE.HalfFloatType}),waiting=[];
    for(const target of [null,small]){
      const before=renderer.getRenderTarget();renderer.setRenderTarget(target);
      try{for(const object of objects)waiting.push(renderer.compileAsync(object,camera,scene));}finally{renderer.setRenderTarget(before);}
    }
    try{await Promise.all(waiting);}finally{small.dispose();}
  }
  let detailed=null;
  // Car interiors, the cars close up, bicycles and the watchman's room: fetched when he is on the ground floor or on his way there.
  function details(){
    return detailed??=Promise.all(detailFiles.map(name=>indianPack.loader.loadAsync(url+name+(version?"?v="+version:"")))).then(async loaded=>{
      // They are shown only once the graphics card has their shaders, for the picture and for reflections. Otherwise the first picture with them waits for it.
      const before=placed.length,due=stale;place_(loaded);const fresh=placed.slice(before);for(const q of fresh){q.wait=true;q.object.visible=false;}
      shownPreset=null;lights();stale=due;
      const target=environments.get("core-ground");if(target)for(const [key,m] of indianMaterials.materials)if(/^core-(ground|rooms|watch)\|/.test(key)){m.envMap=target.texture;m.needsUpdate=true;}
      await compiled(fresh.map(q=>q.object));
      for(const q of fresh)q.wait=false;
      if(!stale.includes("core-ground"))stale.push("core-ground");
      return true;
    }).catch(error=>{detailed=null;if(!pageLifecycle.leaving)console.error("The details of the ground floor could not load yet",error);return false;});
  }
  // Small things of everyday life (plates at the doors, letter boxes, footwear, the painted band in the parking) and the stairs in the
  // light of their panels. Nobody needs them for the first picture, so they come after the start. Until the graphics card has them the
  // old stairs stay; then both change places between two pictures.
  let furnished=null,furnishAfter=0;
  function furnish(){
    return furnished??=Promise.all(laterFiles.map(name=>indianPack.loader.loadAsync(url+name))).then(async loaded=>{
      const before=placed.length,due=stale,gone=loaded.flatMap(({scene:{userData}})=>[...(userData.replaces||[]).map(name=>[name,null]),...(userData.hides||[])]);
      place_(loaded);const fresh=placed.slice(before);for(const q of fresh){q.wait=true;q.object.visible=false;}
      shownPreset=null;lights();stale=due;
      for(const [key,m] of indianMaterials.materials){const made=environments.get(key.split("|")[0]);if(made&&!m.envMap){m.envMap=made.texture;m.needsUpdate=true;}}
      await compiled(fresh.map(q=>q.object));
      const old=placed.filter(q=>!fresh.includes(q)&&gone.some(([name,at])=>q.name===name&&(at===null||q.at===at))),shapes=new Set();
      for(const q of old){group.remove(q.object);placed.splice(placed.indexOf(q),1);q.object.traverse(o=>{if(o.geometry)shapes.add(o.geometry);});}
      for(const q of placed)q.object.traverse(o=>shapes.delete(o.geometry));      // what another floor still shows stays
      for(const shape of shapes)shape.dispose();
      for(const q of fresh)q.wait=false;
      for(const room of ["core-stair","core","core-ground"])if(!stale.includes(room))stale.push(room);
      return true;
    }).catch(error=>{furnished=null;furnishAfter=performance.now()+20000;if(!pageLifecycle.leaving)console.error("The small things in the lobbies could not load yet",error);return false;});
  }
  // The front door of floor 4 belongs to the home. For those who arrive from the street the home comes after the lobby.
  function findFront(){
    front=doorItems.find(item=>item.floor==="F4"&&item.kind==="door"&&within(12.59,4.3,item.rect,.06))||null;
    if(front){front.locked=false;front.label="the front door";}return front;
  }
  // Call it when the home has arrived after the lobby, and after its room culling was made.
  function homeArrived(){if(!ready)return;if(!findFront())throw Error("The front door is missing");clearHome();hookRendering();}
  async function build(){
    const parts=place_(await Promise.all(files.map(name=>indianPack.loader.loadAsync(url+name+(version?"?v="+version:"")))));
    // Displays over the doors, the lit parts of the button panel, and the rings round the call buttons.
    const over=new THREE.PlaneGeometry(.202,.084);
    for(const {z} of LEVELS){
      const screen=new THREE.Mesh(over,display.material);screen.position.copy(v(13.29,5.03-.0118,z+2.285));group.add(screen);
      const light=new THREE.Mesh(ringShape,ring.off);light.position.copy(v(13.862,5.03-.0101,z+1.06));group.add(light);callRings.set(z,light);
      placed.push({object:screen,at:z,kind:"core_lobby"},{object:light,at:z,kind:"core_lobby"});
    }
    const screen=new THREE.Mesh(over,display.material);screen.position.copy(v(13.29,5.25+.0118,2.252));screen.rotation.y=Math.PI;car.add(screen);
    const small=new THREE.Mesh(new THREE.PlaneGeometry(.126,.0512),display.material);small.position.copy(v(...PANEL.display));small.rotation.y=-Math.PI/2;car.add(small);
    const keys=Object.keys(PANEL.keys);rings=new THREE.InstancedMesh(new THREE.RingGeometry(.0186,.0226,40),new THREE.MeshBasicMaterial({toneMapped:false}),keys.length);rings.userData.keys=keys;rings.name="Lift buttons";
    const turned=new THREE.Quaternion().setFromAxisAngle(UP,-Math.PI/2);keys.forEach((key,i)=>{const at=PANEL.keys[key];rings.setMatrixAt(i,new THREE.Matrix4().compose(v(at[0]+.0012,at[1],at[2]),turned,new THREE.Vector3(1,1,1)));rings.setColorAt(i,new THREE.Color("#4a3c28"));});car.add(rings);
    // The floors pass by as light in the gap between the closed doors, and under them.
    passing=new THREE.Mesh(new THREE.PlaneGeometry(.0034,2.09),new THREE.ShaderMaterial({uniforms:{height:{value:0},glow:{value:1}},vertexShader:"varying float up;void main(){up=position.y+1.055;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:"varying float up;uniform float height,glow;void main(){float h=mod(height+up+12.,3.);float lit=smoothstep(.0,.03,h)*(1.-smoothstep(2.08,2.11,h));gl_FragColor=vec4(vec3(1.,.86,.64)*glow*(.03+.97*lit),1.);\n#include <colorspace_fragment>\n}"}));
    passing.position.copy(v(13.29,5.2275,1.055));passing.rotation.y=Math.PI;car.add(passing);
    for(const q of placed)if(q.kind==="core_front_leaf")leaves.set(q.at,q.object);
    for(const d of Object.values(swings))d.object=placed.find(q=>q.name===d.node)?.object;
    addMirror(parts.get("core_car_mirror"));
    clearHome();
    scene.add(group);redraw();
    if(!findFront()&&homeReady())throw Error("The front door is missing");
    metadata.colliders=metadata.colliders.flatMap(c=>c.z0>1.5||!typicalHomes&&c.z1<-.5?[c]:without(c.rect,BOX).map(rect=>({...c,rect}))).concat(walls(),groundWalls(CARS.map(q=>q.rect)));
    hookRendering();
    // He may be at home already, so nothing here may hold up the picture: all shaders first, then the reflections of one room at a time.
    // An empty reflection stands in until the real one is there; to the graphics card it is the same shader.
    if(!blank){const cube=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});maker??=new THREE.PMREMGenerator(renderer);blank=maker.fromCubemap(cube.texture);cube.dispose();}
    for(const [key,m] of indianMaterials.materials)if(rooms.includes(key.split("|")[0])&&!m.envMap){m.envMap=blank.texture;m.needsUpdate=true;}
    await compiled([group]);
    ready=true;lights();stale=[];
    for(const room of rooms){group.visible=true;reflect(room);group.visible=false;await new Promise(resolve=>requestAnimationFrame(resolve));}
    group.visible=true;
    stale=["core-ground"];      // the street may have come after it; the others are right
    // Every material once in front of the camera, so that opening the door never waits for the graphics card.
    const shown=placed.map(q=>q.object.visible);for(const q of placed)q.object.visible=true;
    await renderer.compileAsync(group,camera,scene);
    placed.forEach((q,i)=>{q.object.visible=shown[i];});group.visible=false;
    if(wantsOut){wantsOut=false;front.target=1;notify("The front door is open.",2500);}
    return core;
  }
  const ringShape=new THREE.RingGeometry(.0185,.0222,40);

  // Takes the old, closed core out of the home: its lift and stair doors, and whatever a floor 4 room draws in here. Some of
  // it belongs to neighbouring rooms, and rooms can arrive after the core, so each mesh is looked at once, when it is there.
  // The home's floor in its front doorway was baked behind a shut door and is black. It goes too: the lobby's lit sill lies just below.
  const SILL=[12.528,3.84,12.652,4.86],looked=new WeakSet(),point=new THREE.Vector3(),around=new THREE.Box3();
  const HOME_Z={F4:0,F3:-3,F2:-6,F1:-9};
  function clearHome(){
    for(const item of [...doorItems])if(item.floor in HOME_Z&&within((item.rect[0]+item.rect[2])/2,(item.rect[1]+item.rect[3])/2,[12.7,3.6,16.5,6.55])){
      doorItems.splice(doorItems.indexOf(item),1);item.object.visible=false;
      item.object.traverse(part=>{const i=solidMeshes.indexOf(part);if(i>=0)solidMeshes.splice(i,1);});
    }
    for(const [id,{definition,model}] of roomModels)if(model&&definition.floor in HOME_Z){
      // The moulding of the front door stands on the lobby's wall. It belongs to the living room and stays.
      const west=/-shell$/.test(id)?BOX[0]-.006:BOX[0]+.12,e=.006,z=HOME_Z[definition.floor];
      const inBox=p=>p.x>west&&p.x<BOX[2]+e&&-p.z>BOX[1]-e&&-p.z<BOX[3]+e&&p.y>z-(z?.05:.35)&&p.y<z+(z?2.8:2.95);
      const inSill=p=>Math.abs(p.y-z)<.003&&within(p.x,-p.z,SILL);
      model.traverse(object=>{
        if(!object.isMesh||object.isInstancedMesh||object.isSkinnedMesh||object.isReflector||!object.geometry||looked.has(object))return;
        looked.add(object);object.updateWorldMatrix(true,false);
        const {geometry}=object;if(!geometry.boundingBox)geometry.computeBoundingBox();
        around.copy(geometry.boundingBox).applyMatrix4(object.matrixWorld);
        const {position}=geometry.attributes,sill=position.count<4000&&!/-shell$/.test(id)&&around.min.x<SILL[2]&&around.max.x>12.58&&around.min.y<z+.003;
        if(!sill&&(around.max.x<west||around.min.x>BOX[2])||-around.min.z<BOX[1]||-around.max.z>BOX[3])return;
        const index=geometry.index,count=index?index.count:position.count,hit=new Uint8Array(position.count);
        let any=false;
        for(let i=0;i<position.count;i++){point.fromBufferAttribute(position,i).applyMatrix4(object.matrixWorld);hit[i]=inBox(point)?1:sill&&inSill(point)?2:0;any||=hit[i]>0;}
        if(!any)return;
        const at=i=>index?index.getX(i):i,groups=geometry.groups.length?geometry.groups:[{start:0,count,materialIndex:0}],kept=[],sizes=[];
        for(const g of groups){const start=kept.length;for(let i=g.start;i<Math.min(g.start+g.count,count);i+=3)if(!(hit[at(i)]&hit[at(i+1)]&hit[at(i+2)]))kept.push(at(i),at(i+1),at(i+2));sizes.push([start,kept.length-start,g.materialIndex]);}
        if(kept.length===count)return;
        geometry.setIndex(kept);if(geometry.groups.length){geometry.clearGroups();for(const q of sizes)geometry.addGroup(...q);}
        geometry.boundsTree=undefined;
        if(!kept.length){object.visible=false;const i=solidMeshes.indexOf(object);if(i>=0)solidMeshes.splice(i,1);}
      });
    }
  }

  function addMirror(source){
    const geometry=source.geometry.clone();geometry.applyMatrix4(source.matrix);geometry.computeBoundingBox();
    const middle=geometry.boundingBox.getCenter(new THREE.Vector3());geometry.translate(-middle.x,-middle.y,-middle.z);
    for(const name of Object.keys(geometry.attributes))if(!["position","normal"].includes(name))geometry.deleteAttribute(name);
    source.visible=false;source.removeFromParent();
    mirror=new Reflector(geometry,{textureWidth:1024,textureHeight:576,clipBias:.003,color:0xc6cacb,multisample:4});
    mirror.position.copy(middle);mirror.name="Lift mirror";car.add(mirror);
    // Stands in for the mirror while the lift's own reflections are made.
    dummy=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({color:"#8f8475"}));dummy.position.copy(middle);dummy.visible=false;car.add(dummy);
    const update=mirror.onBeforeRender;let drawn=-1;
    mirror.onBeforeRender=function(gl,world,view,...rest){
      if(view!==camera||drawn>=0&&state.frameCount-drawn<2&&state.frameCount>=drawn)return;
      // Seen from the stairs, the last picture is good enough while the doors are closing.
      if(drawn>=0&&lift.doors<1&&!inCar()&&!inLobby())return;
      drawn=state.frameCount;
      // The mirror sees the lobby in front of it and, past the doorway, one landing. The rest of the stairs is left out.
      const shown=state.avatar?.visible,at=levelAt(lift.z).z,aside=placed.filter(q=>q.object.visible&&(q.open!==undefined?!q.car||lift.doors===1:/stair/.test(q.kind)?!(q.at===at||q.at===at+3):q.at!==at));
      for(const q of placed)if(q.bare&&q.object.visible&&/stair/.test(q.kind))aside.push(...q.bare.map(object=>({object})));
      for(const {definition,model} of roomModels.values())if(model?.visible&&(!open(lift.z)||!onFloor(definition.floor,at)))aside.push({object:model});
      for(const q of aside)q.object.visible=false;
      if(state.avatar)state.avatar.visible=true;
      const under=shade.material.opacity,seenUnder=shade.visible;if(!shown&&inside()&&!onStairs()){shade.visible=true;shade.material.opacity=1;}
      try{update.call(this,gl,world,view,...rest);}finally{shade.material.opacity=under;shade.visible=seenUnder;if(state.avatar)state.avatar.visible=shown;for(const q of aside)q.object.visible=true;}
    };
  }

  // ---- What is drawn -----------------------------------------------------------------------------------------------------
  // At home with the front door shut: nothing of this. Out here with the door shut: nothing of the home.
  // The front door of a home on floors 1 to 3 is there while that home is: handed over with setHome, or found among the app's doors.
  function doorOf(z){
    if(z===0)return front&&homeReady()?front:null;
    const given=homes.get(z);if(given||!typicalHomes||z===BOTTOM)return given;
    const id=`F${levelAt(z).key} entrance_door/entrance_leaf#0`;return doorItems.find(item=>item.id===id);
  }
  const open=(z=levelAt(state.position[2]).z)=>{const d=z===BOTTOM?swings.exit:doorOf(z);return Boolean(d)&&(d.progress>1e-4||d.target>.5);};
  const FLOORS=[0,-3,-6,-9],homeOpen=z=>FLOORS.some(f=>open(f)&&z>f-2.3&&z<f+1.5);
  // Whether a room belongs to the home behind this lobby. Floor 5 is upstairs in the duplex.
  const onFloor=(floor,z)=>z===0?floor==="F4"||floor==="F5":HOME_Z[floor]===z;
  const spot=new THREE.Vector3();
  let homeShown=true;
  function choose(){
    const p=state.position,here=inside(),park=here&&inPark(),street=!here&&inStreet();
    if(!here&&!street&&!(p[2]<1.5&&!down(p)&&open())){group.visible=false;homeShown=true;return;}
    group.visible=true;homeShown=street?!sun():!here||!park&&homeOpen(p[2]);      // on the street the front has rooms of its own behind the windows
    const at=levelAt(p[2]).z,riding=inCar(),shut=riding&&lift.doors===0,stair=here&&!riding&&p[0]>13.9;
    // From a landing the storeys further down are seen only through the well. If that is not in the picture, they are left out.
    const deep=z=>at-z>3.1&&!wellInView(z);
    const inSight=stair?LEVELS.filter(l=>Math.abs(l.z-p[2])<3.2&&(Math.abs(l.z-at)<.1&&Math.abs(p[2]-at)<.6||seesInto(l.z))).map(l=>l.z):[];
    for(const q of placed){
      if(q.car)continue;
      if(q.wait){q.object.visible=false;continue;}
      const d=q.at-p[2],lobby=stair?Math.abs(d)<3.2:Math.abs(q.at-at)<.1;
      q.object.visible=!shut&&(/^core_stair(_high)?$/.test(q.kind)?stair&&camera.position.x>14.05&&!deep(q.at)||q.at-at<6.1&&q.at-at>-.1:
        q.kind==="core_stair_top"?p[2]>-3.2||stair&&camera.position.x>14.05:q.kind==="core_stair_ground"?p[2]<-8.5||p[2]<-5.5&&stair&&!deep(BOTTOM):
        q.kind==="core_front_leaf"||q.kind==="core_front_frame"?lobby&&!park&&!street:lobby);
      if(/^(ground|car)_/.test(q.kind)){
        // The parking is seen from inside it, from the street, and through the glass door from the lobby.
        const glass=here&&!park&&!shut&&at===BOTTOM&&(!stair||seesInto(BOTTOM)),shown=park||street||glass;let on=shown;
        if(shown&&q.middle){
          const far=spot.copy(v(q.middle[0],q.middle[1],BOTTOM+.8)).distanceTo(camera.position),near=far<NEAR;
          on=/_inside$/.test(q.kind)?far<NEAR+1.5:q.far?!near||!placed.some(o=>!o.wait&&o.kind+"_far"===q.kind):near;
        }else if(q.kind==="ground_bikes"||q.kind==="ground_bike_room")on=park&&(camera.position.x>3.5||p[0]>12.4);
        else if(q.kind==="ground_watch")on=park||street&&false;
        q.object.visible=on&&!q.wait;continue;
      }
      if(park||street){q.object.visible=at===BOTTOM&&/^core_(lobby_ground|number|picture|landing|stair_ground)/.test(q.kind)&&Math.abs(q.at-BOTTOM)<.1;if(!q.object.visible)continue;}
      // A lobby on another floor whose doorway is behind a landing or a flight keeps only its bare walls and floor.
      if(stair&&q.object.visible&&/^core_(lobby|number|picture|landing|front)/.test(q.kind)){
        const near=inSight.includes(q.at);
        if(!q.bare)q.object.visible=near;else for(const part of q.bare)part.visible=near;
      }else if(q.bare&&q.kind==="core_lobby")for(const part of q.bare)part.visible=true;
      if(q.open!==undefined){
        const here=q.at===lift.z&&lift.target==null;q.object.position.x=q.rest+(here?q.open*smooth(lift.doors):0);
        if(here&&q.fast&&lift.doors===1)q.object.visible=false;      // quite open, it is hidden behind its neighbour
      }
    }
    car.visible=riding||lift.doors>0&&Math.abs(lift.z-p[2])<3.2;
    car.position.y=lift.z;
    for(const [z,leaf] of leaves){const d=doorOf(z);leaf.quaternion.setFromAxisAngle(UP,d?d.angle*d.progress:0);}
    for(const d of Object.values(swings))d.object?.quaternion.setFromAxisAngle(UP,d.turn*Math.PI/180*smooth(d.progress));
    if(passing){passing.visible=riding&&lift.doors<.02;passing.material.uniforms.height.value=lift.z;}
    for(const q of placed)if(q.car){q.object.position.x=q.rest+q.open*smooth(lift.doors);q.object.visible=!(q.fast&&lift.doors===1);}
  }
  const NEAR=9;      // metres: further away a car is drawn from its simpler model
  const corner=new THREE.Vector3(),clip=new THREE.Matrix4();
  // Whether the stair well, at height z and up to where he stands, is in the picture (with some room to spare).
  function wellInView(z){
    clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    const e=clip.elements,out=[0,0,0,0];let count=0;
    for(const x of [15,15.6])for(const y of [4.4,5.75])for(const h of [z,z+3]){
      corner.copy(v(x,y,h));count++;
      const cx=e[0]*corner.x+e[4]*corner.y+e[8]*corner.z+e[12],cy=e[1]*corner.x+e[5]*corner.y+e[9]*corner.z+e[13],w=1.15*(e[3]*corner.x+e[7]*corner.y+e[11]*corner.z+e[15]);
      if(cx<-w)out[0]++;if(cx>w)out[1]++;if(cy<-w)out[2]++;if(cy>w)out[3]++;
    }
    return !out.includes(count);
  }
  // Whether the camera, or he, has a free line to the doorway between the stairs and the lobby at height z.
  function seesInto(z){
    const from=camera.position,a=[from.x,-from.z,from.y];
    if(a[0]<14.05)return Math.abs(a[2]-z-1.3)<1.5;
    for(const y of [3.6,3.85,4.15,4.42])for(const h of [.04,.5,1,1.5,2.2]){
      const to=[14.0,y,z+h],d=to.map((q,i)=>q-a[i]);
      if(!SIGHT.some(b=>{
        let t0=0,t1=.995;
        for(let k=0;k<3;k++){
          if(Math.abs(d[k])<1e-9){if(a[k]<b[k]||a[k]>b[k+3])return false;continue;}
          let p=(b[k]-a[k])/d[k],q=(b[k+3]-a[k])/d[k];if(p>q)[p,q]=[q,p];
          t0=Math.max(t0,p);t1=Math.min(t1,q);if(t0>=t1)return false;
        }
        return true;
      }))return true;
    }
    return false;
  }
  const hidden=[];let depth=0,probing=null,paused=null;
  const isSky=object=>object.isMesh&&object.material?.uniforms?.zenith;
  // What belongs outdoors stays in the picture on the ground floor: the street, the neighbourhood. Other modules mark their group with userData.outdoors.
  const outdoors=object=>object.userData.outdoors||/^(outside|street)/i.test(object.name);
  let hook=null;const planned=new WeakMap();
  function cullingStart(){
    const plan=culling?.()?.plan;
    if(!plan)return -1;
    let starts=planned.get(plan);
    if(!starts){
      starts=new Map();
      for(const [index,cell] of plan.cells.entries())
        if(/^F[1-4] Core lobby$/.test(cell.name))starts.set(cell.name.split(" ")[0],index);
      planned.set(plan,starts);
      const at=plan.at;
      plan.at=function(x,y,z,near){
        const level=levelAt(state.position[2]),start=starts.get("F"+level.key);
        return near&&ready&&start>0&&z<level.z+2.8&&z>level.z-1.5&&
          within(x,y,[12.66,3.5,16.6,6.65])?start:at.call(this,x,y,z,near);
      };
    }
    return starts.get("F"+levelAt(state.position[2]).key)??-1;
  }
  // It has to be the outermost: called again after the home's culling has put itself on top, the earlier one only passes on.
  function hookRendering(){
    if(hook)hook.off=true;const self=hook={off:false};
    const before=scene.onBeforeRender,after=scene.onAfterRender;
    const hide=object=>{if(object.visible){object.visible=false;hidden.push(object);}};
    const restore=()=>{for(const object of hidden)object.visible=true;hidden.length=0;};
    const pause=()=>{paused=culling?.();if(paused?.enabled)paused.enabled=false;else paused=null;};
    // From out here the home is seen only through the front door, whatever the height of the eye.
    scene.onBeforeRender=function(gl,world,view,...rest){
      if(self.off){before.call(this,gl,world,view,...rest);return;}
      if(depth++===0){
        const start=cullingStart();
        restore();
        // A reflection of a room of the home never needs the core, one of the core never needs the home.
        if(probing||(view===camera||down(state.position))&&!homeShown){
          for(const object of scene.children)if(object!==group&&!isSky(object)&&(probing||object!==state.avatar)&&!(outdoors(object)&&(probing?probing==="core-ground":down(state.position))))hide(object);
          // With the home gone there is nothing left for its culling to do, and it would take the sky away.
          pause();
        }else if(view!==camera&&!inStreet())hide(group);
        else if(view===camera&&inside()&&levelAt(state.position[2]).z<0&&!(start>0)){
          // Until this floor's plan is mounted, retain the core's conservative lower-floor fallback.
          for(const {definition,model} of roomModels.values())if(model&&!FLOORS.some(z=>open(z)&&Math.abs(z-state.position[2])<2.3&&onFloor(definition.floor,z)))hide(model);
          pause();
        }
        else if(!(start>0)&&inside())pause();      // a plan without a lobby: the culling can't tell what is seen from here
      }
      before.call(this,gl,world,view,...rest);
    };
    scene.onAfterRender=function(gl,world,view,...rest){
      after.call(this,gl,world,view,...rest);if(self.off)return;
      if(--depth<=0){depth=0;restore();if(paused){paused.enabled=true;paused=null;}}
    };
  }

  // ---- Light ---------------------------------------------------------------------------------------------------------------
  // Same groups and colours as the home: daylight, the lamps outside, the lamps in the lift, the lamps of the parking.
  const LIGHT={day:{sky:[1,.98,.95,.95],lobby:.74,car:.78,parking:.45,glow:.85,street:0},
    evening:{sky:[.52,.62,.95,.13],lobby:.68,car:.70,parking:.95,glow:.9,street:1.1},
    night:{sky:[.36,.5,.95,.035],lobby:.36,car:.46,parking:.62,glow:.6,street:.8}};
  // By day the parking lives from the light through the gate; its lamps only help a little.
  const PARKING_DAY=[6,.17,.3],SUN_LIMIT=2.6,ROOMS_DAY=[1.9,.8],WATCH_DAY=2;      // daylight, lamps, glow of the light lines; the limit keeps the floor's texture where the sun lies on it; the two small rooms have their lamps on. By day the picture is exposed for the sun outside, so the watchman's lamps count more: his face stays easy to see, and the windows are still the brightest
  let parkWeights=null,smallWeights=null,watchWeights=null;
  let shownPreset=null;
  function lights(){
    if(!ready||shownPreset===state.preset)return;
    shownPreset=state.preset;
    const l=LIGHT[state.preset]||LIGHT.evening,[r,g,b,k]=l.sky,white=q=>new THREE.Color(q,q,q);
    weights=[new THREE.Color(r*k,g*k,b*k),white(l.lobby),white(l.car),white(l.parking)];
    const wide=weights.map(q=>q.clone());if(state.preset==="day"){wide[0].multiplyScalar(PARKING_DAY[0]);wide[3]=white(PARKING_DAY[1]);}
    const small=weights.map(q=>q.clone());if(state.preset==="day"){small[0].multiplyScalar(ROOMS_DAY[0]);small[3]=white(ROOMS_DAY[1]);}parkWeights=wide;smallWeights=small;
    const watch=small.map(q=>q.clone());if(state.preset==="day")watch[3]=white(WATCH_DAY);watchWeights=watch;
    for(const room of rooms)indianMaterials.setWeights(room,room==="core-ground"?wide:room==="core-rooms"?small:room==="core-watch"?watch:weights,room==="core-ground"&&state.preset==="day"?SUN_LIMIT:0);
    for(const material of glows)material.emissiveIntensity=(state.preset==="day"&&parkingGlow.has(material)?PARKING_DAY[2]:1)*(/street wall/i.test(material.name)?l.street:/star backlight/i.test(material.name)?material.userData.coreGlow*l.glow:/backlight/i.test(material.name)?material.userData.coreGlow*(l.street?1:0):material.userData.coreGlow*l.glow);
    for(const paint of paints)paint.envMapIntensity=state.preset==="day"?1.35:.75;
    stale=[...rooms];
  }
  const PROBE={core:[13.29,4.25,-6+1.35],"core-stair":[14.6,4.6,-3-.1+1.35],"core-car":[13.29,5.85,1.35],"core-ground":[6.6,5.6,BOTTOM+1.35]};
  let maker=null,blank=null,cleaner=cleanCube;      // the app's cleaner, or one of its own
  function reflect(room){
    const at=PROBE[room];if(!at)return;
    const cube=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
    const view=new THREE.CubeCamera(.05,120,cube),inTheCar=room==="core-car",shown=placed.map(q=>q.object.visible),carShown=car.visible,groupShown=group.visible,z=car.position.y;
    view.position.copy(v(at[0],at[1],at[2]));group.visible=true;car.visible=inTheCar;car.position.y=inTheCar?0:lift.z;
    for(const q of placed)if(!q.car)q.object.visible=!inTheCar&&!q.wait&&(room==="core-ground"?q.at===BOTTOM&&!q.far&&!/stair|_inside$/.test(q.kind):/stair(_high|_top)?$/.test(q.kind)?true:q.at===levelAt(at[2]-1.35).z);
    mirror.visible=false;dummy.visible=true;for(const q of placed)if(q.open!==undefined){q.object.position.x=q.rest;if(q.car)q.object.visible=inTheCar;}
    const all=[...indianMaterials.materials].filter(([key])=>key.startsWith(room+"|")||room==="core-ground"&&/^core-(rooms|watch)\|/.test(key)).map(([,m])=>m);
    maker??=new THREE.PMREMGenerator(renderer);cleaner??=createCubeCleaner({THREE,renderer});
    // Twice: the second time brass and glass already reflect something, so that brass seen in brass is not black.
    let target=null;const last=environments.get(room)?.texture??blank?.texture??null;
    for(const turn of [0,1]){
      for(const m of all){m.envMap=target?.texture??last;m.needsUpdate=true;}
      probing=room;
      try{view.update(renderer,scene);}finally{probing=null;}
      target?.dispose();target=maker.fromCubemap(cleaner(cube).texture);      // one invalid number would turn the whole room black, and stay
    }
    cube.dispose();environments.get(room)?.dispose();environments.set(room,target);
    for(const m of all){m.envMap=target.texture;m.needsUpdate=true;}
    mirror.visible=true;dummy.visible=false;
    placed.forEach((q,i)=>{q.object.visible=shown[i];});car.visible=carShown;group.visible=groupShown;car.position.y=z;
  }

  // The light he stands in: worked out beside the walls' light (see README), mixed from the nearest places.
  function room(p=state.position){
    if(!inside(p)||!weights)return null;
    const mix=(entries)=>{
      const sum=entries.reduce((s,[,w])=>s+w,0),irradiance={};
      for(const g of ["day","lower","upper","fire"])irradiance[g]=[0,1,2].map(i=>entries.reduce((s,[name,w])=>s+AIR[name].light[g][i]*w,0)/sum);
      return irradiance;
    };
    let entries,key="core";
    if(inCar(p)){entries=[["car",1]];key="core-car";}
    else if(inPark(p)){
      key="core-ground";entries=p[0]>12.65?[[p[1]<5?"bikes":"watch",1]]:Object.keys(AIR).filter(name=>/^park/.test(name)).map(name=>{const a=AIR[name].at;return [name,1/(.15+(p[0]-a[0])**2+(p[1]-a[1])**2)**2];});
    }
    else if(p[0]<13.95)entries=[[p[2]<BOTTOM+.5?"ground":"lobby",1]];
    else{
      key="core-stair";const top=Math.ceil((p[2]-1e-3)/STOREY)*STOREY,local=p[2]-top;
      entries=["landing","west","north","half","east","south"].map(name=>{const a=AIR[name].at,h=[0,-.4,-1,-1.5,-2.1,-2.5][["landing","west","north","half","east","south"].indexOf(name)];
        const d=Math.min(Math.abs(local-h),Math.abs(local-h+STOREY),Math.abs(local-h-STOREY));return [name,1/(.05+(p[0]-a[0])**2+(p[1]-a[1])**2+d*d)**2];});
    }
    const irradiance=mix(entries);
    // People in the parking follow the same limit as the walls and the floor.
    if(key==="core-ground"&&p[0]<=12.65&&state.preset==="day"){const w=parkWeights[0],d=irradiance.day,l=d[0]*w.r*.2126+d[1]*w.g*.7152+d[2]*w.b*.0722;irradiance.day=d.map(q=>q/(1+l/SUN_LIMIT));}
    return {definition:{id:"core",floor:"F4",room:"Core lobby",irradiance},environment:environments.get(key)?.texture,weights:key!=="core-ground"?weights:p[0]>12.65?(p[1]<5?smallWeights:watchWeights):parkWeights};
  }

  // A soft shadow under his feet on level floors. On the steps it would hang over the edges, so it fades away there.
  const shade=(()=>{
    const {ctx,texture,material}=picture(128,128),g=ctx.createRadialGradient(64,64,4,64,64,62);
    for(const [at,a] of [[0,.9],[.3,.7],[.55,.32],[.8,.08],[1,0]])g.addColorStop(at,`rgba(24,17,10,${a})`);
    ctx.fillStyle=g;ctx.fillRect(0,0,128,128);texture.needsUpdate=true;
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(1,.86),material);mesh.rotation.order="YXZ";mesh.rotation.x=-Math.PI/2;mesh.renderOrder=2;group.add(mesh);material.opacity=0;
    return mesh;
  })();
  function castShade(dt){
    const p=state.position,on=inside(p)&&!onStairs(p)&&state.avatar?.visible!==false;
    shade.material.opacity=state.avatar?.visible===false?0:THREE.MathUtils.damp(shade.material.opacity,on?1/(1+6*(state.jump?.height||0)):0,on?10:16,dt);
    shade.visible=shade.material.opacity>.01;
    shade.position.copy(v(p[0],p[1],p[2]+.0035));shade.rotation.y=-(state.avatarYaw||0);
  }

  // ---- Third-person camera ---------------------------------------------------------------------------------------------------
  // The core is all straight walls, so the view line is tested against boxes, each a little larger than the wall it stands for.
  const boxes=thick=>{
    const out=[],add=(x0,y0,z0,x1,y1,z1)=>out.push([x0,y0,z0,x1,y1,z1]),low=BOTTOM-1,high=3;
    add(12,3.43,low,17,3.55,high);add(14.05,6.6,low,17,6.72,high);add(16.55,3.43,low,17,6.72,high);add(13.93,4.45,low,14.05,6.72,high);
    add(12.5,3,low,12.65,3.85,high);add(12.5,4.85,low,12.65,5.03,high);
    add(12.6,5.03,low,12.84,5.25,high);add(13.74,5.03,low,14,5.25,high);
    for(const {z} of LEVELS){
      add(12.5,3.5,z-.3,14.05,5.25,z);add(12.65,3.55,z+CEILING,13.93,5.03,z+3);add(13.93,3.55,z+2.25,14.05,4.45,z+3);add(12.5,3.85,z+2.25,12.65,4.85,z+3);add(12.84,5.03,z+2.1,13.74,5.25,z+3);
      if(z>BOTTOM)for(const [r,h] of STEPS)add(r[0],r[1],z+h-(Math.abs(h*2-Math.round(h*2))<1e-6?.18:thick),r[2],r[3],z+h);
    }
    add(14.05,3.55,2.72,16.55,6.6,3);add(14.05,3.5,BOTTOM-.3,16.6,6.6,BOTTOM);add(14.05,4.45,BOTTOM,15.05,6.6,BOTTOM+2.05);
    return out;
  };
  // For the camera a flight is as thick as at its thickest place; for what hides behind it, as thin as at its thinnest.
  const SOLID=boxes(.34),SIGHT=boxes(.17);
  const PARK=(()=>{
    const out=[],add=(x0,y0,z0,x1,y1,z1)=>out.push([x0,y0,BOTTOM+z0,x1,y1,BOTTOM+z1]);
    add(-3,-3,-.4,18,13,0);add(-3,-3,2.655,18,13,3.4);add(-3,-2,0,18,-.76,2.155);add(-3,11.41,0,18,12.6,2.155);add(-1.4,-1,-.2,-.62,12,2.3);
    for(const [a,b,h=0] of [[-1,.6],[2.4,3.85],[4.85,7.72],[8.68,12],[.5,2.5,2.35],[3.8,4.9,2.25],[7.7,8.7,2.11]])add(12.53,a,h,12.65,b,3);
    for(const [x0,y0,x1,y1] of COLUMNS)add(x0,y0,0,x1,y1,2.7);
    add(12.6,-1,0,17,.2,3);add(16.55,-1,0,17,12,3);add(12.6,3.43,0,17,3.6,3);add(12.6,6.55,0,17,6.72,3);add(12.6,10.45,0,17,12,3);
    return out;
  })();
  const MARGIN=.085,offset=new THREE.Vector3(),ray=new THREE.Vector3();
  // How far the camera may be beyond the lift's doorway: anywhere while the doors stand open. When they begin to close it comes
  // through in less than half a second, before the leaves reach the view, and doesn't jump.
  const doorway={spare:0,pace:0};
  // How far the camera can go from a (plan x, y, z) along the unit direction d before it comes too close to something.
  function reach(a,d,far){
    let best=far;
    const test=(b,m=MARGIN)=>{
      let t0=0,t1=best;
      for(let k=0;k<3;k++){
        const lo=b[k]-m,hi=b[k+3]+m;
        if(Math.abs(d[k])<1e-9){if(a[k]<=lo||a[k]>=hi)return;continue;}
        let p=(lo-a[k])/d[k],q=(hi-a[k])/d[k];if(p>q)[p,q]=[q,p];
        t0=Math.max(t0,p);t1=Math.min(t1,q);if(t0>=t1)return;
      }
      if(t0>0)best=t0;
    };
    const door=(...b)=>{const was=best;test(b);if(best<was)best=Math.min(was,best+doorway.spare);};
    const swung=(d,...b)=>{const was=best;test(b);if(best<was)best=Math.min(was,best+(d.spare||0));};      // the same for the doors of the ground floor
    if(inCar()){
      const z=lift.z;
      test([12,5,z-.4,12.752,7,z+3]);test([13.828,5,z-.4,14.5,7,z+3]);test([12,6.488,z-.4,14.5,7,z+3]);test([12,5,z+2.385,14.5,7,z+3]);test([12,5,z-.4,14.5,7,z]);
      test([12.7,5.03,z,12.84,5.25,z+3]);test([13.74,5.03,z,13.9,5.25,z+3]);test([12.7,5.03,z+2.1,13.9,5.25,z+3]);
      if(doorway.spare>0)for(const b of SOLID)if(b[1]<5&&Math.abs(b[2]-a[2])<16)test(b);
      door(12.7,5.07,z,13.9,5.226,z+3);
      return best;
    }
    if(inPark()){
      for(const b of PARK)test(b);if(a[0]<3.5)for(const b of gateSolids())test(b);
      for(const {rect,high} of CARS)test([rect[0],rect[1],BOTTOM,rect[2],rect[3],BOTTOM+high]);
      swung(swings.exit,12.5,3.85,BOTTOM,12.65,4.85,BOTTOM+2.3);swung(swings.watch,12.5,7.7,BOTTOM,12.65,8.7,BOTTOM+2.2);
      return best;
    }
    for(const b of SOLID)test(b);
    door(12.7,5.07,a[2]-3,13.9,5.23,a[2]+3);
    if(doorway.spare>0){const z=lift.z;test([12,5.25,z-.4,12.752,7,z+3]);test([13.828,5.25,z-.4,14.1,7,z+3]);test([12,6.488,z-.4,14.5,7,z+3]);test([12,5.25,z+2.385,14.5,7,z+3]);test([12,5.25,z-.4,14.5,7,z]);}
    if(a[2]<BOTTOM+2.5)swung(swings.exit,12.5,3.85,BOTTOM,12.65,4.85,BOTTOM+2.3);
    if(!open())test([12.4,3.85,a[2]-4,12.65,4.85,a[2]+2]);
    else if(a[2]>BOTTOM+2)test([11.5,4.80,a[2]-2,12.55,4.92,a[2]+1]);      // the open leaf inside the home
    else test([12.55,3.80,a[2]-2,13.55,3.93,a[2]+1]);
    return best;
  }
  // The room in a direction, already a little less where a wall edge is close beside it: a view that swings towards the edge
  // of a door frame comes nearer in time instead of jumping. steep: metres per radian.
  function roomy(from,d,far,steep){
    let best=reach(from,d,far);
    for(let q=.04;q*steep<best&&q<1.5;q+=.04)for(const way of [q,-q]){
      const c=Math.cos(way),n=Math.sin(way),room=reach(from,[d[0]*c-d[1]*n,d[0]*n+d[1]*c,d[2]],far)+q*steep;if(room<best)best=room;
    }
    // And below a door's lintel or a flight that comes down to the view while he climbs.
    const flat=Math.hypot(d[0],d[1]),tilt=Math.atan2(d[2],flat);
    if(flat>1e-6)for(let q=.03;q*steep<best&&tilt+q<1.5;q+=.03){const c=Math.cos(tilt+q)/flat,room=reach(from,[d[0]*c,d[1]*c,Math.sin(tilt+q)],far)+q*steep;if(room<best)best=room;}
    return best;
  }
  const seen={side:null,offset:null,aim:null,age:9,yaw:0,turn:0,head:new THREE.Vector3()},later=new THREE.Vector3();
  // from: where the view was, seen from his head, when he comes in from the home. This camera sets out from there.
  function thirdPerson(dt,head,from=null){
    if(!inside()){seen.offset=seen.aim=null;return false;}
    const enters=from&&!seen.offset,cut=!from;
    if(enters){seen.offset=from.clone();seen.aim=new THREE.Vector3();seen.side=null;seen.age=0;}
    seen.age+=dt;
    const a=[head.x,-head.z,head.y],riding=inCar(),stairs=inStair(),wide=inPark();
    const forward=[Math.sin(state.yaw)*Math.cos(state.pitch),Math.cos(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch)];
    // How far the view reaches beyond the lift's doorway.
    const between=a[1]>5.07-MARGIN&&a[1]<(riding?5.226:5.23)+MARGIN,passed=seen.between&&!between,beyond=()=>{const was=seen.offset.length();doorway.spare=0;return was-reach(a,[seen.offset.x/was,-seen.offset.z/was,seen.offset.y/was],was);};seen.between=between;
    // He comes out from between the leaves: where the view was a moment ago it may stay, until the doors begin to shut.
    if(passed&&!cut&&seen.offset&&lift.doors>.3&&Math.abs(lift.z-state.position[2])<1.5){doorway.spare=Math.max(doorway.spare,beyond());doorway.pace=0;}
    if(lift.open&&lift.doors>=.98&&Math.abs(lift.z-state.position[2])<1.5){doorway.spare=cut?3:Math.min(3,doorway.spare+2.4*dt);doorway.pace=0;}
    else if(cut||!seen.offset)doorway.spare=0;
    // While they open again for him they move away from the view, so it stays.
    else if(doorway.spare>0&&!lift.open){
      if(!doorway.pace){const spare=doorway.spare;doorway.spare=Math.min(spare,beyond());doorway.pace=Math.max(1.6,doorway.spare/.4);}
      doorway.spare=Math.max(0,doorway.spare-doorway.pace*dt);
    }
    // spare: how far the camera may be beyond the door while it stands open; at once nothing when the view is new.
    for(const d of Object.values(swings)){
      if(d.progress>=.95&&d.target>.5){d.spare=cut?3:Math.min(3,(d.spare||0)+2.4*dt);d.pace=0;}
      else if(cut||!seen.offset)d.spare=0;
      else if(d.spare>0){
        if(!d.pace){const was=seen.offset.length(),spare=d.spare,way=[seen.offset.x/was,-seen.offset.z/was,seen.offset.y/was];d.spare=0;const free=reach(a,way,was);d.spare=Math.min(spare,was-free);d.pace=Math.max(1.6,d.spare/.4);}
        d.spare=Math.max(0,d.spare-d.pace*dt);
      }
    }
    const [back,up]=riding?[1.0,.34]:stairs?[2.0,1.0]:wide?[2.35,.30]:[1.3,.34],level=Math.hypot(forward[0],forward[1])||1;
    // Straight behind him if there is room; otherwise from the side that shows most, without jumping between the two.
    let best=null;
    for(const side of riding?[0,-25,25,-50,50,-75,75]:stairs?[0,-20,20,-40,40,-60,60,-80,80,-100,100]:[-14,14,-35,35,-55,55]){
      const turn=side*Math.PI/180,c=Math.cos(turn),s=Math.sin(turn),fx=forward[0]/level,fy=forward[1]/level;
      const raw=[-(fx*c+fy*s)*back,-(fy*c-fx*s)*back,-forward[2]*back+up],length=Math.hypot(...raw),d=raw.map(q=>q/length);
      const far=reach(a,d,Math.min(length,riding?1.05:stairs||wide?2.4:1.45)),score=Math.min(far,riding?.8:stairs?2:wide?2.1:1.15)-Math.abs(side)/90*(stairs?.75:.3)+(side===seen.side?.15:0);
      if(!best||score>best.score)best={side,score,d,far};
    }
    seen.side=best.side;
    // The side he is seen from changes at a walking pace, never at once.
    const goal=best.side*Math.PI/180;seen.angle=cut||enters||seen.angle==null?goal:seen.angle+clamp((goal-seen.angle)*(1-Math.exp(-5*dt)),-1.9*dt,1.9*dt);
    {const c=Math.cos(seen.angle),q=Math.sin(seen.angle),fx=forward[0]/level,fy=forward[1]/level;offset.set(-(fx*c+fy*q)*back,-forward[2]*back+up,(fy*c-fx*q)*back);}
    const most=riding?1.05:stairs||wide?2.4:1.45,full=Math.min(offset.length(),most);ray.copy(offset).normalize();offset.copy(ray).multiplyScalar(roomy(a,[ray.x,-ray.z,ray.y],full,stairs?2.2:1.5));
    seen.turn=!cut&&dt>0?THREE.MathUtils.damp(seen.turn,Math.atan2(Math.sin(state.yaw-seen.yaw),Math.cos(state.yaw-seen.yaw))/dt,30,dt):0;seen.yaw=state.yaw;seen.head.copy(head);
    const pace=Math.min(9,2+14*seen.age);
    if(seen.offset&&!cut){
      later.subVectors(offset,seen.offset);const way=later.length(),step=Math.min(way*(1-Math.exp(-pace*dt)),(3+Math.abs(seen.turn)*most)*dt);
      if(way>1e-6)seen.offset.addScaledVector(later,step/way);
    }else seen.offset=offset.clone();
    const length=Math.max(1e-4,seen.offset.length());ray.copy(seen.offset).divideScalar(length);
    let distance=roomy(a,[ray.x,-ray.z,ray.y],length,stairs?2.2:1.5);
    // The home beyond an open front door has furniture that these boxes don't know.
    if(!riding&&!wide&&a[2]>BOTTOM+2&&open()&&a[0]<14.1&&a[0]+ray.x*distance<12.6)distance=Math.min(distance,Math.max(.12,solidDistance(head,ray,length)-.1));
    // Coming in from the home or the street the view was right a moment ago. What is too far now goes within 0.4 s, not in one picture.
    if(cut)seen.over=0;else if(enters){seen.over=Math.max(0,length-distance);seen.pace=Math.max(1.6,seen.over/.4);}
    if(seen.over>0){distance=Math.min(length,distance+seen.over);seen.over=Math.max(0,seen.over-seen.pace*dt);}
    if(distance<length)seen.offset.setLength(Math.max(distance,.02));
    const wish=riding?86:wide?66:80,fov=cut?wish:THREE.MathUtils.damp(camera.fov,wish,5,dt);if(Math.abs(camera.fov-fov)>.001){camera.fov=fov;camera.updateProjectionMatrix();}
    camera.position.copy(head).addScaledVector(ray,distance);
    if(state.avatar)state.avatar.visible=distance>.45;
    // On the stairs he looks down the flight, so the picture shows the steps in front of him, not only his back.
    const flat=Math.hypot(forward[0],forward[1])||1,look=stairs?v(forward[0]/flat*.6,forward[1]/flat*.6,-.55):new THREE.Vector3();
    seen.aim=seen.offset===offset||!seen.aim?look:seen.aim.lerp(look,1-Math.exp(-6*dt));
    camera.lookAt(distance>.2?head.clone().add(seen.aim):head.clone().add(v(...forward)));
    return true;
  }

  // ---- Every frame ---------------------------------------------------------------------------------------------------------
  function update(dt){
    if(!ready)return;
    const busy=lift.target!=null||lift.doors>0||lift.open||lift.until||lift.calls.size;
    if(busy){
      const riding=inCar();moveLift(dt);
      if(riding){state.position[2]=lift.z;state.cameraGround=lift.z;}
    }
    if(!detailed&&(state.entered!==false||state.ready&&inStreet())&&state.frameCount%20===0&&(inStreet()||inside()&&(state.position[2]<-8.5||lift.target===BOTTOM)))details();
    if(!furnished&&laterFiles.length&&state.entered&&state.frameCount%20===10){
      // Whoever starts on the street has the vehicles and the home on their way first, and needs half a minute to the stairs.
      if(!furnishAfter)furnishAfter=performance.now()+(inStreet()?15000:0);
      if(performance.now()>=furnishAfter)furnish();
    }
    moveSwings(dt);if(ringing>0&&(ringing-=dt)<=0)redraw();
    if(state.frameCount%15===0&&inside()&&!inPark()&&!inCar())for(const l of LEVELS)if(Math.abs(l.z-state.position[2])<3.2)approach(l);
    if(wantsIn!=null&&!(inLobby()&&Math.abs(state.position[2]-wantsIn)<.5))wantsIn=null;
    followHomes();choose();followSun();
    if(group.visible){castShade(dt);if(homeShown&&state.frameCount%20===0)clearHome();}
    sound.follow();
    const shown=!state.menu&&inCar();if(pad.hidden===shown)pad.hidden=!shown;
    // After a change of light the reflections follow, one room a frame, the one he is in first.
    if(group.visible&&stale.length){const now=inCar()?"core-car":inPark()||inStreet()?"core-ground":inStair()?"core-stair":"core",i=Math.max(0,stale.indexOf(now));reflect(stale.splice(i,1)[0]);}
  }
  // What the ground is made of under his feet, for the sound of his steps.
  function surface(p=state.position){
    if(!inside(p))return null;
    if(inCar(p))return "marble";
    if(inPark(p))return p[0]<=GRATE[2]?"steel":p[0]>12.6&&p[1]>5||within(p[0],p[1],WAY)?"stone":"concrete";
    if(inLobby(p)&&within(p[0],p[1],down(p)?[12.72,3.89,13.14,4.81]:[12.7,3.95,13.11,4.75]))return "mat";
    return "marble";
  }
  // The front door item of the home on floor 1, 2 or 3 while that home is loaded, or null. The lobby side of the door follows it.
  function setHome(id,item){
    const level=LEVELS.find(l=>l.id===String(id));if(!level||["4","G"].includes(level.id))throw Error("No such home: "+id);
    if(!item){homes.delete(level.z);return;}
    item.locked=false;item.label||="the front door";
    // While the home was away its door stood shut out here, so it comes back shut, or opens for him now.
    if(homes.get(level.z)!==item){
      item.progress=0;item.target=wantsIn===level.z?1:0;
      if(item.target){sounds.play("door open",{at:[12.6,4.35,level.z+1.1]});notify("The front door is open.",2500);}
    }
    if(wantsIn===level.z)wantsIn=null;
    homes.set(level.z,item);
  }
  // Where the lift goes next, also while its doors are still open: time to get the home there ready.
  const stopAhead=()=>{const z=lift.target??(lift.calls.size?next():null);return z==null?null:levelAt(z).id;};
  const core={load,homeArrived,details,furnish,update,height,blocks,walk,inside,onStairs,place,label,candidate,lights,room,thirdPerson,surface,setHome,requestStop,sounds,levels:LEVELS,levelAt,
    get colliders(){return ready?[...walls(),...groundWalls(CARS.map(q=>q.rect))]:[];},get solids(){return [...SOLID,...PARK];},
    get ride(){return {from:levelAt(lift.from).id,to:lift.target==null?null:levelAt(lift.target).id,next:stopAhead(),moving:lift.target!=null,z:lift.z,speed:lift.v,doors:lift.doors,inside:inCar()};},
    still:()=>inside()&&(inCar()||onStairs()),
    // The front door while the core is still on its way: it opens as soon as everything is there.
    wants(item){
      if(ready||!within(12.59,4.3,item.rect,.06))return false;
      wantsOut=true;notify("Opening the front door. One moment.");
      load().catch(error=>{wantsOut=false;notify("The lobby could not load. Press E to try again. "+error.message,15000);console.error(error);});
      return true;
    },
    key:event=>!event.repeat&&KEYS[event.code]!==undefined&&press(KEYS[event.code]),
    get ready(){return ready;},
    get status(){return {ready,furnished:Boolean(furnished)&&!placed.some(q=>q.wait),visible:group.visible,home:homeShown,inCar:inCar(),place:place(),level:levelAt(state.position[2]).key,car:car.visible,
      lift:{z:lift.z,v:lift.v,doors:lift.doors,open:lift.open,target:lift.target,calls:[...lift.calls]},front:front?{progress:front.progress,target:front.target,locked:front.locked}:null,homes:FLOORS.filter(z=>z<0&&doorOf(z)).map(z=>levelAt(z).id),doors:Object.fromEntries(Object.values(swings).map(d=>[d.key,{progress:d.progress,target:d.target}])),stale:stale.length};}};
  return core;
}
