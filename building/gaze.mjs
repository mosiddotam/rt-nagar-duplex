import * as THREE from "three";

const RAD=Math.PI/180,ease=t=>t*t*(3-2*t),soft=(value,limit)=>limit*Math.tanh(value/limit);
// Radians. The recorded clip holds the head about 28 degrees down; only its small movements around that are kept.
const RECORDED_PITCH=28*RAD,AHEAD_PITCH=7*RAD,NECK_SHARE=.45,HOLDS=["LClavicle","RClavicle"];

// Seats he sinks back into; on every other one he sits upright.
const SOFT=/sofa|armchair|recliner|diwan|jhoola|swing|gazebo|chair_balcony/i;
// How far the three spine bones turn back from the recorded pose, which bends the chest about 25 degrees forward.
const UPRIGHT=[8*RAD,26*RAD,28*RAD],DEEP=[42*RAD,58*RAD,56*RAD];
// The part of the way from upright to deep where nothing close behind him holds his back.
const FREE=.6;
// How far the back of his jacket is behind his hips, by height above the seat: upright, and how much more when deep.
// It is rounded, so its sides are SIDE less far back.
const SIDE=.05,JACKET=[[.3,.116,.072],[.35,.11,.114],[.4,.111,.16],[.45,.114,.19],[.5,.126,.197],[.55,.132,.196]];
// The recorded trunk rocks between 15 and 32 degrees; against a backrest only a quarter of that is left.
const ROCK=22*RAD,STILL=.75;
// The visitor these numbers were set on (A1FC6E31) in his own seated clip, in degrees: how far his three spine bones and
// his head turn forward from standing, and how far the line from hips to neck leans. leanOf measures any other body the
// same way, and the numbers move by the difference, so every body ends up sitting as he does.
const SET_ON={spine:[9.35,27.30,29.18],head:29.09,lean:21.70},SAME=.1,LOOKS=60;
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion();
export const boneOf=(bones,name)=>bones.find(({obj})=>obj.name.replace(/[ _]/g,"")==="Bip01"+name).obj;
const position=bone=>bone.getWorldPosition(V()),rotation=bone=>bone.getWorldQuaternion(Q());
export const turnTo=(bone,world)=>{bone.quaternion.copy(rotation(bone.parent).invert().multiply(world));bone.updateMatrixWorld(true);};

// How much more than the visitor above a body leans in its own seated clip, in radians.
export function leanOf(avatar,bones,clip) {
  const none={spine:[0,0,0],head:0,lean:0};if(!clip)return none;
  const chain=["Spine","Spine1","Spine2","Head"].map(name=>boneOf(bones,name)),neck=boneOf(bones,"Neck");
  avatar.updateMatrixWorld(true);
  const saved=bones.map(({obj})=>obj.quaternion.clone()),own=rotation(avatar).invert();
  for(const {obj,rest} of bones)obj.quaternion.copy(rest);
  avatar.updateMatrixWorld(true);
  const straight=chain.map(bone=>own.clone().multiply(rotation(bone)).invert()),sums=[0,0,0,0,0];
  const mixer=new THREE.AnimationMixer(avatar);mixer.clipAction(clip).play();
  for(let i=0;i<LOOKS;i++){
    for(const {obj,rest} of bones)obj.quaternion.copy(rest);
    mixer.setTime(clip.duration*(i+.5)/LOOKS);avatar.updateMatrixWorld(true);
    chain.forEach((bone,k)=>sums[k]+=new THREE.Euler().setFromQuaternion(own.clone().multiply(rotation(bone)).multiply(straight[k]).normalize(),"YXZ").x);
    const trunk=position(neck).sub(position(chain[0])).applyQuaternion(own);sums[4]+=Math.atan2(trunk.z,trunk.y);
  }
  mixer.stopAllAction();mixer.uncacheRoot(avatar);
  bones.forEach(({obj},i)=>obj.quaternion.copy(saved[i]));avatar.updateMatrixWorld(true);
  const more=(sum,set)=>{const by=sum/LOOKS-set*RAD;return Math.abs(by)<SAME*RAD?0:by;};
  return {spine:SET_ON.spine.map((set,k)=>more(sums[k],set)),head:more(sums[3],SET_ON.head),lean:more(sums[4],SET_ON.lean)};
}

