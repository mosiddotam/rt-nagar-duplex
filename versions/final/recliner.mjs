import * as THREE from "three";
import {twoBoneKnee} from "./ik.mjs";
import {armsOf,boneOf,handTurn,placeHand,sampleArm,turnTo} from "./gaze.mjs";

// The theater's recliners: how their parts move together, how his body goes with them, and the sound of their motors.
// Lengths in metres and angles in degrees, seen from the side: "f" forward from the back edge of the chair's place and
// "h" above the floor. A positive turn lifts the front.
const SHAPE={deep:.95,pivot:[.45,.40],slide:.19,seat:7,back:36,lean:10,
  headrest:{at:[.310,.995],turn:-206,from:.22,to:.97},footrest:{at:[.93,.42],turn:90,out:.04},tray:{at:[.965,.72],turn:90}};
// His body against it: the hip joints this far above the seat and in front of the back, the knees above the seat's
// front edge, the angle of the shins before the footrest takes them up, and how far his head lies back in the end.
const BODY={seat:[.61,.44],rise:3,above:.094,before:.135,face:.0454,front:.95,knee:.07,thigh:.394,shin:-78,taken:.24,reach:.8,head:20,
  // "above", "before", "knee" and "thigh" are his own and change with the body; the hands lie on the chair's arms.
  // Less lean than the chair's back when he lies: at the chest, the shoulders and the neck.
  bend:[0,0,2,6,14],hands:{out:.352,at:[.765,.745],h:.703}};
const RAD=Math.PI/180,clamp=THREE.MathUtils.clamp,lerp=THREE.MathUtils.lerp,smooth=t=>t*t*(3-2*t);
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion(),UP=V(0,1,0);
const turned=([f,h],degrees)=>{const c=Math.cos(degrees*RAD),s=Math.sin(degrees*RAD);return [f*c-h*s,f*s+h*c];};
const sum=(a,b,k=1)=>[a[0]+b[0]*k,a[1]+b[1]*k];

// Place and turn of each moving part, from 0 (upright) to 1 (lying) and the tray from 0 (down) to 1.
export function partsAt(r,tray=0) {
  const {pivot,slide,seat,back,headrest,footrest}=SHAPE,at=sum(pivot,[slide*r,0]);
  const on=(point,degrees)=>sum(at,turned(sum(point,pivot,-1),degrees));
  const foot=footrest.turn*r,unfolded=smooth(clamp((r-headrest.from)/(headrest.to-headrest.from),0,1));
  return {
    seat:{from:pivot,to:at,turn:seat*r},back:{from:pivot,to:at,turn:back*r},
    headrest:{from:headrest.at,to:on(headrest.at,back*r),turn:back*r+headrest.turn*unfolded},
    footrest:{from:footrest.at,to:sum(on(footrest.at,seat*r),turned([0,-1],foot),footrest.out*r),turn:foot},
    tray:{from:SHAPE.tray.at,to:SHAPE.tray.at,turn:SHAPE.tray.turn*tray}};
}
// The lines his body follows at that point: the hip joints, and the angles of thighs, shins and back. "size" is a body's
// height over his, "thigh" its length from hip to knee. Shorter thighs start further forward, so that the knees still
// bend over the seat's front edge, and slide back as the footrest takes up the shins.
export function bodyAt(r,{size=1,thigh=BODY.thigh}={}) {
  const above=BODY.above*size,short=Math.max(0,BODY.thigh-thigh)*(1-smooth(clamp(r/BODY.reach,0,1)));
  const at=sum(SHAPE.pivot,[SHAPE.slide*r,0]),tilt=BODY.rise+SHAPE.seat*r,lean=SHAPE.lean+SHAPE.back*r;
  const ahead=turned([1,0],tilt),up=turned([0,1],tilt),out=[Math.cos(lean*RAD),Math.sin(lean*RAD)];
  const seat=sum(sum(at,turned(sum(BODY.seat,SHAPE.pivot,-1),SHAPE.seat*r)),up,above),back=sum(at,out,BODY.face+BODY.before*size);
  const slide=((back[0]-seat[0])*out[0]+(back[1]-seat[1])*out[1])/(ahead[0]*out[0]+ahead[1]*out[1]);
  return {hips:sum(seat,ahead,slide+short),lean,thigh:tilt+Math.asin((BODY.knee*size-above)/thigh)/RAD,shin:Math.max(-90+SHAPE.footrest.turn*r,BODY.shin)};
}

