import * as THREE from "three";

const RAD=Math.PI/180,ease=t=>t*t*(3-2*t),soft=(value,limit)=>limit*Math.tanh(value/limit);
// Radians. The recorded clip holds the head about 28 degrees down; only its small movements around that are kept.
const RECORDED_PITCH=28*RAD,AHEAD_PITCH=7*RAD,NECK_SHARE=.45,HOLDS=["LClavicle","RClavicle"];

// The recorded sitting clip leans the chest forward and hangs the head. This lifts the neck and the head over it, so
// that he looks ahead, or at a point such as the film, while the arms, the trunk and the legs keep the recorded pose.
export class SeatedGaze {
  constructor(avatar,bones) {
    const find=name=>bones.find(({obj})=>obj.name.replace(/[ _]/g,"")==="Bip01"+name).obj;
    this.avatar=avatar;this.neck=find("Neck");this.head=find("Head");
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
  // Call once per frame after the body is posed. up: he sits and is free to look ahead. shown: false in first person,
  // where the camera sits on the head bone and must not move with it.
  update(dt,{yaw,up,shown,target=null}) {
    for(const {bone,rest} of this.shoulders)bone.position.copy(rest);
    this.neck.updateMatrixWorld(true);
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
      look.x+calm*soft(.2*(now.x-RECORDED_PITCH),4*RAD),look.y+calm*soft(.32*now.y,13*RAD),calm*soft(.25*now.z,4*RAD),"YXZ")))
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