// Both arms with their lengths, for sampleArm and placeHand.
export const armsOf=bones=>["L","R"].map((side,i)=>{
  const [upper,fore,hand,thigh,calf]=["UpperArm","Forearm","Hand","Thigh","Calf"].map(name=>boneOf(bones,side+name));
  return {out:i?-1:1,upper,fore,hand,thigh,calf,a:position(upper).distanceTo(position(fore)),b:position(fore).distanceTo(position(hand))};
});
// Where a hand is now, how it is turned and to which side its elbow bends.
export function sampleArm({upper,fore,hand}) {
  const shoulder=position(upper),wrist=position(hand),along=wrist.clone().sub(shoulder).normalize(),bend=position(fore).sub(shoulder);
  return {wrist,turn:rotation(hand),bend:bend.addScaledVector(along,-bend.dot(along)).normalize()};
}
// Bends an arm so that its wrist comes to "target" with the hand turned to "turn" and the elbow towards "bend".
export function placeHand({out,upper,fore,hand,a,b},{target,turn,bend},weight=1) {
  const shoulder=position(upper),line=target.clone().sub(shoulder),far=Math.min(line.length(),(a+b)*.985),along=line.normalize();
  bend=bend.clone().addScaledVector(along,-bend.dot(along)).normalize();
  const cos=(a*a+far*far-b*b)/(2*a*far),elbow=shoulder.clone().addScaledVector(along,a*cos).addScaledVector(bend,a*Math.sqrt(1-cos*cos));
  const wrist=shoulder.clone().addScaledVector(along,far),hinge=along.clone().cross(bend).normalize();
  const frame=(from,to)=>{const x=to.clone().sub(from).normalize();return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,hinge.clone().cross(x),hinge));};
  const lower=frame(elbow,wrist),roll=lower.clone().invert().multiply(turn);
  // The forearm takes most of the hand's roll, as real ones do.
  let twist=2*Math.atan2(roll.x,roll.w)+out*91*RAD;twist-=Math.round(twist/(2*Math.PI))*2*Math.PI;
  turnTo(upper,frame(shoulder,elbow));
  turnTo(fore,lower.multiply(Q().setFromAxisAngle(V(1),weight*THREE.MathUtils.clamp(twist*.78,-1.2,1.2))));
  turnTo(hand,turn);
}
// The turn of a hand whose fingers point along "fingers" with the back of the hand towards "back".
export function handTurn(fingers,back) {
  const along=fingers.clone().normalize(),side=along.clone().cross(back.clone().negate()).normalize();
  return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(along,side.clone().cross(along),side));
}

