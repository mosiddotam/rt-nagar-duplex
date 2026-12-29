// The utility balcony: the dishwasher's rack that follows its door, the washer-dryer and the clothes rail on its lift.
import * as THREE from "three";
import {circleRect} from "./physics.mjs";
import {ease} from "./recliner.mjs";
import {floorZ} from "./storeys.mjs";

const V=(x,y,z)=>new THREE.Vector3(x,z,-y),clamp=THREE.MathUtils.clamp;
const WASH=44,DRY=52; // turns a minute
const LIFT={top:.19,gain:.25}; // the whole way in about 6 seconds, gathering speed and settling

export function createUtility({doorItems,nodeOf,state,audio,notify,radius}) {
  const itemOf=id=>doorItems.find(item=>item.node===id),of=kind=>doorItems.filter(item=>item.kind===kind);
  const sound=createDrumSound({audio,state}),spin=new THREE.Quaternion(),shear=new THREE.Matrix4();
  let lifting=0;

  // ---- Dishwasher: the rack comes out once the door is down, and is in again before the door goes up.
  const rackOf=item=>item.rackAt||={node:nodeOf(item.rack),from:nodeOf(item.rack).position.clone(),at:0,v:0,target:0};
  const holds=item=>Boolean(item.rack)&&item.target<.5&&rackOf(item).at>.004;
  function rack(item,dt){
    const tray=rackOf(item);tray.target=item.target>.5&&item.progress>.97?1:0;
    if(tray.at===tray.target)return;
    ease(tray,dt,1.5,4);tray.node.position.copy(tray.from).addScaledVector(V(...item.slide),tray.at);
  }

  // ---- Washer-dryer: a wash and a dry cycle in turn. A wash turns one way, rests and turns back; drying keeps on.
  const closed=item=>{const door=itemOf(item.door);return door.target<.5&&door.progress<.005;};
  function machine(item,dt){
    const on=item.target>.5;
    if(on&&!item.on){item.dry=Boolean(item.dryNext);item.dryNext=!item.dry;item.clock=0;}
    if(!on&&item.on)item.done=true;
    item.on=on;item.progress=Number(on);
    if(!closed(item))item.done=false;
    const cycle=(item.clock=(item.clock||0)+dt)%9.4,want=!on?0:item.dry?DRY:cycle<3.8?WASH:cycle>4.7&&cycle<8.5?-WASH:0;
    item.speed=(item.speed||0)+clamp(want-(item.speed||0),-WASH*dt/.9,WASH*dt/.9);
    if(item.speed){
      item.turned=((item.turned||0)+item.speed/60*Math.PI*2*dt)%(Math.PI*2);
      item.object.quaternion.copy(item.rest).premultiply(spin.setFromAxisAngle(V(...item.axis),item.turned));
    }
    nodeOf(item.shows.wash).visible=on&&!item.dry;nodeOf(item.shows.dry).visible=on&&item.dry;
    item.label=on?item.dry?"the dry cycle":"the wash":item.dryNext?"a dry cycle":"a wash";
    const [x,y]=item.panel,far=Math.hypot(state.position[0]-x,state.position[1]-y,state.position[2]-floorZ(item.floor));
    sound(on||item.speed?clamp(1-(far-1)/5,0,1)**2:0,Math.abs(item.speed)/DRY,item.turned||0,item.dry);
  }

  // ---- Clothes rail: rails and clothes are one part. It never comes down on someone who stands under it.
  const height=(item,at)=>item.pivot[2]-item.drop*at;
  function rail(item,dt){
    const lift=item.lift||={at:0,v:0,target:0,cords:nodeOf(item.cords),sway:0,rate:0,clock:0,across:item.rect[2]-item.rect[0]<item.rect[3]-item.rect[1]};
    const [x,y,z]=state.position,under=Math.abs(z-floorZ(item.floor))<1.5&&circleRect(x,y,item.rect,radius);
    lift.target=item.target;
    if(item.target>.5&&lift.at===0&&under){
      if(!item.waits){item.waits=true;notify("Step back a little and the clothes rail comes down.");}
      lift.target=0;
    }else item.waits=false;
    const before=lift.at;ease(lift,dt,LIFT.top,LIFT.gain);
    const moving=Math.abs(lift.v)/LIFT.top;lifting=Math.max(lifting,moving);
    item.progress=lift.at;item.solid=lift.at>0;
    // The clothes swing a little while they travel and hang still again soon after.
    lift.clock+=dt;
    lift.rate+=(-22*lift.sway-1.5*lift.rate+moving*(.42*Math.sin(lift.clock*4.1)+.2*Math.sin(lift.clock*2.3)))*dt;lift.sway+=lift.rate*dt;
    if(before===lift.at&&Math.abs(lift.sway)+Math.abs(lift.rate)<1e-4){if(!lift.sway)return;lift.sway=lift.rate=0;}
    const {object}=item,lean=lift.sway;
    object.position.copy(item.origin);object.position.y-=item.drop*lift.at;
    object.matrixAutoUpdate=false;
    object.matrix.makeRotationFromQuaternion(item.rest).premultiply(shear.set(1,lift.across?-lean:lean*.3,0,0, 0,1,0,0, 0,lift.across?lean*.3:-lean,1,0, 0,0,0,1)).setPosition(object.position);
    object.matrixWorldNeedsUpdate=true;
    lift.cords.scale.y=THREE.MathUtils.lerp(item.cord[0],item.cord[1],lift.at);
  }

  return {
    holds,
    // Returns whether it has moved this part.
    moves(item,dt){
      if(item.kind==="washer")machine(item,dt);
      else if(item.kind==="rail")rail(item,dt);
      else return false;
      return true;
    },
    aim(item,camera){
      if(item.kind==="washer")return V(...item.panel);
      if(item.kind!=="rail")return null;
      // The rail hangs above him: looking at the clothes or straight ahead at their place both count.
      const [a,b,c,d]=item.rect,base=floorZ(item.floor),ahead=camera.getWorldDirection(new THREE.Vector3());
      const spots=[1.45,height(item,item.progress)-base-.35].map(h=>V((a+c)/2,clamp(state.position[1],b+.2,d-.2),base+h));
      const [low,high]=spots.map(spot=>ahead.dot(spot.clone().sub(camera.position).normalize()));
      return high>low?spots[1]:spots[0];
    },
    // The two machines and the rail are close together in a narrow place. The one he faces counts, also when the camera
    // looks past his shoulder at another.
    facing(found,named){
      const group=({item})=>item?.rack?"dishwasher":item?.kind==="washer"||item?.machine?"washer":item?.kind==="rail"?"rail":"";
      if(!found.length||!group(found[0]))return found;
      const off=({item})=>{const [a,b,c,d]=item.rect,y=item.kind==="rail"?clamp(state.position[1],b+.2,d-.2):(b+d)/2,turn=Math.atan2((a+c)/2-state.position[0],y-state.position[1])-state.yaw;return Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn)))-(item===named?.04:0);};
      const front=found.filter(group).reduce((best,entry)=>off(entry)<off(best)?entry:best),same=entry=>group(entry)===group(front);
      const panel=found.find(entry=>same(entry)&&entry.item.kind==="washer"),door=found.find(entry=>same(entry)&&entry.item.machine);
      if(panel&&door){
        // Panel above, door below. Looking at neither, over the machine, he gets what comes next in use: the door after a
        // cycle, otherwise the panel. Looking down he picks one himself. Measured from his eyes; from behind his back the
        // view tilts less for the same intention.
        const eyes=V(state.position[0],state.position[1],state.position[2]+1.62),to=entry=>Math.asin(entry.aim.clone().sub(eyes).normalize().y),view=-state.pitch*(state.mode==="third"?1.7:1);
        const wanted=view>to(panel)+.07?panel.item.done?door:panel:view>(to(panel)+to(door))/2+(named===door.item?.02:-.02)?panel:door;
        return [wanted];
      }
      return found.filter(same);
    },
    // The machine starts only with its door closed, and the door opens only when the drum stands still.
    offered(item){
      if(item.kind==="washer")return closed(item)&&(item.target>.5||!item.speed);
      const machine=item.machine&&itemOf(item.machine);
      return !machine||machine.target<.5&&!machine.speed;
    },
    update(dt){
      for(const item of doorItems)if(item.rack)rack(item,dt);
      const share=lifting;lifting=0;return share;
    },
    get status(){return {racks:doorItems.filter(i=>i.rack).map(i=>rackOf(i).at),machines:of("washer").map(i=>({on:Boolean(i.on),shows:Object.keys(i.shows).filter(k=>nodeOf(i.shows[k]).visible),dry:Boolean(i.dry),speed:i.speed||0,turned:i.turned||0})),
      rails:of("rail").map(i=>({at:i.progress,sway:i.lift?.sway||0,waits:Boolean(i.waits)}))};},
  };
}