// A quiet electric motor that runs with the fastest of the things it moves. Heard only when the site's sound is on. The
// last value fades out by itself, so it doesn't keep sounding when the page is hidden halfway.
export function createMotor({audio,state}) {
  let context=null,out,tones;
  function build() {
    context=audio();out=context.createGain();out.gain.value=0;out.connect(context.destination);
    const soft=context.createBiquadFilter();soft.type="lowpass";soft.frequency.value=430;soft.connect(out);
    tones=[["sawtooth",74,.34],["triangle",148,.32],["sine",296,.09]].map(([type,pitch,share])=>{
      const tone=context.createOscillator(),level=context.createGain();
      tone.type=type;tone.frequency.value=pitch;level.gain.value=share;tone.connect(level);level.connect(soft);tone.start();return [tone,pitch];
    });
  }
  return speed=>{
    if(!context){if(!state.sound||!speed)return;build();}
    const now=context.currentTime;
    out.gain.cancelScheduledValues(now);out.gain.setTargetAtTime(state.sound?.034*Math.min(1,speed):0,now,.07);out.gain.setTargetAtTime(0,now+.4,.12);
    for(const [tone,pitch] of tones)tone.frequency.setTargetAtTime(pitch*(.7+.3*Math.min(1,speed)),now,.09);
  };
}

// Goes to its target in about 1/top seconds and .6 more, gathers speed and settles, and can turn round on the way.
export function ease(thing,dt,top,gain) {
  const gap=thing.target-thing.at;
  if(Math.abs(gap)<.0005&&Math.abs(thing.v)<.02){thing.at=thing.target;thing.v=0;return;}
  const want=Math.sign(gap)*Math.min(top,Math.sqrt(2*gain*Math.abs(gap))*.92);
  thing.v+=clamp(want-thing.v,-gain*dt*1.6,gain*dt*1.6);
  const next=thing.at+thing.v*dt;
  thing.at=clamp((thing.target-next)*gap<0?thing.target:next,0,1);
}

