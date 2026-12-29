// Eyes that live: they turn to what somebody looks at, wander a little, and blink. For the family and for the watchman.
import * as THREE from "three";
import {boneOf,turnTo} from "./gaze.mjs";

const RAD=Math.PI/180,UP=new THREE.Vector3(0,1,0),SIDE=new THREE.Vector3(1,0,0);
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),Q=()=>new THREE.Quaternion();
const random=(a,b)=>a+Math.random()*(b-a),clamp=THREE.MathUtils.clamp,smooth=t=>t*t*(3-2*t);
// Seconds a lid takes to close, stays closed and takes to open again.
const CLOSE=.07,SHUT=.035,OPEN=.15;
// Further from the camera than this nobody sees it.
export const NEAR=6;

// How far each lid's bone has to turn for the lids to meet, from their edges in the mesh. The skin follows these bones
// only in part, so a bone turns further than its lid.
const UPPER=.80,OVER=5*RAD;
function closing(avatar,bones,side){
  const eye=boneOf(bones,side+"Eye"),names=["EyeBlinkTop","EyeBlinkBottom","Eye"].map(name=>"Bip01"+side+name),found=[[],[]];let ball=0;
  const saved=bones.map(({obj})=>obj.quaternion.clone());for(const {obj,rest} of bones)obj.quaternion.copy(rest);avatar.updateMatrixWorld(true);
  const centre=eye.getWorldPosition(V()),own=avatar.getWorldQuaternion(Q()).invert(),point=V();
  avatar.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const {skinIndex,skinWeight,position}=mesh.geometry.attributes,joints=names.map(name=>mesh.skeleton.bones.findIndex(bone=>bone.name.replace(/[ _]/g,"")===name));
    if(joints.includes(-1))return;
    for(let i=0;i<position.count;i++)for(const [k,joint] of joints.entries()){
      let weight=0;for(let c=0;c<4;c++)if(skinIndex.getComponent(i,c)===joint)weight+=skinWeight.getComponent(i,c);
      if(weight<.15)continue;
      mesh.getVertexPosition(i,point).applyMatrix4(mesh.matrixWorld).sub(centre).applyQuaternion(own);
      if(point.z<=0)continue;
      if(k===2)ball=Math.max(ball,point.length());else found[k].push({x:point.x,angle:Math.atan2(point.y,point.z),far:point.length(),weight});
    }
  });
  bones.forEach(({obj},i)=>obj.quaternion.copy(saved[i]));avatar.updateMatrixWorld(true);
  // The edge is the lowest point of the upper lid and the highest of the lower one, in the middle of the eye.
  const [top,bottom]=found.map((list,k)=>{
    const most=Math.max(...list.map(({weight})=>weight)),xs=list.map(({x})=>x),middle=(Math.min(...xs)+Math.max(...xs))/2,half=(Math.max(...xs)-Math.min(...xs))/2;
    return list.filter(({x,weight})=>weight>.6*most&&Math.abs(x-middle)<.55*half).sort((a,b)=>k?b.angle-a.angle:a.angle-b.angle)[0];
  });
  if(!top||!bottom)return null;
  // A little further than to the meeting point: towards the corners the skin follows less, and a slit would stay open.
  const gap=clamp((top.angle-bottom.angle)*1.08+OVER,8*RAD,56*RAD),turn=gap*UPPER/top.weight;
  // Skin that follows only in part cuts the corner, into the eyeball. The bone comes forward by what is missing.
  const kept=Math.hypot(1-top.weight+top.weight*Math.cos(turn),top.weight*Math.sin(turn));
  return {gap,top:turn,bottom:gap*(1-UPPER)/bottom.weight,follow:.55/top.weight,out:clamp((ball*1.035-top.far*kept)/top.weight,0,.008)};
}

