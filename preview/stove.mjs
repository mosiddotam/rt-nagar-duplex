// The stove. E, or somebody of the family through set(), turns the knob; then the burner's flame comes, and after a while
// steam from its pot. The flame and the steam themselves are drawn by stove-fire.mjs.
import * as THREE from "three";
import {createStoveFire} from "./stove-fire.mjs";

const V=(x,y,z)=>new THREE.Vector3(x,z,-y),clamp=THREE.MathUtils.clamp;
const CHILDREN=new Set(["son","daughter"]);
const KNOB=2.6,WARM=15; // the knob's turns a second, and the seconds until the pot steams
// How bright the steam is while the room's lamps are on, and while they are off: it has no light of its own.
const STEAM={day:[1,.8],evening:[.9,.14],night:[.35,.045]};

export function createStove({burners:list,doorItems,packs,scene,state,audio}) {
  if(!list?.length)return undefined;
  const sound=createGasSound({audio,state}),inner=new Map(),spin=new THREE.Quaternion();
  const burners=list.map(({node,at,radius,pot_top,axis,angle,...rest})=>{
    const fire=createStoveFire({at:V(...at).toArray(),radius,pot_top:V(...pot_top).toArray()});fire.object.visible=false;scene.add(fire.object);
    const burner={...rest,on:false,by:null,changes:0};
    inner.set(burner,{node,fire,gap:V(...pot_top),middle:V(at[0],at[1],pot_top[2]-.006),axis:V(...axis),angle,flame:0,steam:0,warm:0,clock:0,loud:0});return burner;
  });
  const burnerOf=item=>item.kind==="burner"?burners.find(burner=>inner.get(burner).node===item.node):undefined;
  const approach=(value,to,step)=>value+clamp(to-value,-step,step);

  // True when the burner is now as asked. "by" is the person's id, or "visitor" for E.
  function set(id,on,by){
    const burner=burners.find(b=>b.id===id);if(!burner||CHILDREN.has(by))return false;
    if(burner.on===Boolean(on))return true;
    burner.on=Boolean(on);burner.by=by??null;burner.changes++;
    const item=doorItems.find(one=>burnerOf(one)===burner);if(item)item.target=Number(burner.on);
    return true;
  }

  // With the lid beside the pot the steam rises from its middle, which stands over the flame, and not from the gap.
  function uncover(id,off){
    const own=inner.get(burners.find(b=>b.id===id));if(!own)return false;
    const [,steam]=own.fire.object.children;steam.position.copy(off?own.middle:own.gap);return true;
  }

  function moves(item,dt){
    const burner=burnerOf(item);if(!burner)return false;
    const own=inner.get(burner),before=item.progress;
    item.target=Number(burner.on);item.progress=approach(item.progress,item.target,KNOB*dt);
    if(item.progress!==before)item.object.quaternion.copy(item.rest).premultiply(spin.setFromAxisAngle(own.axis,own.angle*item.progress));
    const [x,y,z]=state.position,near=clamp(1-(Math.hypot(x-burner.knob[0],y-burner.knob[1],(z-burner.stand[2])*3)-.6)/4,0,1)**2;
    // The gas comes when the knob is nearly round, and goes as soon as it turns back.
    const lit=burner.on&&item.progress>.9;own.clock+=dt;
    if(lit&&!own.flame&&near)sound.click(near);
    own.flame=approach(own.flame,Number(lit),dt/(lit?.35:.18));
    own.warm=lit?Math.min(WARM,own.warm+dt):Math.max(0,own.warm-dt*2);
    own.steam=approach(own.steam,Number(lit&&own.warm===WARM),dt/(lit?4:6));
    own.fire.object.visible=own.flame+own.steam>0;
    if(own.fire.object.visible)own.fire.update(own.flame,own.steam,own.clock,STEAM[state.preset][Number(Boolean(packs.find(pack=>pack.name===item.room)?.disabled))]);
    own.loud=own.flame*near;sound.hiss(Math.max(...burners.map(one=>inner.get(one).loud)));
    return true;
  }

  // He looks at the knob or at the pot above it.
  function aim(item,camera){
    const burner=burnerOf(item);if(!burner)return null;
    const ahead=camera.getWorldDirection(new THREE.Vector3()),worth=spot=>ahead.dot(spot.clone().sub(camera.position).normalize());
    const [knob,pot]=[burner.knob,burner.pot].map(point=>V(...point));
    return worth(pot)>worth(knob)?pot:knob;
  }

  return {burners,set,uncover,moves,aim,
    use(item){const burner=burnerOf(item);return Boolean(burner)&&set(burner.id,!burner.on,"visitor");},
    get status(){return burners.map(burner=>{const {flame,steam}=inner.get(burner);return {id:burner.id,on:burner.on,by:burner.by,changes:burner.changes,flame,steam};});},
  };
}

// The lighter's three clicks and the soft rush of the gas, which fades by itself when nothing asks for it.
function createGasSound({audio,state}) {
  let context=null,out,buffer;
  function build(){
    context=audio();out=context.createGain();out.gain.value=0;
    const length=context.sampleRate*2;buffer=context.createBuffer(1,length,context.sampleRate);const samples=buffer.getChannelData(0);
    for(let i=0;i<length;i++)samples[i]=(Math.random()*2-1)*Math.min(1,i/1500,(length-i)/1500);
    const source=context.createBufferSource(),filter=context.createBiquadFilter();source.buffer=buffer;source.loop=true;
    filter.type="bandpass";filter.frequency.value=720;filter.Q.value=.6;source.connect(filter);filter.connect(out);out.connect(context.destination);source.start();
  }
  return {
    click(level){
      if(!state.sound)return;if(!context)build();
      for(const after of [0,.09,.18]){
        const source=context.createBufferSource(),gain=context.createGain(),filter=context.createBiquadFilter(),at=context.currentTime+after;
        source.buffer=buffer;filter.type="highpass";filter.frequency.value=2400;gain.gain.setValueAtTime(.05*level+.0005,at);gain.gain.exponentialRampToValueAtTime(.0005,at+.03);
        source.connect(filter);filter.connect(gain);gain.connect(context.destination);source.start(at,.2);source.stop(at+.05);
        source.onended=()=>{source.disconnect();filter.disconnect();gain.disconnect();};
      }
    },
    hiss(level){
      if(!context){if(!state.sound||!level)return;build();}
      const now=context.currentTime;
      out.gain.cancelScheduledValues(now);out.gain.setTargetAtTime(state.sound?.028*level:0,now,.08);out.gain.setTargetAtTime(0,now+.4,.12);
    },
  };
}