export function createRecliners({list,nodeOf,state,motion}) {
  const chairs=new Map(),bodies=new Map(),kept=new Set();let body=null;
  // The files hold every part upright, at its hinge.
  function load() {
    for(const {id,at,yaw,nodes} of list){
      const forward=V(Math.sin(yaw),0,-Math.cos(yaw));
      chairs.set(id,{id,at:V(at[0],at[2],-at[1]),forward,yaw,lie:{at:0,target:0,v:0},tray:{at:0,target:0,v:0},shown:null,
        parts:Object.entries(nodes).map(([name,node])=>{const object=nodeOf(node);return {name,object,place:object.position.clone(),turn:object.quaternion.clone()};})});
    }
  }
  const used=()=>state.sitting?chairs.get(state.sitting.recliner):undefined;
  const settled=()=>Boolean(used())&&motion().name==="seated"&&!state.seatStandPending;
  function pose(chair) {
    const now=chair.lie.at+":"+chair.tray.at;if(chair.shown===now)return;chair.shown=now;
    const all=partsAt(chair.lie.at,chair.tray.at),axis=chair.forward.clone().cross(UP),turn=Q();
    for(const {name,object,place,turn:rest} of chair.parts){
      const {from,to,turn:degrees}=all[name];
      object.position.copy(place).addScaledVector(chair.forward,to[0]-from[0]);object.position.y+=to[1]-from[1];
      object.quaternion.copy(rest).premultiply(turn.setFromAxisAngle(axis,degrees*RAD));object.updateMatrixWorld(true);
    }
  }
  return {
    load,
    // R and T, only while he sits in one.
    recline(){const chair=used();if(!settled())return false;chair.lie.target=chair.lie.target>.5?0:1;return true;},
    tray(){const chair=used();if(!settled())return false;chair.tray.target=chair.tray.target>.5?0:1;return true;},
    get prompt(){const chair=used();return settled()?`R  ${chair.lie.target>.5?"Sit upright":"Recline"} · T  ${chair.tray.target>.5?"Fold the tray away":"Fold out the tray"}`:"";},
    get offered(){return settled();},
    // The ids of the ones in which somebody else of the family sits or lies.
    kept,
    // Moves them all. One that nobody sits in goes upright by itself. Returns how fast the quickest motor runs.
    update(dt) {
      let speed=0;const mine=used();
      for(const chair of chairs.values()){
        if(chair===mine?state.seatStandPending:!kept.has(chair.id))chair.lie.target=chair.tray.target=0;
        ease(chair.lie,dt,.42,.7);ease(chair.tray,dt,1.3,4);pose(chair);
        speed=Math.max(speed,Math.abs(chair.lie.v)/.42);
      }
      return speed;
    },
    // He can stand up: upright, and the tray out of the way.
    get upright(){const chair=used();return !chair||!chair.lie.at&&!chair.tray.at;},
    // How far the chair he sits in lies back, 0 to 1.
    get lying(){return used()?.lie.at||0;},
    // Gives a person a body that can lie here ("build": see bodyAt), and wear() makes a person's body the one in use.
    embody(avatar,bones,build){bodies.set(avatar,body=new RecliningBody(avatar,bones,build));},
    wear(avatar){body=bodies.get(avatar)??body;},
    // Call after the body is posed and its feet are set. free: he is not busy with something else.
    follow(dt,options){body.update(dt,{chair:used(),...options});},
    get leaned(){return body?.weight||0;},get shift(){return body.shift;},
    get status(){return [...chairs.values()].map(({id,lie,tray})=>({id,lying:lie.at,target:lie.target,tray:tray.at}));}
  };
}