// Lays the seated trunk back, or upright on a hard seat, and rests both hands on the thighs. Hips, legs and feet stay.
class SeatedBack {
  // size: this body's height over the visitor's. more: from leanOf. lap: how far above his thighs the wrists rest.
  constructor(avatar,bones,size,more,lap) {
    this.size=size;this.lap=lap;this.rock=ROCK+more.lean;this.upright=UPRIGHT.map((angle,i)=>angle+more.spine[i]);this.deep=DEEP.map((angle,i)=>angle+more.spine[i]);
    this.avatar=avatar;this.spine=["Spine","Spine1","Spine2"].map(name=>boneOf(bones,name));
    this.thighs=["LThigh","RThigh"].map(name=>({bone:boneOf(bones,name),rest:boneOf(bones,name).position.clone()}));
    this.arms=armsOf(bones);
    this.neck=boneOf(bones,"Neck");this.ramp=0;this.turns=this.upright;this.shift=V();this.weight=0;
    this.lengths=this.spine.map((bone,i)=>position(bone).distanceTo(position(this.spine[i+1]||this.neck)));
  }
  // Radians the chest is turned back now.
  update(dt,seat,shown,clear) {
    if(seat&&!this.ramp)this.turns=SOFT.test(seat.id)?this.recline(clear):this.upright;
    this.ramp=THREE.MathUtils.clamp(this.ramp+(seat?dt/1.2:-dt/.5),0,1);
    this.shift.set(0,0,0);this.weight=0;
    if(!this.ramp||!shown)return 0;
    const weight=this.weight=ease(this.ramp),around=rotation(this.avatar),sideways=V(-1).applyQuaternion(around);
    // How far this takes his head from the recorded place, without the rocking, so that a camera can stay where it was.
    this.lengths.forEach((length,i)=>{this.shift.y+=length*(Math.cos(this.rock-this.turns[i])-Math.cos(this.rock));this.shift.z+=length*(Math.sin(this.rock-this.turns[i])-Math.sin(this.rock));});
    this.shift.multiplyScalar(weight).applyQuaternion(around);
    this.avatar.updateMatrixWorld(true);
    const held=this.thighs.map(({bone})=>bone.matrixWorld.clone()),recorded=this.arms.map(sampleArm);
    const trunk=position(this.neck).sub(position(this.spine[0])),ahead=trunk.dot(V(0,0,1).applyQuaternion(around));
    const rock=STILL*(Math.atan2(ahead,trunk.y)-this.rock);
    let before=0;
    this.spine.forEach((bone,i)=>{
      const angle=weight*(this.turns[i]+rock);
      turnTo(bone,Q().setFromAxisAngle(sideways,angle-before).multiply(rotation(bone)));before=angle;
    });
    // The legs hang from the first spine bone, so they are put back after it turns.
    const back=this.spine[0].matrixWorld.clone().invert(),scale=V();
    this.thighs.forEach(({bone},i)=>back.clone().multiply(held[i]).decompose(bone.position,bone.quaternion,scale));
    this.spine[0].updateMatrixWorld(true);
    this.arms.forEach((arm,i)=>this.rest(arm,recorded[i],weight,around));
    return before;
  }
  // Looks behind him once and leans until his back is 2.5 cm from the cushion or backrest, if he can reach it.
  recline(clear) {
    const around=rotation(this.avatar),own=(...x)=>V(...x).multiplyScalar(this.size).applyQuaternion(around);
    const hips=position(this.thighs[0].bone).lerp(position(this.thighs[1].bone),.5).add(own(0,-.094,.018));
    let part=Infinity,gap=Infinity;
    for(const [height,upright,more] of JACKET)for(const side of [-.14,0,.14]){
      const room=clear(hips.clone().add(own(side,height,.05)),V(0,0,-1).applyQuaternion(around))-this.size*(.05+upright-(side?SIDE:0));
      part=Math.min(part,(room-.025)/(more*this.size));gap=Math.min(gap,room-more*this.size);
    }
    part=gap>.12?FREE:THREE.MathUtils.clamp(part,0,1);
    return this.upright.map((angle,i)=>THREE.MathUtils.lerp(angle,this.deep[i],part));
  }
  // From the recorded place of the hand to its place on the thigh.
  rest(arm,recorded,weight,around) {
    const {out}=arm,own=x=>x.applyQuaternion(around);
    const hip=position(arm.thigh),knee=position(arm.calf),leg=knee.clone().sub(hip).normalize(),up=own(V(0,1));
    const target=hip.lerp(knee,.4).addScaledVector(up,this.lap).add(own(V(out*.012)));
    target.lerpVectors(recorded.wrist,target.clone(),weight).add(own(V(out*.03,.015)).multiplyScalar(4*weight*(1-weight)));
    const flat=handTurn(leg.add(own(V(-out*.22,-.04))),own(V(out*.16,1)));
    placeHand(arm,{target,turn:recorded.turn.clone().slerp(flat,weight),bend:recorded.bend.clone().lerp(own(V(out*.8,-.3,-.55)),weight)},weight);
  }
}