function createFace({state:{avatar},bones,gaze}){
  const sides=["L","R"].map(side=>{
    const lids=["Top","Bottom"].map(name=>boneOf(bones,side+"EyeBlink"+name));
    return {eye:boneOf(bones,side+"Eye"),lids,places:lids.map(lid=>lid.position.clone()),look:new THREE.Vector2(),all:closing(avatar,bones,side)};
  });
  return {sides,head:boneOf(bones,"Head"),level:gaze.level.clone().invert(),stray:new THREE.Vector2(),still:0,blink:-1,wait:random(.5,4),moved:false};
}

const faces=new WeakMap();
// Call after the body is posed. body: {state:{avatar},bones,gaze}. target: a point in the scene, or null. near: whether
// anybody can see it; from far away the lids only go back to their places.
export function updateFace(body,dt,target=null,near=true){
  let face=faces.get(body.bones);
  if(!near){
    if(face?.moved){face.moved=false;face.blink=-1;for(const {lids,places} of face.sides)lids.forEach((lid,i)=>lid.position.copy(places[i]));}
    return;
  }
  if(!face)faces.set(body.bones,face=createFace(body));
  const {sides,head,stray}=face,ahead=head.getWorldQuaternion(Q()).multiply(face.level),back=ahead.clone().invert();face.moved=true;
  if((face.still-=dt)<=0){const wide=target?.012:.075;stray.set(random(-wide,wide)*.6,random(-wide,wide));face.still=target?random(.4,1.6):random(.7,3);}
  if(face.blink<0){if((face.wait-=dt)<=0)face.blink=0;}
  else if((face.blink+=dt)>CLOSE+SHUT+OPEN){face.blink=-1;face.wait=Math.random()<.12?.12:random(2,6.5);}
  const t=face.blink,shut=t<0?0:t<CLOSE?smooth(t/CLOSE):t<CLOSE+SHUT?1:1-smooth(clamp((t-CLOSE-SHUT)/OPEN,0,1));
  const about=(x,y)=>ahead.clone().multiply(Q().setFromAxisAngle(UP,y)).multiply(Q().setFromAxisAngle(SIDE,x)).multiply(back);
  for(const {eye,lids,places,look,all} of sides){
    const goal=stray.clone(),centre=eye.getWorldPosition(V());
    if(target){
      // Each eye by itself, so that both meet at something close.
      const to=target.clone().sub(centre).applyQuaternion(back);
      if(to.z>0){goal.x+=clamp(-Math.atan2(to.y,Math.hypot(to.x,to.z)),-10*RAD,13*RAD);goal.y+=clamp(Math.atan2(to.x,to.z),-15*RAD,15*RAD);}
    }
    // Eyes jump and don't glide.
    look.lerp(goal,1-Math.exp(-28*dt));
    turnTo(eye,about(look.x,look.y).multiply(eye.getWorldQuaternion(Q())));
    if(!all)continue;
    // The upper lid goes along when he looks up or down, and does most of the blink. Both turn round the middle of the eye.
    const rest=clamp(look.x*all.follow,-.1,.2),turns=[rest+(all.top-rest)*shut,-all.bottom*shut];
    lids.forEach((lid,i)=>{
      lid.position.copy(places[i]);lid.updateMatrixWorld(true);
      const turn=about(turns[i],0),place=lid.getWorldPosition(V()).sub(centre).applyQuaternion(turn).add(centre).add(V(0,0,i?0:all.out*Math.sin(shut*Math.PI/2)).applyQuaternion(ahead)),way=turn.multiply(lid.getWorldQuaternion(Q()));
      lid.position.copy(lid.parent.worldToLocal(place));turnTo(lid,way);
    });
  }
}
export const faceStatus=body=>{const face=faces.get(body.bones);return face&&{closing:face.sides.map(({all})=>all&&{...Object.fromEntries(["gap","top","bottom"].map(key=>[key,+(all[key]/RAD).toFixed(1)])),out:+(all.out*1000).toFixed(1)}),look:face.sides.map(({look})=>look.toArray().map(x=>+(x/RAD).toFixed(1))),blink:face.blink};};
// For pictures and tests.
export const holdBlink=(body,at)=>{const face=faces.get(body.bones);if(face){face.blink=at;face.wait=at<0?9:0;}};
