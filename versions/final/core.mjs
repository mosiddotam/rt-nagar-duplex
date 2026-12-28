// The shared part of the building outside the front door: lobby, lift, building stairs, ground floor.
// Plan coordinates as everywhere in the app: x east, y north, z up, floor 4 at 0, the ground floor at -12.
// createCore() costs nothing until load() is called, and next to nothing while the visitor is at home with the door shut.
import * as THREE from "three";
import {Reflector} from "three/addons/objects/Reflector.js";
import {move} from "./physics.mjs";

const LEVELS=[{key:"4",name:"Floor 4",z:0},{key:"3",name:"Floor 3",z:-3},{key:"2",name:"Floor 2",z:-6},{key:"1",name:"Floor 1",z:-9},{key:"G",name:"Ground floor",z:-12}];
const BOTTOM=-12,STOREY=3,RISER=1/6,CEILING=2.7;
const LOBBY=[12.65,3.55,13.93,5.03],OPENING=[13.93,3.55,14.05,4.45],STAIR=[14.05,3.55,16.55,6.6],CAR=[12.74,5.25,13.84,6.5],DOOR=[12.84,13.74],FRONT=[12.53,3.85,12.65,4.85];
const BOX=[12.65,3.55,16.55,6.6];
const HEAD=1.66,RADIUS=.29,UP=new THREE.Vector3(0,1,0);
export const CORE_PLACES=[
  {label:"Lobby",core:true,position:[13.42,4.05,0],yaw:-.12,pitch:.10},
  {label:"Ground floor",core:true,position:[13.45,4.32,BOTTOM],yaw:-Math.PI/2,pitch:.06}];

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
function walls(typicalHomes=false){
  const all=(rect,z0=BOTTOM-.5,z1=2.7)=>({name:"Core wall",rect,z0,z1}),out=[
    all([12.65,3.43,16.55,3.55]),all([14.05,6.6,16.55,6.72]),all([16.55,3.43,16.75,6.72]),all([13.93,4.45,14.05,6.72]),
    all([12.53,3.43,12.65,3.85],BOTTOM-.5,-.3),all([12.53,4.85,12.65,6.6],BOTTOM-.5,-.3),all(FRONT,BOTTOM-.5,typicalHomes?BOTTOM+CEILING:-.8),
    all([12.65,5.03,DOOR[0],5.25]),all([DOOR[1],5.03,13.93,5.25]),all([12.65,5.25,12.74,6.6]),all([13.84,5.25,13.93,6.6]),all([12.65,6.5,13.93,6.72]),
    {name:"Core guard",rect:[15,3.55,15.05,4.45],z0:-.1,z1:1.2},{name:"Core stair foot",rect:[14.05,4.45,15.05,4.57],z0:BOTTOM-.5,z1:BOTTOM+1.6}];
  for(let top=0;top>BOTTOM;top-=STOREY)for(const [rect,z0,z1] of [[[15,4.4,15.05,5.75],-1,1.2],[[15,5.7,15.6,5.75],-1.5,.2],[[15.55,4.4,15.6,5.75],-2.5,-.3],[[15,4.4,15.6,4.45],-3,-1.3]])
    out.push({name:"Core balustrade",rect,z0:top+z0,z1:top+z1});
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

export function createCore({scene,camera,renderer,state,metadata,doorItems,solidMeshes,roomModels,indianPack,indianMaterials,notify,audio,culling,solidDistance,doorsBlock,typicalHomes=false,url="./indian-pack/core/core.glb"}){
  const group=new THREE.Group();group.name="Shared core";group.visible=false;group.userData.alwaysDraw=true;
  const car=new THREE.Group();car.name="Lift car";group.add(car);
  const lift={z:0,v:0,doors:0,open:false,calls:new Set(),target:null,way:0,rest:0};
  const placed=[],glows=[],environments=new Map(),AIR={};
  let loading=null,ready=false,front=null,wantsOut=false,pendingFront=null,weights=null,stale=[],mirror=null,dummy=null,leaf=null,rooms=null;
  function homeFront(z=state.position[2]){
    const key=levelAt(z).key;
    if(!typicalHomes||key==="4")return front;
    return doorItems.find(item=>item.id===`F${key} entrance_door/entrance_leaf#0`)||null;
  }

  // ---- Where he is ---------------------------------------------------------------------------------------------------
  const inCar=(p=state.position)=>within(p[0],p[1],[12.6,5.12,13.98,6.6])&&Math.abs(p[2]-lift.z)<.8;
  const inLobby=(p=state.position)=>within(p[0],p[1],[12.59,3.5,13.99,5.12]);
  const inStair=(p=state.position)=>p[0]>13.99&&within(p[0],p[1],STAIR,.05);
  // On floor 4 the core begins in the middle of the front door.
  const inside=(p=state.position)=>ready&&p[2]<1.5&&within(p[0],p[1],[12.59,3.5,16.6,6.65]);
  function height(x,y,previous){
    if(!ready||previous>=2||!within(x,y,[12.45,3.5,16.6,6.65]))return null;
    if(x<12.65)return previous<-1.5?levelAt(previous).z:null;
    if(y>5.12&&x<13.99)return Math.abs(previous-lift.z)<1?lift.z:levelAt(previous).z;
    if(x<14.05)return levelAt(previous).z;
    return stairAt(clamp(x,STAIR[0],STAIR[2]),clamp(y,STAIR[1],STAIR[3]),previous);
  }
  // The landing level with the lobby counts as stairs only near its steps.
  const onStairs=(p=state.position)=>ready&&p[2]<1.5&&p[0]>14.05&&within(p[0],p[1],STAIR,.05)&&!(p[1]<4.05&&p[0]<14.7&&Math.abs(p[2]-levelAt(p[2]).z)<.01);
  function place(p=state.position){
    if(!inside(p))return null;
    return inCar(p)?"Lift":p[0]>13.99&&!(p[1]<4.45&&p[0]<15.05&&Math.abs(p[2]-levelAt(p[2]).z)<.01)?"Stairs":"Lobby";
  }
  const label=()=>inside()?(inCar()&&lift.target!=null?"LIFT":levelAt(state.position[2]).name.toUpperCase()+" / "+place()):null;

  // The lift doors are the only thing that moves in his way.
  const gap=()=>.225*smooth(lift.doors)*2;
  const doorAt=z=>Math.abs(z-lift.z)<.05&&lift.target==null?gap():0;
  function blocks(p,radius=RADIUS){
    if(!inside(p)||p[1]+radius<=5.072||p[1]-radius>=5.226||p[0]>14)return false;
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
  const TOP=1.65,PULL=1.15;
  const stopping=()=>lift.v**2/(2*PULL);
  function call(level){
    if(lift.target==null&&Math.abs(lift.z-level.z)<.01){if(!lift.open)sound.door(true);lift.open=true;lift.rest=0;return;}
    if(!lift.calls.has(level.z)){lift.calls.add(level.z);sound.click();redraw();}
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
      if(lift.open&&(inDoorway()||state.menu))lift.rest=0;
      if(lift.open){
        lift.rest+=dt;
        if(lift.rest>(lift.calls.size?.7:inCar()?9:5)+1.1){lift.open=false;sound.door(false);}
      }else if(lift.doors>0&&inDoorway()){lift.open=true;lift.rest=0;sound.door(true);}
      lift.doors=clamp(lift.doors+(lift.open?1:-1)*dt/(lift.open?1.1:1.5),0,1);
      if(lift.doors||lift.open)return;
      const target=next();
      if(target==null){lift.way=0;return;}
      lift.target=target;lift.way=Math.sign(target-lift.z);redraw();sound.hum(true);return;
    }
    // On the way it only ever changes to a nearer stop; the others wait their turn.
    const target=next();
    if(target!=null&&Math.sign(target-lift.z)===lift.way&&Math.abs(target-lift.z)<Math.abs(lift.target-lift.z)-.01)lift.target=target;
    const left=Math.abs(lift.target-lift.z),fastest=Math.min(TOP,Math.sqrt(2*PULL*Math.max(left,0))+.012);
    lift.v=Math.min(fastest,lift.v+PULL*dt);
    const step=Math.min(left,lift.v*dt),before=levelAt(lift.z).key;
    lift.z+=lift.way*step;
    if(left-step<.0015){
      lift.z=lift.target;lift.calls.delete(lift.target);lift.target=null;lift.v=0;lift.open=true;lift.rest=0;
      const more=next();lift.way=more==null?0:Math.sign(more-lift.z);
      sound.hum(false);sound.bell();sound.door(true);redraw();
    }else if(levelAt(lift.z).key!==before)redraw();
  }

  // ---- Sound: made here, only while Sound is on ------------------------------------------------------------------------
  const sound=(()=>{
    let hum=null;
    const heard=()=>state.sound&&group.visible?audio():null;
    const far=()=>Math.max(.12,1-Math.abs(state.position[2]-lift.z)/7);
    function note(ctx,frequency,at,length,level){
      const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+at;
      o.frequency.value=frequency;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+.012);g.gain.exponentialRampToValueAtTime(.0001,t+length);
      o.connect(g);g.connect(ctx.destination);o.start(t);o.stop(t+length);o.onended=()=>{o.disconnect();g.disconnect();};
    }
    let noise=null;
    function rustle(ctx,length,cutoff,level,loop=false){
      if(!noise){noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);const s=noise.getChannelData(0);let p=0;for(let i=0;i<s.length;i++){p=(p+.05*(Math.random()*2-1))/1.05;s[i]=p*3;}}
      const source=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain(),t=ctx.currentTime;
      source.buffer=noise;source.loop=true;filter.type="lowpass";filter.frequency.value=cutoff;source.connect(filter);filter.connect(g);g.connect(ctx.destination);
      g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+.18);source.start();
      if(!loop){g.gain.setValueAtTime(level,t+length-.3);g.gain.linearRampToValueAtTime(0,t+length);source.stop(t+length);}
      source.onended=()=>{source.disconnect();filter.disconnect();g.disconnect();};
      return {source,g};
    }
    const stopHum=()=>{if(!hum)return;const {source,g,ctx}=hum;hum=null;g.gain.cancelScheduledValues(ctx.currentTime);g.gain.setTargetAtTime(0,ctx.currentTime,.12);source.stop(ctx.currentTime+.8);};
    return {
      bell(){const ctx=heard();if(!ctx)return;const k=.05*far();note(ctx,988,0,1.1,k);note(ctx,1976,0,.6,k*.25);note(ctx,784,.28,1.5,k);note(ctx,1568,.28,.7,k*.22);},
      door(opening){const ctx=heard();if(ctx)rustle(ctx,opening?1.1:1.5,520,.16*far());},
      click(){const ctx=heard();if(ctx){note(ctx,1450,0,.05,.03);note(ctx,520,.004,.06,.03);}},
      hum(on){stopHum();if(!on)return;const ctx=heard();if(ctx)hum={ctx,...rustle(ctx,0,170,.0001,true)};},
      follow(){
        if(lift.target!=null&&!hum&&state.sound&&group.visible)this.hum(true);
        if(hum&&!state.sound)stopHum();
        if(hum)hum.g.gain.setTargetAtTime((inCar()?.20:.07*far())*(.35+.65*lift.v/TOP),hum.ctx.currentTime,.1);
      }};
  })();

  // ---- Displays, button lights, and the buttons on the screen ----------------------------------------------------------
  const display=picture(256,104),panel=picture(192,768),pad=document.createElement("nav");
  const ring={on:new THREE.MeshBasicMaterial({color:"#ffd894",toneMapped:false}),off:new THREE.MeshBasicMaterial({color:"#8b6d42"})},callRings=new Map();
  const BUTTONS={"4":1.3,"3":1.215,"2":1.13,"1":1.045,"G":.96};
  pad.id="lift-pad";pad.hidden=true;pad.setAttribute("aria-label","Lift buttons");
  for(const level of LEVELS){
    const button=document.createElement("button");button.textContent=level.key;button.dataset.level=level.key;button.setAttribute("aria-label",level.name);
    button.onclick=()=>{press(level.key);button.blur();};pad.append(button);
  }
  const style=document.createElement("style");
  style.textContent=`#lift-pad{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);display:flex;gap:10px;padding:8px 12px;border-radius:32px;background:#152228b8;border:1px solid #ffffff20}
#lift-pad button{width:46px;height:46px;padding:0;border-radius:50%;background:#1d2d34;color:#f0dfbd;border:1.5px solid #b98a34;font:16px system-ui;touch-action:manipulation}
#lift-pad button:hover:not(:disabled){background:#2a3f48}#lift-pad button[aria-pressed=true]{background:#e6bd7e;color:#15252c}
@media(max-width:650px){#lift-pad{bottom:245px}}`;
  document.head.append(style);document.body.append(pad);
  function redraw(){
    const key=levelAt(lift.z).key,way=lift.target!=null?lift.way:0;
    const show=(ctx,x,y,size)=>{ctx.strokeStyle="#ffe2ad";drawKey(ctx,key,x+(way?size*.42:0),y,size,size*.085);ctx.lineWidth=size*.085;drawArrow(ctx,x-size*.62,y,size*.62,way);};
    display.ctx.fillStyle="#070809";display.ctx.fillRect(0,0,256,104);show(display.ctx,128,52,62);display.texture.needsUpdate=true;
    const {ctx}=panel,scale=768/.5905;ctx.fillStyle="#070809";ctx.fillRect(0,0,192,768);show(ctx,96,384-.215*scale,58);
    for(const [k,z] of Object.entries(BUTTONS)){
      const y=384-(z-1.18)*scale,lit=lift.calls.has(LEVELS.find(l=>l.key===k).z);
      ctx.strokeStyle=lit?"#ffdc9a":"#a5844f";ctx.lineWidth=lit?6:3;ctx.beginPath();ctx.arc(96,y,33,0,7);ctx.stroke();
      ctx.strokeStyle=lit?"#ffe9c2":"#d8bd8b";drawKey(ctx,k,96,y,29,lit?4.4:3.6);
    }
    panel.texture.needsUpdate=true;
    for(const [z,mesh] of callRings)mesh.material=lift.calls.has(z)?ring.on:ring.off;
    for(const button of pad.children)button.setAttribute("aria-pressed",String(lift.calls.has(LEVELS.find(l=>l.key===button.dataset.level).z)));
  }
  function press(key){
    const level=LEVELS.find(l=>l.key===key);
    if(!ready||!level||!inCar()||state.menu)return false;
    call(level);return true;
  }
  const KEYS={Digit4:"4",Digit3:"3",Digit2:"2",Digit1:"1",Digit0:"G",KeyG:"G",Numpad4:"4",Numpad3:"3",Numpad2:"2",Numpad1:"1",Numpad0:"G"};

  // ---- What E does -----------------------------------------------------------------------------------------------------
  // Out here this decides alone, the front door included; at home it returns undefined and the app decides as always.
  // It goes by where he looks, not by the camera, which has to stand well to his side in these small rooms.
  function candidate(){
    if(!inside())return undefined;
    const p=state.position,base=levelAt(p[2]).z,level=levelAt(p[2]),found=[];
    const look=new THREE.Vector3(Math.sin(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch),-Math.cos(state.yaw)*Math.cos(state.pitch)),eye=v(p[0],p[1],p[2]+HEAD*(state.size||1));
    // Right in front of a door its handle or button is far below his eyes. There it only matters that he faces the door.
    const NORTH=p[1]>4.43?look.dot(v(0,1,0)):-1,WEST=p[0]<13.25&&p[1]>3.75&&p[1]<4.95?look.dot(v(-1,0,0)):-1;
    const add=(at,entry,reach=1.55,bonus=0,close=-1)=>{
      const aim=v(...at),distance=Math.hypot(at[0]-p[0],at[1]-p[1]),facing=Math.max(close,look.dot(aim.clone().sub(eye).normalize()));
      if(distance<reach&&facing>.6)found.push({type:"core",item:{},aim,distance,score:distance+32*(1-facing)-bonus,...entry});
    };
    if(inCar()){
      if(lift.target!=null)return {type:"core",score:0,prompt:(lift.way>0?"Going up":"Going down")+" to "+LEVELS.find(l=>l.z===lift.target).name.toLowerCase(),act(){},item:{}};
      // A button he looks straight at is pressed with E; the keys and the buttons on the screen always work.
      let best=null,most=.992;
      for(const [key,z] of Object.entries(BUTTONS)){const c=look.dot(v(13.822,5.475,lift.z+z).sub(eye).normalize());if(c>most){most=c;best=key;}}
      if(best)return {type:"core",score:0,prompt:"E  "+LEVELS.find(l=>l.key===best).name,act:()=>press(best),item:{}};
      const keys="Press 4, 3, 2, 1 or G to choose a floor";
      return {type:"core",score:0,prompt:lift.doors<.5&&!lift.open?"E  Open the doors · "+keys:keys,act:()=>call(levelAt(lift.z)),item:{}};
    }
    if(inLobby()&&Math.abs(p[2]-base)<.05){
      const here=Math.abs(lift.z-base)<.05&&lift.target==null&&lift.doors>.3&&lift.open;
      const waiting=lift.calls.has(base);
      if(!here)for(const [at,bonus] of [[[13.862,5.02,base+1.06],.05],[[13.29,5.02,base+1.25],0]])
        add(at,waiting?{prompt:"The lift is on its way",act(){}}:{prompt:"E  Call the lift",act:()=>call(level)},1.7,bonus,NORTH);
      if(base===BOTTOM)add([12.6,4.35,base+1.3],{prompt:"Parking, not part of this tour",act:()=>notify("Parking, not part of this tour.")},1.7,.35,WEST);
      else if(base<0&&!typicalHomes)add([12.62,4.35,base+1.25],{prompt:"The neighbours' door is locked",act:()=>notify("The neighbours' door is locked.")},1.5,0,WEST);
      // Open, the door stands inside the home: he can close it by looking at it or through the doorway.
      else {
        const entrance=homeFront(base);
        if(entrance)for(const at of open(base)?[[12.6,4.35,base+1.2],[12.05,4.85,base+1.2]]:[[12.6,4.35,base+1.2]])add(at,{type:"door",item:entrance},1.9,0,WEST);
        else add([12.62,4.35,base+1.25],{prompt:"This apartment is not loaded yet",act:()=>notify("This apartment is not loaded yet.")},1.5,0,WEST);
      }
    }
    return found.sort((a,b)=>a.score-b.score)[0]||null;
  }

  // ---- The model -------------------------------------------------------------------------------------------------------
  const materialRoom=name=>/^core_stair/.test(name)?"core-stair":null;
  async function load(){
    return loading??=build().catch(error=>{loading=null;throw error;});
  }
  async function build(){
    const file=await indianPack.loader.loadAsync(url);
    Object.assign(AIR,file.scene.userData.air);
    const lit=new Set();
    file.scene.traverse(object=>{
      if(!object.isMesh)return;
      let owner=object;while(owner&&!owner.userData.light)owner=owner.parent;
      const {room,light}=owner.userData,key=materialRoom(owner.userData.name||owner.name)||room;
      lit.add(key);
      const convert=source=>{
        const material=indianMaterials.vertex(source,key,light);
        // Brass and mirror-like stone take all their light from the reflections, and these are taken at one place only.
        material.envMapIntensity=/metal/.test(material.name)?1.6:key==="core-car"&&/teak/.test(material.name)?.5:1;
        // The plaster's picture has a faint cloud in it. On these tall, evenly lit walls that looks like stains, so they get
        // its plain average colour and keep only its fine surface.
        if(material.name==="IND plaster"&&key!=="core-ground"&&material.map){
          material.map=material.roughnessMap=material.metalnessMap=material.aoMap=null;material.color.multiplyScalar(.923);material.roughness=.46;material.metalness=0;
        }
        if(!material.userData.coreGlow&&/glow|backlight|street wall/i.test(material.name)){material.userData.coreGlow=material.emissiveIntensity||1;glows.push(material);}
        return material;
      };
      object.material=Array.isArray(object.material)?object.material.map(convert):convert(object.material);
    });
    rooms=[...lit];
    const parts=new Map([...file.scene.children].map(object=>[object.userData.name||object.name,object]));
    for(const [name,object] of parts)for(const at of object.userData.at){
      const copy=object.userData.at.length>1?object.clone():object;
      if(at==="car"){car.add(copy);if(object.userData.moving)placed.push({name,object:copy,rest:copy.position.x,open:object.userData.open_m,car:true,fast:/_fast$/.test(name)});}
      else{
        copy.position.y+=at;group.add(copy);
        placed.push({name,object:copy,at,kind:name.replace(/_(left|right)_(slow|fast)$|_[1-4G]$/,""),rest:copy.position.x,open:object.userData.open_m,
          fast:/_fast$/.test(name),bare:/^core_(lobby|stair)/.test(name)?copy.children.filter(part=>part.isMesh&&!/plaster|marble/.test(list(part.material)[0].name)):null});
      }
    }
    // Displays over the doors, the lit parts of the button panel, and the rings round the call buttons.
    const over=new THREE.PlaneGeometry(.202,.084);
    for(const {z} of LEVELS){
      const screen=new THREE.Mesh(over,display.material);screen.position.copy(v(13.29,5.03-.0118,z+2.285));group.add(screen);
      const light=new THREE.Mesh(ringShape,ring.off);light.position.copy(v(13.862,5.03-.0101,z+1.06));group.add(light);callRings.set(z,light);
      placed.push({object:screen,at:z,kind:"core_lobby"},{object:light,at:z,kind:"core_lobby"});
    }
    const screen=new THREE.Mesh(over,display.material);screen.position.copy(v(13.29,5.25+.0118,2.252));screen.rotation.y=Math.PI;car.add(screen);
    const face=new THREE.Mesh(new THREE.PlaneGeometry(.1405,.5905),panel.material);face.position.copy(v(13.828-.0050,5.475,1.18));face.rotation.y=-Math.PI/2;car.add(face);
    leaf=parts.get("core_front_leaf");addMirror(parts.get("core_car_mirror"));
    clearHome();
    scene.add(group);redraw();
    front=doorItems.find(item=>item.floor==="F4"&&item.kind==="door"&&within(12.59,4.3,item.rect,.06));
    if(!front)throw Error("The front door is missing");
    front.locked=false;front.label="the front door";
    metadata.colliders=metadata.colliders.flatMap(c=>c.z0>1.5||!typicalHomes&&c.z1<-.5?[c]:without(c.rect,BOX).map(rect=>({...c,rect}))).concat(walls(typicalHomes));
    hookRendering();
    ready=true;lights();
    group.visible=true;for(const room of rooms)reflect(room);
    // Every material once in front of the camera, so that opening the door never waits for the graphics card.
    const shown=placed.map(q=>q.object.visible);for(const q of placed)q.object.visible=true;
    await renderer.compileAsync(group,camera,scene);
    placed.forEach((q,i)=>{q.object.visible=shown[i];});group.visible=false;
    if(wantsOut){wantsOut=false;(pendingFront||front).target=1;pendingFront=null;notify("The front door is open.",2500);}
    return core;
  }
  const ringShape=new THREE.RingGeometry(.0185,.0222,40);

  // Takes the old, closed core out of the home: its lift and stair doors, and whatever a floor 4 room draws in here. Some of
  // it belongs to neighbouring rooms, and rooms can arrive after the core, so each mesh is looked at once, when it is there.
  const looked=new WeakSet(),point=new THREE.Vector3(),around=new THREE.Box3();
  function clearHome(){
    const covered=floor=>floor==="F4"||typicalHomes&&/^F[1-3]$/.test(floor);
    for(const item of [...doorItems])if(covered(item.floor)&&within((item.rect[0]+item.rect[2])/2,(item.rect[1]+item.rect[3])/2,[12.7,3.6,16.5,6.55])){
      doorItems.splice(doorItems.indexOf(item),1);item.object.visible=false;
      item.object.traverse(part=>{const i=solidMeshes.indexOf(part);if(i>=0)solidMeshes.splice(i,1);});
    }
    for(const [id,{definition,model}] of roomModels)if(covered(definition.floor)){
      // The moulding of the front door stands on the lobby's wall. It belongs to the living room and stays.
      const base=(Number(definition.floor.slice(1))-4)*STOREY;
      const west=id.endsWith("-shell")?BOX[0]-.006:BOX[0]+.12,e=.006;
      const inBox=p=>p.x>west&&p.x<BOX[2]+e&&-p.z>BOX[1]-e&&-p.z<BOX[3]+e&&p.y>base-.35&&p.y<base+2.95;
      model.traverse(object=>{
        if(!object.isMesh||object.isInstancedMesh||object.isSkinnedMesh||object.isReflector||!object.geometry||looked.has(object))return;
        looked.add(object);object.updateWorldMatrix(true,false);
        const {geometry}=object;if(!geometry.boundingBox)geometry.computeBoundingBox();
        around.copy(geometry.boundingBox).applyMatrix4(object.matrixWorld);
        if(around.max.x<west||around.min.x>BOX[2]||-around.min.z<BOX[1]||-around.max.z>BOX[3])return;
        const {position}=geometry.attributes,index=geometry.index,count=index?index.count:position.count,hit=new Uint8Array(position.count);
        let any=false;
        for(let i=0;i<position.count;i++)if(inBox(point.fromBufferAttribute(position,i).applyMatrix4(object.matrixWorld))){hit[i]=1;any=true;}
        if(!any)return;
        const at=i=>index?index.getX(i):i,groups=geometry.groups.length?geometry.groups:[{start:0,count,materialIndex:0}],kept=[],sizes=[];
        for(const g of groups){const start=kept.length;for(let i=g.start;i<Math.min(g.start+g.count,count);i+=3)if(!(hit[at(i)]&&hit[at(i+1)]&&hit[at(i+2)]))kept.push(at(i),at(i+1),at(i+2));sizes.push([start,kept.length-start,g.materialIndex]);}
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
      if(typicalHomes)for(const {definition,model} of roomModels.values())if(model?.visible&&(definition.floor!==`F${levelAt(lift.z).key}`||!open(lift.z)))aside.push({object:model});
      for(const q of placed)if(q.bare&&q.object.visible&&/stair/.test(q.kind))aside.push(...q.bare.map(object=>({object})));
      for(const q of aside)q.object.visible=false;
      if(state.avatar)state.avatar.visible=true;
      try{update.call(this,gl,world,view,...rest);}finally{if(state.avatar)state.avatar.visible=shown;for(const q of aside)q.object.visible=true;}
    };
  }

  // ---- What is drawn -----------------------------------------------------------------------------------------------------
  // At home with the front door shut: nothing of this. Out here with the door shut: nothing of the home.
  const open=(z=state.position[2])=>{const door=homeFront(z);return door&&(door.progress>1e-4||door.target>.5);};
  let homeShown=true;
  function choose(){
    const p=state.position,here=inside();
    if(!here&&!(open()&&p[2]<1.5)){group.visible=false;homeShown=true;return;}
    group.visible=true;homeShown=!here||open()&&(typicalHomes?Math.abs(p[2]-levelAt(p[2]).z)<2.3:p[2]>-2.3);
    const at=levelAt(p[2]).z,riding=inCar(),shut=riding&&lift.doors===0,stair=here&&!riding&&p[0]>13.9;
    // From a landing the storeys further down are seen only through the well. If that is not in the picture, they are left out.
    const deep=z=>at-z>3.1&&!wellInView(z);
    const inSight=stair?LEVELS.filter(l=>Math.abs(l.z-p[2])<3.2&&(Math.abs(l.z-at)<.1&&Math.abs(p[2]-at)<.6||seesInto(l.z))).map(l=>l.z):[];
    for(const q of placed){
      if(q.car)continue;
      const d=q.at-p[2],lobby=stair?Math.abs(d)<3.2:Math.abs(q.at-at)<.1;
      q.object.visible=!shut&&(/^core_stair(_high)?$/.test(q.kind)?stair&&camera.position.x>14.05&&!deep(q.at)||q.at-at<6.1&&q.at-at>-.1:
        q.kind==="core_stair_top"?p[2]>-3.2||stair&&camera.position.x>14.05:q.kind==="core_stair_ground"?p[2]<-8.5||p[2]<-5.5&&stair&&!deep(BOTTOM):
        q.kind==="core_parking"||q.kind==="core_parked_cars"||q.kind==="core_street_edge"||q.kind==="core_exit_door"?p[2]<-9.6:lobby);
      // A lobby on another floor whose doorway is behind a landing or a flight keeps only its bare walls and floor.
      if(stair&&q.object.visible&&/^core_(lobby|number|landing|neighbour|front)/.test(q.kind)){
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
    leaf.quaternion.setFromAxisAngle(UP,front.angle*front.progress);
    for(const q of placed)if(q.car){q.object.position.x=q.rest+q.open*smooth(lift.doors);q.object.visible=!(q.fast&&lift.doors===1);}
  }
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
  function hookRendering(){
    const before=scene.onBeforeRender,after=scene.onAfterRender;
    const hide=object=>{if(object.visible){object.visible=false;hidden.push(object);}};
    const restore=()=>{for(const object of hidden)object.visible=true;hidden.length=0;};
    const pause=()=>{paused=culling?.();if(paused?.enabled)paused.enabled=false;else paused=null;};
    // From out here the home is seen only through the front door, whatever the height of the eye.
    const rooms=culling?.(),start=rooms?.plan.cells.findIndex(cell=>cell.name==="F4 Core lobby");
    scene.onBeforeRender=function(gl,world,view,...rest){
      if(depth++===0){
        restore();
        // A reflection of a room of the home never needs the core, one of the core never needs the home.
        if(probing||view===camera&&!homeShown){
          for(const object of scene.children)if(object!==group&&!isSky(object)&&(probing||object!==state.avatar))hide(object);
          // With the home gone there is nothing left for its culling to do, and it would take the sky away.
          pause();
        }else if(view!==camera)hide(group);
        else if(!(start>0)&&inside())pause();      // a plan without a lobby: the culling can't tell what is seen from here
      }
      before.call(this,gl,world,view,...rest);
    };
    scene.onAfterRender=function(gl,world,view,...rest){
      after.call(this,gl,world,view,...rest);
      if(--depth<=0){depth=0;restore();if(paused){paused.enabled=true;paused=null;}}
    };
    if(rooms&&start>0){
      const at=rooms.plan.at;
      rooms.plan.at=function(x,y,z,near){return near&&ready&&z<2.8&&within(x,y,[12.66,3.5,16.6,6.65])?start:at.call(this,x,y,z,near);};
    }
  }

  // ---- Light ---------------------------------------------------------------------------------------------------------------
  // Same groups and colours as the home: daylight, the lamps outside, the lamps in the lift, the lamps of the parking.
  const LIGHT={day:{sky:[1,.98,.95,.95],lobby:.74,car:.78,parking:.45,glow:.85,street:0},
    evening:{sky:[.52,.62,.95,.13],lobby:.68,car:.70,parking:.95,glow:.9,street:1.1},
    night:{sky:[.36,.5,.95,.035],lobby:.36,car:.46,parking:.62,glow:.6,street:.8}};
  let shownPreset=null;
  function lights(){
    if(!ready||shownPreset===state.preset)return;
    shownPreset=state.preset;
    const l=LIGHT[state.preset]||LIGHT.evening,[r,g,b,k]=l.sky,white=q=>new THREE.Color(q,q,q);
    weights=[new THREE.Color(r*k,g*k,b*k),white(l.lobby),white(l.car),white(l.parking)];
    for(const room of rooms)indianMaterials.setWeights(room,weights);
    for(const material of glows)material.emissiveIntensity=/street wall/i.test(material.name)?l.street:/backlight/i.test(material.name)?material.userData.coreGlow*(l.street?1:0):material.userData.coreGlow*l.glow;
    stale=[...rooms];
  }
  const PROBE={core:[13.29,4.25,-6+1.35],"core-stair":[14.6,4.6,-3-.1+1.35],"core-car":[13.29,5.85,1.35],"core-ground":[11.2,4.35,BOTTOM+1.3]};
  let maker=null;
  function reflect(room){
    const at=PROBE[room];if(!at)return;
    const cube=new THREE.WebGLCubeRenderTarget(128,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter});
    const view=new THREE.CubeCamera(.05,120,cube),inTheCar=room==="core-car",shown=placed.map(q=>q.object.visible),carShown=car.visible,groupShown=group.visible,z=car.position.y;
    view.position.copy(v(at[0],at[1],at[2]));group.visible=true;car.visible=inTheCar;car.position.y=inTheCar?0:lift.z;
    for(const q of placed)if(!q.car)q.object.visible=!inTheCar&&(room==="core-ground"?q.at===BOTTOM&&!/exit_door|stair/.test(q.kind):/stair(_high|_top)?$/.test(q.kind)?true:q.at===levelAt(at[2]-1.35).z);
    mirror.visible=false;dummy.visible=true;for(const q of placed)if(q.open!==undefined)q.object.position.x=q.rest;
    const all=[...indianMaterials.materials].filter(([key])=>key.startsWith(room+"|")).map(([,m])=>m);
    maker??=new THREE.PMREMGenerator(renderer);
    // Twice: the second time brass and glass already reflect something, so that brass seen in brass is not black.
    let target=null;
    for(const turn of [0,1]){
      for(const m of all){m.envMap=target?.texture??null;m.needsUpdate=true;}
      probing=room;
      try{view.update(renderer,scene);}finally{probing=null;}
      target?.dispose();target=maker.fromCubemap(cube.texture);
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
    else if(p[0]<13.95)entries=[[p[2]<BOTTOM+.5?"ground":"lobby",1]];
    else{
      key="core-stair";const top=Math.ceil((p[2]-1e-3)/STOREY)*STOREY,local=p[2]-top;
      entries=["landing","west","north","half","east","south"].map(name=>{const a=AIR[name].at,h=[0,-.4,-1,-1.5,-2.1,-2.5][["landing","west","north","half","east","south"].indexOf(name)];
        const d=Math.min(Math.abs(local-h),Math.abs(local-h+STOREY),Math.abs(local-h-STOREY));return [name,1/(.05+(p[0]-a[0])**2+(p[1]-a[1])**2+d*d)**2];});
    }
    return {definition:{id:"core",floor:"F4",room:"Core lobby",irradiance:mix(entries)},environment:environments.get(key)?.texture,weights};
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
    const p=state.position,on=inside(p)&&!onStairs(p);
    shade.material.opacity=THREE.MathUtils.damp(shade.material.opacity,on?1/(1+6*(state.jump?.height||0)):0,on?10:16,dt);
    shade.visible=shade.material.opacity>.01;
    shade.position.copy(v(p[0],p[1],p[2]+.0035));shade.rotation.y=-(state.avatarYaw||0);
  }

  // ---- Third-person camera ---------------------------------------------------------------------------------------------------
  // The core is all straight walls, so the view line is tested against boxes, each a little larger than the wall it stands for.
  const boxes=thick=>{
    const out=[],add=(x0,y0,z0,x1,y1,z1)=>out.push([x0,y0,z0,x1,y1,z1]),low=BOTTOM-1,high=3;
    add(12,3,low,17,3.55,high);add(14.05,6.6,low,17,7,high);add(16.55,3,low,17,7,high);add(13.93,4.45,low,14.05,7,high);
    add(12.5,3,low,12.65,3.85,high);add(12.5,4.85,low,12.65,5.03,high);
    add(12.6,5.03,low,12.84,5.25,high);add(13.74,5.03,low,14,5.25,high);
    for(const {z} of LEVELS){
      add(12.5,3.5,z-.3,14.05,5.25,z);add(12.65,3.55,z+CEILING,13.93,5.03,z+3);add(13.93,3.55,z+2.25,14.05,4.45,z+3);add(12.5,3.85,z+2.25,12.65,4.85,z+3);add(12.84,5.03,z+2.1,13.74,5.25,z+3);
      if(z<0)add(12.5,3.85,z,12.65,4.85,z+2.25);
      if(z>BOTTOM)for(const [r,h] of STEPS)add(r[0],r[1],z+h-(Math.abs(h*2-Math.round(h*2))<1e-6?.18:thick),r[2],r[3],z+h);
    }
    add(14.05,3.55,2.72,16.55,6.6,3);add(14.05,3.5,BOTTOM-.3,16.6,6.6,BOTTOM);add(14.05,4.45,BOTTOM,15.05,6.6,BOTTOM+2.05);
    return out;
  };
  // For the camera a flight is as thick as at its thickest place; for what hides behind it, as thin as at its thinnest.
  const SOLID=boxes(.34),SIGHT=boxes(.17);
  const MARGIN=.085,offset=new THREE.Vector3(),ray=new THREE.Vector3();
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
    if(inCar()){
      const z=lift.z;
      test([12,5,z-.4,12.752,7,z+3]);test([13.828,5,z-.4,14.5,7,z+3]);test([12,6.488,z-.4,14.5,7,z+3]);test([12,5,z+2.385,14.5,7,z+3]);test([12,5,z-.4,14.5,7,z]);
      test([12.7,5.03,z,12.84,5.25,z+3]);test([13.74,5.03,z,13.9,5.25,z+3]);test([12.7,5.03,z+2.1,13.9,5.25,z+3]);
      if(lift.doors<.98)test([12.7,5.07,z,13.9,5.226,z+3]);else for(const b of SOLID)if(b[1]<5&&Math.abs(b[2]-a[2])<16)test(b);
      return best;
    }
    for(const b of SOLID)test(b);
    if(lift.doors<.98||Math.abs(lift.z-a[2])>3)test([12.7,5.07,a[2]-3,13.9,5.23,a[2]+3]);else{const z=lift.z;test([12,5.25,z-.4,12.752,7,z+3]);test([13.828,5.25,z-.4,14.1,7,z+3]);test([12,6.488,z-.4,14.5,7,z+3]);test([12,5.25,z+2.385,14.5,7,z+3]);test([12,5.25,z-.4,14.5,7,z]);}
    if(!open()||a[2]<-.5)test([12.4,3.85,a[2]-4,12.65,4.85,a[2]+2]);
    return best;
  }
  const seen={side:null,offset:null,aim:null,age:9,yaw:0,turn:0,head:new THREE.Vector3()},later=new THREE.Vector3();
  // from: where the view was, seen from his head, when he comes in from the home. This camera sets out from there.
  function thirdPerson(dt,head,from=null){
    if(!inside()){seen.offset=seen.aim=null;return false;}
    const enters=from&&!seen.offset,cut=!from;
    if(enters){seen.offset=from.clone();seen.aim=new THREE.Vector3();seen.side=null;seen.age=0;}
    seen.age+=dt;
    const a=[head.x,-head.z,head.y],riding=inCar(),stairs=inStair();
    const forward=[Math.sin(state.yaw)*Math.cos(state.pitch),Math.cos(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch)];
    const [back,up]=riding?[1.0,.34]:stairs?[2.0,1.0]:[1.3,.34],level=Math.hypot(forward[0],forward[1])||1;
    // Straight behind him if there is room; otherwise from the side that shows most, without jumping between the two.
    let best=null;
    for(const side of riding?[0,-25,25,-50,50,-75,75]:stairs?[0,-20,20,-40,40,-60,60,-80,80,-100,100]:[-14,14,-35,35,-55,55]){
      const turn=side*Math.PI/180,c=Math.cos(turn),s=Math.sin(turn),fx=forward[0]/level,fy=forward[1]/level;
      const raw=[-(fx*c+fy*s)*back,-(fy*c-fx*s)*back,-forward[2]*back+up],length=Math.hypot(...raw),d=raw.map(q=>q/length);
      const far=reach(a,d,Math.min(length,riding?1.05:stairs?2.4:1.45)),score=Math.min(far,riding?.8:stairs?2:1.15)-Math.abs(side)/90*(stairs?.75:.3)+(side===seen.side?.15:0);
      if(!best||score>best.score)best={side,score,d,far};
    }
    seen.side=best.side;
    offset.set(best.d[0],best.d[2],-best.d[1]).multiplyScalar(best.far);
    const was=seen.offset?.length(),pace=Math.min(9,2+14*seen.age);
    seen.offset=seen.offset?seen.offset.lerp(offset,1-Math.exp(-pace*dt)):offset.clone();
    const length=Math.max(1e-4,seen.offset.length());ray.copy(seen.offset).divideScalar(length);
    let distance=reach(a,[ray.x,-ray.z,ray.y],length);
    // A wall edge that the view will swing behind in the next moments: it already comes closer, and is there in time.
    const walked=later.subVectors(head,seen.head).divideScalar(dt||1),walks=walked.length()<4?[walked.x,-walked.z]:[0,0];
    seen.turn=!cut&&dt>0?THREE.MathUtils.damp(seen.turn,Math.atan2(Math.sin(state.yaw-seen.yaw),Math.cos(state.yaw-seen.yaw))/dt,30,dt):0;seen.yaw=state.yaw;seen.head.copy(head);
    if(was&&!cut&&!riding&&dt>0){
      let hurry=0,least=Infinity;
      for(const t of [.05,.1,.16,.23,.31,.4]){
        later.copy(offset).applyAxisAngle(THREE.Object3D.DEFAULT_UP,-seen.turn*.5*(1-Math.exp(-t/.5)));later.lerpVectors(seen.offset,later,1-Math.exp(-pace*t));
        const size=Math.max(1e-4,later.length()),room=reach([a[0]+walks[0]*t,a[1]+walks[1]*t,a[2]],[later.x/size,-later.z/size,later.y/size],size);
        if(room>size-.001)continue;
        const stop=Math.max(.55,room),haste=(was-stop)/t;hurry=Math.max(hurry,haste);if(haste>1.5)least=Math.min(least,stop);
      }
      if(hurry>1.5)distance=Math.min(distance,Math.max(least,was-hurry*dt));
    }
    if(!riding&&open()&&a[2]>-.5&&a[0]<14.1)distance=Math.min(distance,Math.max(.12,solidDistance(head,ray,length)-.1));
    if(distance<length)seen.offset.setLength(Math.max(distance,.02));
    const fov=cut?riding?86:80:THREE.MathUtils.damp(camera.fov,riding?86:80,5,dt);if(Math.abs(camera.fov-fov)>.001){camera.fov=fov;camera.updateProjectionMatrix();}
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
    const busy=lift.target!=null||lift.doors>0||lift.open||lift.calls.size;
    if(busy){
      const riding=inCar();moveLift(dt);
      if(riding){state.position[2]=lift.z;state.cameraGround=lift.z;}
    }
    choose();
    if(group.visible){castShade(dt);if(homeShown&&state.frameCount%20===0)clearHome();}
    sound.follow();
    const shown=!state.menu&&inCar();if(pad.hidden===shown)pad.hidden=!shown;
    // After a change of light the reflections follow, one room a frame, the one he is in first.
    if(group.visible&&stale.length){const now=inCar()?"core-car":inStair()?"core-stair":"core",i=Math.max(0,stale.indexOf(now));reflect(stale.splice(i,1)[0]);}
  }
  const core={load,update,height,blocks,walk,inside,onStairs,place,label,candidate,lights,room,thirdPerson,
    still:()=>inside()&&(inCar()||onStairs()),
    // The front door while the core is still on its way: it opens as soon as everything is there.
    wants(item){
      if(ready||!within(12.59,4.3,item.rect,.06))return false;
      wantsOut=true;pendingFront=item;notify("Opening the front door. One moment.");
      load().catch(error=>{wantsOut=false;pendingFront=null;notify("The lobby could not load. Press E to try again. "+error.message,15000);console.error(error);});
      return true;
    },
    key:event=>!event.repeat&&KEYS[event.code]!==undefined&&press(KEYS[event.code]),
    get ready(){return ready;},
    get status(){return {ready,visible:group.visible,home:homeShown,inCar:inCar(),place:place(),level:levelAt(state.position[2]).key,car:car.visible,
      lift:{z:lift.z,v:lift.v,doors:lift.doors,open:lift.open,target:lift.target,calls:[...lift.calls]},front:front?{progress:front.progress,target:front.target,locked:front.locked}:null,stale:stale.length};}};
  return core;
}