// Lays his body along the chair: hips on the seat, back on the back, legs on the footrest, head on the headrest, hands
// on the arms.
const APART=.07;   // metres from the middle to an ankle, at the visitor's size
class RecliningBody {
  constructor(avatar,bones,build) {
    this.build=build;this.avatar=avatar;this.spine=["Pelvis","Spine","Spine1","Spine2","Neck"].map(name=>boneOf(bones,name));this.head=boneOf(bones,"Head");
    this.legs=["L","R"].map((side,i)=>({out:i?-1:1,...Object.fromEntries(["Thigh","Calf","Foot","Toe0"].map(name=>[name.toLowerCase(),boneOf(bones,side+name)]))}));
    this.shoulders=["LClavicle","RClavicle"].map(name=>boneOf(bones,name));this.arms=armsOf(bones);
    // Everything as it is when he stands straight, in his own directions: x to his left, y up, z ahead.
    const saved=bones.map(({obj})=>obj.quaternion.clone());
    for(const {obj,rest} of bones)obj.quaternion.copy(rest);
    avatar.updateMatrixWorld(true);
    const back=avatar.getWorldQuaternion(Q()).invert(),place=bone=>bone.getWorldPosition(V()),own=x=>x.applyQuaternion(back),turn=bone=>back.clone().multiply(bone.getWorldQuaternion(Q()));
    this.rest=new Map([...this.spine,this.head,...this.legs.flatMap(l=>[l.thigh,l.calf,l.foot])].map(bone=>[bone,turn(bone)]));
    this.local=new Map([this.spine[4],...this.shoulders,...this.legs.map(l=>l.toe0)].map(bone=>[bone,bone.quaternion.clone()]));
    const hips=place(this.legs[0].thigh).lerp(place(this.legs[1].thigh),.5),chain=[hips,...this.spine.slice(1).map(place),place(this.head)];
    // How far each piece of the straight back leans on its own.
    this.own=chain.slice(1).map((p,i)=>{const d=own(p.clone().sub(chain[i]));return Math.atan2(-d.z,d.y)/RAD;});
    for(const leg of this.legs){
      const [a,b,c]=[leg.thigh,leg.calf,leg.foot].map(place);
      Object.assign(leg,{upper:a.distanceTo(b),lower:b.distanceTo(c),down:own(b.clone().sub(a)).normalize(),under:own(c.clone().sub(b)).normalize()});
    }
    bones.forEach(({obj},i)=>obj.quaternion.copy(saved[i]));avatar.updateMatrixWorld(true);
    this.ramp=0;this.lift=0;this.look=[new THREE.Vector2(),new THREE.Vector2()];this.shift=V();this.weight=0;this.chair=null;
  }
  update(dt,{chair,settled,up,target}) {
    if(chair)this.chair=chair;
    this.ramp=clamp(this.ramp+(chair&&settled?dt/1.5:-dt/.9),0,1);this.lift=clamp(this.lift+(chair&&up?dt/1.1:-dt/.7),0,1);
    this.weight=smooth(this.ramp);this.shift.set(0,0,0);
    const w=this.weight,raise=Math.max(w,smooth(this.lift));if(!raise)return;
    const {avatar,spine,head,legs,shoulders,rest,local}=this,r=this.chair.lie.at,plan=bodyAt(r,this.build);
    avatar.updateMatrixWorld(true);
    const around=avatar.getWorldQuaternion(Q()),own=(x,y,z)=>V(x,y,z).applyQuaternion(around),left=own(1,0,0);
    const place=bone=>bone.getWorldPosition(V()),turn=bone=>bone.getWorldQuaternion(Q());
    // Leaning back turns him about the line to his right.
    const leant=degrees=>Q().setFromAxisAngle(left,-degrees*RAD).multiply(around);
    const before=place(head),hands=this.arms.map(sampleArm),feet=legs.map(({foot})=>({at:place(foot),turn:turn(foot)}));
    const recorded=[...spine,head].map(turn);
    if(w){
      const lean=BODY.bend.map(less=>plan.lean-less*r);
      spine.slice(0,4).forEach((bone,i)=>turnTo(bone,recorded[i].slerp(leant(lean[i]-this.own[i]).multiply(rest.get(bone)),w)));
      // The shoulders hang from the neck bone, so they are put back after it turns.
      for(const bone of [spine[4],...shoulders])bone.quaternion.slerp(local.get(bone),w);
      spine[4].updateMatrixWorld(true);
      const held=shoulders.map(bone=>bone.matrixWorld.clone());
      turnTo(spine[4],recorded[4].slerp(leant(lean[4]-this.own[4]).multiply(rest.get(spine[4])),w));
      const back=spine[4].matrixWorld.clone().invert(),scale=V();
      shoulders.forEach((bone,i)=>back.clone().multiply(held[i]).decompose(bone.position,bone.quaternion,scale));
      const hips=place(legs[0].thigh).lerp(place(legs[1].thigh),.5),{at,forward}=this.chair;
      const wanted=at.clone().addScaledVector(forward,plan.hips[0]-SHAPE.deep/2);wanted.y+=plan.hips[1];
      avatar.position.add(wanted.sub(hips).multiplyScalar(w));avatar.updateMatrixWorld(true);
    }
    // The head: ahead or to the film while he sits up, and on the headrest when he lies, turned to the film.
    const wish=new THREE.Vector2(-7,0);
    if(target){
      const to=target.clone().sub(place(head)).applyQuaternion(around.clone().invert());
      wish.set(clamp(Math.atan2(to.y,Math.hypot(to.x,to.z))/RAD,-30,30),clamp(Math.atan2(to.x,to.z)/RAD,-lerp(50,32,r),lerp(50,32,r)));
    }
    const rate=1-Math.exp(-5*dt);this.look[0].lerp(wish,rate);this.look[1].lerp(this.look[0],rate);
    const aim=around.clone().multiply(Q().setFromEuler(new THREE.Euler(-lerp(this.look[1].x,BODY.head,r)*RAD,this.look[1].y*RAD,0,"YXZ"))).multiply(rest.get(head));
    turnTo(head,recorded[5].slerp(aim,raise));
    if(!w)return;
    const {out,at:[sitting,lying],h}=BODY.hands,floor=this.chair.at.y;
    this.arms.forEach((arm,i)=>{
      const spot=this.chair.at.clone().addScaledVector(this.chair.forward,lerp(sitting,lying,r)-SHAPE.deep/2).addScaledVector(left,arm.out*out);spot.y=floor+h;
      const lay=handTurn(own(-arm.out*.10,-.10,1),own(arm.out*.05,1,.10)),{wrist,turn:was,bend}=hands[i];
      // Up and round the arm of the chair, not through it.
      const over=4*w*(1-w),way=wrist.clone().lerp(spot,w).addScaledVector(UP,over*.10).addScaledVector(left,arm.out*over*.02);
      placeHand(arm,{target:way,turn:was.slerp(lay,w),bend:bend.lerp(own(arm.out*.75,-.35,-.55),w)},w);
    });
    const lifted=smooth(clamp(r/BODY.taken,0,1)),flat=(degrees,x)=>own(x,Math.sin(degrees*RAD),Math.cos(degrees*RAD)).normalize();
    // Each foot stays on its own side: some recordings hold the ankles so close that the legs would cross here.
    const middle=place(legs[0].thigh).lerp(place(legs[1].thigh),.5),least=APART*(this.build?.size||1);
    legs.forEach((leg,i)=>{
      const apart=feet[i].at.clone().sub(middle).dot(left)*leg.out;
      if(apart<least)feet[i].at.addScaledVector(left,leg.out*(least-apart)*w);
      const hip=place(leg.thigh),solved=twoBoneKnee(hip.toArray(),feet[i].at.toArray(),leg.upper,leg.lower,own(0,0,1).toArray());
      const knee=V(...solved.knee),ankle=V(...solved.ankle);
      const aimed=(bone,child,to)=>Q().setFromUnitVectors(place(child).sub(place(bone)).normalize(),to).multiply(turn(bone));
      const laid=(bone,down,to)=>Q().setFromUnitVectors(down.clone().applyQuaternion(around),to).multiply(around).multiply(rest.get(bone));
      const upper=flat(plan.thigh,leg.out*.075),lower=flat(plan.shin,leg.out*.03);
      turnTo(leg.thigh,aimed(leg.thigh,leg.calf,knee.clone().sub(hip).normalize()).slerp(laid(leg.thigh,leg.down,upper),lifted));
      turnTo(leg.calf,aimed(leg.calf,leg.foot,ankle.clone().sub(knee).normalize()).slerp(laid(leg.calf,leg.under,lower),lifted));
      // Feet up: toes loose, a little ahead and outwards.
      const loose=Q().setFromAxisAngle(lower,-leg.out*11*RAD).multiply(Q().setFromAxisAngle(left,14*RAD)).multiply(laid(leg.foot,leg.under,lower));
      turnTo(leg.foot,feet[i].turn.slerp(loose,lifted));leg.toe0.quaternion.copy(local.get(leg.toe0));leg.foot.updateMatrixWorld(true);
    });
    this.shift.copy(place(head)).sub(before);
  }
}