// The recorded sitting clip leans the chest forward and hangs the head. This sits him back, and lifts the neck and the
// head so that he looks ahead, or at a point such as the film.
export class SeatedGaze {
  // size: this body's height over the visitor's 1.778 m. clip: its seated clip, to measure how it leans there. lap: how
  // far above the thighs the wrists rest, which depends on the clothes: over trousers .118 for him.
  constructor(avatar,bones,{size=1,clip=null,lap=.118*size}={}) {
    const find=name=>boneOf(bones,name),more=leanOf(avatar,bones,clip);
    this.avatar=avatar;this.back=new SeatedBack(avatar,bones,size,more,lap);this.pitch=RECORDED_PITCH+more.head;this.neck=find("Neck");this.head=find("Head");
    // The shoulders hang from the neck bone, so they are put back after it turns.
    this.shoulders=HOLDS.map(name=>({bone:find(name),rest:find(name).position.clone()}));
    const saved=bones.map(({obj})=>obj.quaternion.clone());
    for(const {obj,rest} of bones)obj.quaternion.copy(rest);
    avatar.updateMatrixWorld(true);
    this.level=avatar.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(this.head.getWorldQuaternion(new THREE.Quaternion()));
    bones.forEach(({obj},i)=>obj.quaternion.copy(saved[i]));
    avatar.updateMatrixWorld(true);
    this.ramp=0;this.sway=1;this.steps=[new THREE.Vector2(AHEAD_PITCH,0),new THREE.Vector2(AHEAD_PITCH,0)];
  }
  get weight(){return ease(this.ramp);}
  // How far he sits back now, 0 to 1, and how far that has moved his head, in the scene.
  get leaned(){return this.back.weight;}
  get shift(){return this.back.shift;}
  // Call at the start of each frame, before the body is posed: the feet are placed from the thighs.
  release() {
    for(const {bone,rest} of [...this.shoulders,...this.back.thighs])bone.position.copy(rest);
  }
  // Call once per frame after the body is posed. up: he sits and is free to look ahead. seat: the seat he has settled
  // in, or null while he sits down, stands up or is busy. clear(from,direction): distance to the first solid. shown:
  // false in first person, where the camera sits on the head bone and must not move with it.
  update(dt,{yaw,up,shown,target=null,seat=null,clear}) {
    const leaned=this.back.update(dt,seat,shown,clear);
    this.ramp=THREE.MathUtils.clamp(this.ramp+(up?dt/1.1:-dt/.7),0,1);
    const body=new THREE.Quaternion().setFromAxisAngle(THREE.Object3D.DEFAULT_UP,Math.PI-yaw),inverse=body.clone().invert();
    const wanted=new THREE.Vector2(AHEAD_PITCH,0);
    if(target){
      const to=target.clone().sub(this.head.getWorldPosition(new THREE.Vector3())).applyQuaternion(inverse);
      wanted.set(THREE.MathUtils.clamp(-Math.atan2(to.y,Math.hypot(to.x,to.z)),-30*RAD,30*RAD),
        THREE.MathUtils.clamp(Math.atan2(to.x,to.z),-55*RAD,55*RAD));
    }
    // Two steps, so that the head starts and stops turning gently.
    const rate=this.ramp?1-Math.exp(-5*dt):1;
    this.steps[0].lerp(wanted,rate);this.steps[1].lerp(this.steps[0],rate);
    // His head moves less while he watches something.
    this.sway+=((target?.45:1)-this.sway)*(this.ramp?1-Math.exp(-2*dt):1);
    if(!this.ramp||!shown)return;
    const recorded=this.head.getWorldQuaternion(new THREE.Quaternion());
    const now=new THREE.Euler().setFromQuaternion(inverse.clone().multiply(recorded).multiply(this.level.clone().invert()),"YXZ");
    const calm=this.sway,look=this.steps[1];
    const goal=body.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(
      look.x+calm*soft(.2*(now.x+leaned-this.pitch),4*RAD),look.y+calm*soft(.32*now.y,13*RAD),calm*soft(.25*now.z,4*RAD),"YXZ")))
      .multiply(this.level);
    const lift=recorded.clone().slerp(goal,this.weight),turn=lift.clone().multiply(recorded.clone().invert());
    const held=this.shoulders.map(({bone})=>bone.matrixWorld.clone());
    const spine=this.neck.parent.getWorldQuaternion(new THREE.Quaternion()).invert();
    const neck=new THREE.Quaternion().slerp(turn,NECK_SHARE).multiply(this.neck.getWorldQuaternion(new THREE.Quaternion()));
    this.neck.quaternion.copy(spine).multiply(neck);
    this.neck.updateMatrixWorld(true);
    this.head.quaternion.copy(neck.invert()).multiply(lift);
    const back=this.neck.matrixWorld.clone().invert(),scale=new THREE.Vector3();
    this.shoulders.forEach(({bone},i)=>back.clone().multiply(held[i]).decompose(bone.position,bone.quaternion,scale));
    this.neck.updateMatrixWorld(true);
  }
}
