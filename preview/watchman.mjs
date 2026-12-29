// The watchman in his room on the ground floor. He sits at his desk and looks at the screen, into the register or out of
// the window to the cars. When somebody passes or comes in he looks up and nods. He isn't one of the family: nobody can
// change to him. His motions are the father's recordings, on the same skeleton.
// Plan coordinates as everywhere in the app: x east, y north, z up, the ground floor at -12.
import * as THREE from "three";
import {armsOf,boneOf} from "./gaze.mjs";
import {NEAR,updateFace} from "./face.mjs";

const FLOOR=-12,ROOM=[12.65,6.72,16.55,10.45],WALL=12.59,WINDOW=[9.12,10.18,.95,2.1],DOOR=[7.75,8.65,0,2.1];
const WATCHMAN={id:"watchman",name:"Watchman",height:1.73,model:"watchman.glb",lap:.118};
const SEAT={id:"watchman_chair",name:"Watchman's chair",yaw:-Math.PI/2,height:.446,position:[13.66,9.66,FLOOR],front:[13.45,9.66,FLOOR],forward:[-1,0],side:[0,1],approachYaw:-Math.PI/2};
// What he looks at while he is alone, how often, and for how many seconds.
const VIEWS=[{name:"screen",at:[12.99,10.07,FLOOR+1.0],often:.45,time:[7,16]},{name:"register",at:[13.04,9.43,FLOOR+.76],often:.25,time:[5,11]},{name:"window",at:[8.6,9.3,FLOOR+1.1],often:.3,time:[4,9]}];
const v=([x,y,z])=>new THREE.Vector3(x,z,-y),random=(a,b)=>a+Math.random()*(b-a),clamp=THREE.MathUtils.clamp;