// Water and cloth turning behind a closed door: soft noise that rises and falls with the drum, over a low hum. The last
// value fades out by itself, so nothing keeps sounding when the page is hidden or stands still.
function createDrumSound({audio,state}) {
  let context=null,out,filter,hum;
  function build(){
    context=audio();out=context.createGain();out.gain.value=0;out.connect(context.destination);
    const length=context.sampleRate*3,buffer=context.createBuffer(1,length,context.sampleRate),samples=buffer.getChannelData(0);
    let low=0;for(let i=0;i<length;i++){low=low*.96+(Math.random()*2-1)*.04;samples[i]=low*4*Math.min(1,i/2000,(length-i)/2000);}
    const noise=context.createBufferSource();noise.buffer=buffer;noise.loop=true;
    filter=context.createBiquadFilter();filter.type="lowpass";filter.frequency.value=500;noise.connect(filter);filter.connect(out);noise.start();
    hum=context.createOscillator();hum.type="triangle";hum.frequency.value=58;const level=context.createGain();level.gain.value=.3;hum.connect(level);level.connect(out);hum.start();
  }
  return (near,speed,angle,dry)=>{
    if(!context){if(!state.sound||!near)return;build();}
    const now=context.currentTime,beat=.62+.38*Math.sin(angle*3)**2,level=state.sound?.05*near*(.25+.75*speed*(dry?.8+.2*beat:beat)):0;
    out.gain.cancelScheduledValues(now);out.gain.setTargetAtTime(level,now,.08);out.gain.setTargetAtTime(0,now+.4,.12);
    filter.frequency.setTargetAtTime(dry?900:480,now,.3);hum.frequency.setTargetAtTime(46+14*speed,now,.2);
  };
}