export function createWatchman({state,camera,family,core,doorOpen=()=>false,as,dress,animate,light}){
  const person={...WATCHMAN,body:null,wait:0,away:99,greet:null,near:0,view:VIEWS[0],left:6};
  let loading=null;
  const inRoom=p=>p[0]>WALL&&p[0]<ROOM[2]&&p[1]>ROOM[1]&&p[1]<ROOM[3];
  // Whether he can see the visitor: in his room, or through the window or the open door.
  function sees(p){
    if(Math.abs(p[2]-FLOOR)>.6)return false;
    if(inRoom(p))return true;
    if(p[0]>=WALL)return false;
    const eye=[SEAT.position[0],SEAT.position[1],1.2],head=[p[0],p[1],1.6],t=(eye[0]-WALL)/(eye[0]-head[0]),y=eye[1]+(head[1]-eye[1])*t,z=eye[2]+(head[2]-eye[2])*t;
    const through=([a,b,low,high])=>y>a&&y<b&&z>low&&z<high;
    return through(WINDOW)||doorOpen()&&through(DOOR);
  }
  // Asked for on the way down, so that he is there when the visitor is.
  function load(){
    return loading??=(async()=>{
      const father=family().people[0].body.motion,clips=[...father.actions].filter(([name])=>name!=="stand").map(([,action])=>action.getClip());
      const body=await dress(person,clips,father.receipt);
      person.body=body;person.arms=armsOf(body.bones);person.head=boneOf(body.bones,"Head");body.state.avatar.userData.outdoors=true;body.state.avatar.visible=false;
      as(person,()=>{
        Object.assign(state,{position:[...SEAT.position],yaw:SEAT.yaw,avatarYaw:SEAT.yaw,pitch:0,cameraGround:FLOOR,sitting:{...SEAT}});
        Object.assign(body.motion,{wasSeated:true,wasMoving:false,transition:null});body.motion.play("seated",.01);
      });
      const {reach}=family().routines,out=person.arms.map(arm=>arm.out);
      // The right hand by the mouse, the left one on the page of the register.
      person.bend={now:.16,goal:.16};
      for(const [arm,wish] of Object.entries(HANDS(out)))reach(person,+arm,wish);
      person.hands.forEach(hand=>{hand.w=1;});
      return true;
    })().catch(error=>{loading=null;person.failed=(person.failed||0)+1;console.error("The watchman could not come",error);return false;});
  }
  const HANDS=out=>Object.fromEntries(out.map((side,i)=>[i,side>0
    ?{at:()=>v([13.17,9.40,FLOOR+.768]),fingers:[-.28,-.05,1],back:[.12,1,.05],curl:.16,palm:.012,lift:0}
    :{at:()=>v([13.115,9.632,FLOOR+.778]),fingers:[-.04,-.12,1],back:[-.10,1,.10],curl:.26,palm:.020,lift:0}]));
  const frustum=new THREE.Frustum(),matrix=new THREE.Matrix4(),ball=new THREE.Sphere(v([13.5,9.66,FLOOR+.75]),.95);
  function choose(){
    const others=VIEWS.filter(view=>view!==person.view);let pick=Math.random()*others.reduce((sum,{often})=>sum+often,0);
    person.view=others.find(({often})=>(pick-=often)<=0)||others[0];person.left=random(...person.view.time);
  }
  function update(dt){
    const p=state.position,down=p[2]<FLOOR+4.5;
    if(!person.body){if(down&&core()?.ready&&family()?.people[0]?.body?.motion?.actions?.has("seated")&&!(person.failed>2))load();return;}
    const {avatar}=person.body.state,far=Math.hypot(p[0]-SEAT.position[0],p[1]-SEAT.position[1]),here=Math.abs(p[2]-FLOOR)<1.2&&p[0]>-.1&&(p[0]<WALL||inRoom(p));
    if(!here){avatar.visible=false;person.away+=dt;return;}
    const seen=sees(p);
    if(state.menu)return;
    // A look and a nod for somebody who comes by, once in a while also for the same person.
    if(person.greet!=null){if((person.greet+=dt)>(inRoom(p)?6:3.4))person.greet=null;}
    if(seen&&far<5.6){if(person.away>14&&person.greet==null)person.greet=0;person.away=0;person.near+=dt;}
    else{person.away+=dt;person.near=0;}
    // Who comes in is looked at in any case, but nodded to only once.
    const inside=inRoom(p);if(inside&&!person.inside&&person.greet==null)person.greet=1.6;person.inside=inside;
    if((person.left-=dt)<=0)choose();
    // Who stands in his room for longer gets another look now and then.
    if(inRoom(p)&&person.greet==null&&person.near>9&&Math.random()<dt/9)person.greet=2.4;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    const drawn=frustum.intersectsSphere(ball);person.wait+=dt;
    if(!drawn){avatar.visible=false;if(person.wait<.25)return;}
    else if(far>7&&person.wait<1/30)return;
    const time=Math.min(person.wait,.25);person.wait=0;
    const head=person.head.getWorldPosition(new THREE.Vector3()),eyes=v([p[0],p[1],p[2]+1.62*(state.size||1)]),side=Math.atan2(p[1]-SEAT.position[1],SEAT.position[0]-p[0]);
    const target=person.greet!=null&&Math.abs(side)<1.9?eyes:v(person.view.at);
    as(person,()=>{
      animate(false,time,0,new THREE.Vector3(0,0,-1),{target});avatar.visible=drawn;if(!drawn)return;
      family().routines.hands(person,time);
      // Up and down again: about nine degrees.
      const nod=person.greet!=null?.16*Math.max(0,Math.sin(clamp((person.greet-.7)/.85,0,1)*Math.PI))**2:0;
      if(nod>.002)person.head.quaternion.multiply(tilt(nod));
      person.head.updateMatrixWorld(true);
      updateFace(person.body,time,target,camera.position.distanceTo(head)<NEAR);
    });
    light(avatar,SEAT.position);
  }
  // The nod turns the head round the line from ear to ear, whichever way the bone lies.
  function tilt(angle){
    const side=new THREE.Vector3(1,0,0).applyQuaternion(state.avatar.getWorldQuaternion(new THREE.Quaternion())),inverse=person.head.getWorldQuaternion(new THREE.Quaternion()).invert();
    return new THREE.Quaternion().setFromAxisAngle(side.applyQuaternion(inverse),angle);
  }
  return {person,load,update,sees,seat:SEAT,look(name,seconds=30){person.view=VIEWS.find(view=>view.name===name)||person.view;person.left=seconds;},
    get people(){return person.body?.state.avatar.visible?[person]:[];},
    get status(){return {loaded:Boolean(person.body),shown:Boolean(person.body?.state.avatar.visible),view:person.view.name,greet:person.greet,away:person.away};}};
}
