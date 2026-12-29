// The family: who they are, where they start, what those do whom nobody controls, and the cartoon on the television.
// The app moves one body at a time. A person's "body" is everything that belongs to one of them; as(person,run) puts it on
// for a moment, so the app's own code for walking, sitting and feet moves the others too.
import * as THREE from "three";
import {armsOf,boneOf,handTurn,placeHand,sampleArm,turnTo} from "./gaze.mjs";
import {interactionCollision,move,stairHeight} from "./physics.mjs";
import {createRoutines} from "./routines.mjs";
import {NEAR as FACES,updateFace} from "./face.mjs";

// "lap": how far above the thighs the wrists rest on these clothes. Files lie in assets/.
export const PEOPLE=[
  {id:"father",name:"Father",height:1.778,lap:.15,model:"visitor.glb",motion:"motion.json"},
  {id:"mother",name:"Mother",height:1.65,lap:.155,model:"family/mother.glb",motion:"family/mother.json"},
  {id:"son",name:"Son",height:1.38,lap:.125,child:true,model:"family/son.glb",motion:"family/son.json"},
  {id:"daughter",name:"Daughter",height:1.22,lap:.145,child:true,model:"family/daughter.glb",motion:"family/daughter.json"},
];
// Lobby, lift and stairs beside the home on floor 4. Who isn't controlled never goes there: nobody would see them.
const CORE=[12.62,3.5,16.6,6.65],away=point=>point[2]<1.5&&point[0]>CORE[0]&&point[0]<CORE[2]&&point[1]>CORE[1]&&point[1]<CORE[3];
const WALK_RADIUS=.29,APART=.46,NEAR={standing:1.7,sitting:1.9};
const FIRE=/bbq|grill|tandoor|stove|hob|cooktop|burner|oven/i,FACING={N:0,E:Math.PI/2,S:Math.PI,W:-Math.PI/2};
const RAD=Math.PI/180,UP=new THREE.Vector3(0,1,0),clamp=THREE.MathUtils.clamp,smooth=t=>t*t*(3-2*t);
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle)),gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const level=(a,b)=>Math.abs(a[2]-b[2])<1.2,random=(from,to)=>from+Math.random()*(to-from);
const world=bone=>bone.getWorldPosition(new THREE.Vector3()),turned=bone=>bone.getWorldQuaternion(new THREE.Quaternion());

export function createFamily({state,keys,scene,camera,metadata,indian,doorItems,theater,as,animate,free,doorsBlock,open,notify,surface}){
  const people=[];let current=null;
  const find=id=>people.find(person=>person.id===id),itemOf=node=>doorItems.find(item=>item.node===node);
  const own=person=>person===current?state:person.body.state;
  const others=()=>people.filter(person=>person!==current);
  const standing=()=>others().filter(person=>!own(person).sitting);

  function add(person,body){
    const {bones}=body,jaw=jawOf(bones);
    // Cut-out strands of hair get soft edges from the multisampled picture.
    body.state.avatar.traverse(part=>{if(part.isMesh)for(const m of [part.material].flat())if(m.alphaTest>0)
      Object.assign(m,{alphaToCoverage:true,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.ZeroFactor,
        blendSrcAlpha:THREE.OneFactor,blendDstAlpha:THREE.OneFactor,blendEquationAlpha:THREE.MaxEquation});});
    people.push(Object.assign(person,{body,jaw,arms:armsOf(bones),head:boneOf(bones,"Head"),wait:0,passable:0,pressed:0,path:null,stuck:0,
      glance:{at:0,goal:0,left:random(1,4)}}));
    current??=person;
  }
  // The turn that opens the mouth: the axis of the jaw bone that lowers the lower lip most.
  function jawOf(bones){
    const bone=bones.find(({obj})=>/MJaw$/.test(obj.name))?.obj,lip=bones.find(({obj})=>/MBottomLip$/.test(obj.name))?.obj;
    if(!bone||!lip)return null;
    const rest=bone.quaternion.clone(),before=world(lip).y;let best=null,most=0;
    for(const axis of [[1,0,0],[0,1,0],[0,0,1]])for(const side of [-1,1]){
      const about=new THREE.Vector3(...axis).multiplyScalar(side);
      bone.quaternion.copy(rest).multiply(new THREE.Quaternion().setFromAxisAngle(about,5*RAD));bone.updateMatrixWorld(true);
      const drop=before-world(lip).y;if(drop>most){most=drop;best={bone,about};}
    }
    bone.quaternion.copy(rest);bone.updateMatrixWorld(true);
    return best;
  }

  const routines=createRoutines({away,bring:(person,seat)=>settleOn(person,seat),state,scene,metadata,indian,doorItems,doorsBlock,surface,people,current:()=>current,keepSeats});
  // ---- Who sits where ----------------------------------------------------------------------------------------------
  // The seats nobody else may use, and the recliners that keep their position. Call after any of the others changes.
  function keepSeats(){
    indian.taken.clear();indian.recliners.kept.clear();
    for(const person of others()){
      const seat=own(person).sitting;if(!seat)continue;
      indian.taken.add(seat.id);if(seat.recliner)indian.recliners.kept.add(seat.recliner);
    }
    for(const [person,id] of routines.booked)if(person!==current)indian.taken.add(id);
  }
  const television=()=>doorItems.find(item=>item.kind==="tv"&&item.floor==="F4");
  // The television on the floor at this height, in the duplex or in the home below that is open now.
  const beside=(z,item)=>Math.abs(z+1.15-item.pivot[2])<1.6,televisionAt=z=>doorItems.find(item=>item.kind==="tv"&&beside(z,item));
  // Where a seat is while somebody sits on it: a chair at a table has been moved in again.
  function placeOf(seat){
    const item=seat.carrier&&itemOf(seat.carrier),shift=item?item.seated-1:0;
    return item?[seat.position[0]+item.delta[0]*shift,seat.position[1]+item.delta[1]*shift,seat.position[2]]:seat.position;
  }
  // From the plan's "family", or, in a plan without it, two chairs that face each other and the sofa before the television.
  function startSeats(){
    const seats=indian.places().filter(seat=>seat.position[2]<1),found=new Map(),plan=metadata.layout.family;
    const open=seat=>[...found.values()].every(other=>other!==seat&&gap(placeOf(other),placeOf(seat))>=.5);
    const nearest=(list,far)=>list.filter(open).map(seat=>({seat,far:far(seat)})).sort((a,b)=>a.far-b.far)[0];
    if(plan)for(const {id} of people){
      const wish=plan[id];if(!wish?.at)continue;
      const best=nearest(seats.filter(seat=>Math.abs(wrap(seat.yaw-FACING[wish.faces]))<.5),seat=>gap(placeOf(seat),wish.at));
      if(best?.far<.6)found.set(id,best.seat);
    }
    if(!found.has("father")||!found.has("mother")){
      found.delete("father");found.delete("mother");
      const chairs=seats.filter(seat=>/dining/i.test(seat.name)),pairs=chairs.flatMap(a=>chairs.map(b=>({a,b,far:gap(a.position,b.position)})))
        .filter(({a,b})=>Math.abs(wrap(a.yaw-b.yaw))>3).sort((x,y)=>x.far-y.far);
      if(pairs[0]){found.set("father",pairs[0].a);found.set("mother",pairs[0].b);}
    }
    const screen=television(),sofas=seats.filter(seat=>/sofa/i.test(seat.name));
    const off=seat=>screen?Math.abs(wrap(seat.yaw-Math.atan2(screen.pivot[0]-seat.position[0],screen.pivot[1]-seat.position[1]))):0;
    for(const id of ["son","daughter"])if(!found.has(id)){
      const other=found.get(id==="son"?"daughter":"son"),best=nearest(sofas.filter(seat=>off(seat)<.6),seat=>off(seat)+(other?gap(seat.position,other.position)+Math.abs(wrap(seat.yaw-other.yaw)):0));
      if(best)found.set(id,best.seat);
    }
    return found;
  }
  function settleOn(person,seat){
    as(person,body=>{
      const item=seat.carrier?itemOf(seat.carrier):null;
      if(item){item.progress=item.target=1;item.v=0;}
      const places=seat.anchors.flatMap(anchor=>anchor.standPoints.map(point=>({anchor,point})));
      const {anchor,point}=places.find(({point})=>free(point))||places[0];
      const sitting={...seat,...anchor,standPoint:point,approachYaw:Math.atan2(point[0]-anchor.position[0],point[1]-anchor.position[1])};
      if(item){item.progress=item.target=item.seated;sitting.home={position:sitting.position,front:sitting.front};
        const shift=item.seated-1,moved=p=>[p[0]+item.delta[0]*shift,p[1]+item.delta[1]*shift,p[2]];
        sitting.position=moved(sitting.position);sitting.front=moved(sitting.front);}
      indian.hold={turn:item?1:0,used:item};
      Object.assign(state,{position:[...sitting.position],yaw:seat.yaw,avatarYaw:seat.yaw,pitch:.12,sitting});
      Object.assign(body.motion,{wasSeated:true,wasMoving:false,transition:null});body.motion.play("seated",.01);
    });
  }
  // Everybody to the place where the visit starts. Who has no seat there stands near the father.
  function start({away=false}={}){
    const seats=startSeats();
    for(const person of people){
      if(away&&person===current)continue;
      const seat=seats.get(person.id);if(seat){settleOn(person,seat);routines.home(person,seat);continue;}
      if(person===current)continue;
      const home=away?[9.7,5.35,0]:[...state.position],spot=[.8,1.1,1.4].flatMap(far=>[...Array(8).keys()].map(i=>[home[0]+far*Math.sin(i*.785),home[1]+far*Math.cos(i*.785),home[2]]))
        .find(point=>free(point)&&others().every(other=>gap(own(other).position,point)>.6));
      as(person,()=>Object.assign(state,{position:spot||home,yaw:0,avatarYaw:0}));
    }
    const screen=television();if(screen)screen.target=screen.progress=1;
    keepSeats();
    // The first view: from behind him, with the others in it.
    const to=others().filter(person=>level(own(person).position,state.position))
      .map(person=>Math.atan2(own(person).position[0]-state.position[0],own(person).position[1]-state.position[1]));
    if(to.length&&!away){const turns=to.map(yaw=>wrap(yaw-to[0]));state.yaw=to[0]+(Math.min(...turns)+Math.max(...turns))/2;}
  }

  // The father without the others: at the usual place, or, where furniture stands there now, at the nearest open one.
  function alone(){
    const home=[...state.position];if(free(home))return;
    const spots=[...Array(20).keys()].flatMap(ring=>[...Array(16).keys()].map(i=>[home[0]+(ring+1)*.15*Math.sin(i*Math.PI/8),home[1]+(ring+1)*.15*Math.cos(i*Math.PI/8),home[2]]));
    const spot=spots.find(point=>free(point)&&openness(point)>6)||spots.find(free);if(spot)state.position=spot;
  }

  // ---- Making room -------------------------------------------------------------------------------------------------
  // Whether somebody who stands there stops him on his way to "point". Only ever on the way towards them.
  const blocks=point=>standing().some(person=>{
    const at=own(person).position,far=gap(at,point);
    return !(person.passable>0)&&level(at,point)&&far<APART&&far<gap(at,state.position)-1e-6;
  });
  const openness=point=>[...Array(8).keys()].filter(i=>free([point[0]+.42*Math.sin(i*.785),point[1]+.42*Math.cos(i*.785),point[2]])).length;
  const narrow=point=>point[2]>.01&&point[2]<2.99||[0,1,2,3].some(i=>[-1,1].every(side=>
    !free([point[0]+side*.35*Math.sin(i*.785),point[1]+side*.35*Math.cos(i*.785),point[2]])));
  // Whether a place lies anywhere in the way of a door: the whole swing in steps of at most 6 degrees, or the whole slide.
  const roomDoor=item=>(item.kind==="door"&&!item.subtype||item.kind==="slider")&&item.solid!==false;
  function inSwing(point,radius=.33){
    return doorItems.some(item=>{
      if(!roomDoor(item))return false;
      const n=Math.max(8,Math.ceil(Math.abs(item.angle||0)/.1));
      for(let i=0;i<=n;i++)if(interactionCollision(point,item,i/n,radius))return true;
      return false;
    });
  }
  // The way to the nearest roomy place out of his way: "from" is where he is, "heading" where he wants to go, "avoid" a
  // door that needs the place.
  // STEP: the grid. PASS: how close the way may lead past him.
  function wayAside(person,{from,heading=null,avoid=null},STEP=.16,PASS=.5){
    const start=own(person).position,cells=new Map(),queue=[];
    const reach=(i,j,z,far,before)=>{const cell={point:[start[0]+i*STEP,start[1]+j*STEP,z],i,j,far,before};cells.set(i+","+j,cell);queue.push(cell);};
    const clear=point=>free(point)&&!away(point)&&others().every(other=>other===person||gap(own(other).position,point)>.55);
    const past=(point,before)=>gap(point,from)>PASS-1e-6||gap(point,from)>gap(before,from);
    const beside=point=>{
      if(!heading)return Infinity;
      const x=point[0]-from[0],y=point[1]-from[1];
      return x*heading[0]+y*heading[1]<-.2?Infinity:Math.abs(x*heading[1]-y*heading[0]);
    };
    // Off the stairs altogether, however far that is.
    const limit=start[2]>.01&&start[2]<2.99?8:3.6;let best=null,most=-Infinity;reach(0,0,start[2],0,null);
    for(let n=0;n<queue.length;n++){
      const cell=queue[n],{point,i,j,far}=cell;
      if(far>.2&&8*.3-far>most&&gap(point,from)>.8&&beside(point)>.65&&!(point[2]>.01&&point[2]<2.99)&&!(avoid&&(interactionCollision(point,avoid,1,WALK_RADIUS)||interactionCollision(point,avoid,0,WALK_RADIUS)))&&openness(point)*.3-far>most&&!inSwing(point)){
        const worth=openness(point)*.3-far;if(worth>most){most=worth;best=cell;}
      }
      if(far>limit)continue;
      for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1]]){
        if(cells.has((i+di)+","+(j+dj)))continue;
        const x=start[0]+(i+di)*STEP,y=start[1]+(j+dj)*STEP,z=stairHeight(x,y,point[2]);
        if(Math.abs(z-point[2])<=.24&&clear([x,y,z])&&past([x,y],point))reach(i+di,j+dj,z,far+STEP,cell);
      }
    }
    if(!best)return null;
    const cellsBack=[];for(let cell=best;cell?.before;cell=cell.before)cellsBack.unshift(cell.point);
    // Straight lines instead of steps, where they are free.
    const path=[];let at=start,i=0;
    const straight=(a,b)=>{const n=Math.ceil(gap(a,b)/.08);let last=a;for(let k=1;k<=n;k++){const t=k/n,point=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]];if(!clear(point)||!past(point,last))return false;last=point;}return Math.abs(a[2]-b[2])<.01;};
    while(i<cellsBack.length){
      let last=i;for(let k=cellsBack.length-1;k>i;k--)if(straight(at,cellsBack[k])){last=k;break;}
      path.push(cellsBack[last]);at=cellsBack[last];i=last+1;
    }
    return path;
  }
  // Asks somebody who stands to step aside. Where there is no room for that, he can pass for a while, so that nobody is
  // ever locked in.
  function askAside(person,why){
    if(person.path||person.passable>0||own(person).sitting)return;
    // Where he leaves little room, on a finer grid and closer past him.
    person.path=wayAside(person,why)||wayAside(person,why,.08,.38);person.stuck=0;if(person.path&&routines.busy(person))routines.pause(person);if(!person.path&&!why.firm)person.passable=2.5;
  }
  const clearSpot=point=>{for(const person of standing())if(level(own(person).position,point)&&gap(own(person).position,point)<.75)askAside(person,{from:point});};
  // Whether a door, drawer or chair has to wait for somebody anywhere on the rest of its way.
  function holds(item){
    const way=[1,2,3,4,5,6,7,8].map(i=>item.progress+(item.target-item.progress)*i/8);
    // A door that shuts waits also for somebody who has no way out yet: otherwise it would go through them.
    const shutting=roomDoor(item)&&item.target<item.progress;
    const person=standing().find(person=>{
      const at=own(person).position;
      return (shutting||!(person.passable>0))&&!interactionCollision(at,item,item.progress,.2)&&way.some(part=>interactionCollision(at,item,part,.24));
    });
    if(!person)return false;
    askAside(person,{from:state.position,avoid:item});return shutting||Boolean(person.path);
  }
  function wayWanted(){
    const seat=state.seatApproach?.stage==="walk"&&state.seatApproach.seat;
    let x,y;
    if(seat){x=seat.standPoint[0]-state.position[0];y=seat.standPoint[1]-state.position[1];}
    else if(!state.sitting){
      const side=keys.has("KeyD")-keys.has("KeyA")+state.touchWalk[0],ahead=keys.has("KeyW")-keys.has("KeyS")+state.touchWalk[1];
      x=ahead*Math.sin(state.yaw)+side*Math.cos(state.yaw);y=ahead*Math.cos(state.yaw)-side*Math.sin(state.yaw);
    }
    const length=Math.hypot(x,y);return length>.01?[x/length,y/length]:null;
  }

  // ---- What the others do ------------------------------------------------------------------------------------------
  // The parents talk in turns while they sit near each other. Whoever is controlled only listens.
  const speech={who:null,last:null,left:2.5,clock:0,gesture:null};
  function talk(dt){
    const pair=[find("father"),find("mother")];
    const near=pair.every(Boolean)&&pair.every(person=>own(person).sitting)&&level(own(pair[0]).position,own(pair[1]).position)&&gap(own(pair[0]).position,own(pair[1]).position)<2.4;
    speech.near=near;speech.clock+=dt;
    if(!near){speech.who=speech.gesture=null;speech.left=1.5;return;}
    if((speech.left-=dt)>0)return;
    if(speech.who){speech.last=speech.who;speech.who=null;speech.left=random(.5,2.2);return;}
    const able=pair.filter(person=>person!==current),next=able.find(person=>person!==speech.last)||able[0];
    speech.who=next;speech.left=random(1.8,4.6);
    if(Math.random()<.6)speech.gesture={who:next,arm:Math.random()<.65?1:0,t:0,time:Math.min(speech.left+.8,random(2.2,3.4))};
  }
  function lookedAt(person){
    if(!own(person).sitting)return null;
    const pair=["father","mother"];
    if(pair.includes(person.id)){const other=find(pair.find(id=>id!==person.id));return speech.near?world(other.head):null;}
    const screen=televisionAt(own(person).position[2]);
    return screen?.target>.5&&gap(own(person).position,screen.pivot)<6?new THREE.Vector3(screen.pivot[0],screen.pivot[2],-screen.pivot[1]):null;
  }
  // Somebody who was away and comes in: a look and a small nod.
  const greeting=person=>person.greet!=null&&person.greet<2.6?world(current.head):null;
  function notice(person,dt){
    const at=own(person).position,far=gap(at,state.position);
    if(person.greet!=null&&(person.greet+=dt)>2.6)person.greet=null;
    if(!level(at,state.position)||far>5.5){person.away=(person.away||0)+dt;return;}
    if(far<3.6&&person.away>20&&open(world(person.head),world(current.head))){person.away=0;person.greet=0;}
    else if(far<3.6&&!(person.away>20))person.away=0;
  }
  // The head towards a point, for those who stand, and the nod.
  function turnHead(person,dt){
    const eyes=greeting(person)||routines.eyes(person),face=person.face??=new THREE.Vector2(),wish=new THREE.Vector2();
    if(eyes&&!own(person).sitting){
      const to=eyes.clone().sub(world(person.head)).applyQuaternion(turned(state.avatar).invert());
      wish.set(clamp(-Math.atan2(to.y,Math.hypot(to.x,to.z)),-.5,.62),clamp(Math.atan2(to.x,to.z),-1,1));
    }
    face.x=THREE.MathUtils.damp(face.x,wish.x,4.5,dt);face.y=THREE.MathUtils.damp(face.y,wish.y,4.5,dt);
    const nod=person.greet>.75&&person.greet<1.75?.15*Math.sin((person.greet-.75)*Math.PI)**2:0,x=face.x+nod-(person.tilt||0);
    if(Math.abs(x)+Math.abs(face.y)<.003)return;
    const side=new THREE.Vector3(1,0,0).applyQuaternion(turned(state.avatar)),neck=person.neck??=boneOf(person.body.bones,"Neck");
    // The shoulders hang from the neck bone, so they are put back after it turns, as in gaze.mjs.
    const held=(person.shoulders??=["LClavicle","RClavicle"].map(name=>boneOf(person.body.bones,name)).map(bone=>({bone,rest:bone.position.clone()}))).map(({bone})=>bone.matrixWorld.clone());
    for(const [bone,share] of [[neck,.35],[person.head,.65]])
      turnTo(bone,new THREE.Quaternion().setFromAxisAngle(UP,face.y*share).multiply(new THREE.Quaternion().setFromAxisAngle(side,x*share)).multiply(turned(bone)));
    const back=neck.matrixWorld.clone().invert(),scale=new THREE.Vector3();
    person.shoulders.forEach(({bone},i)=>back.clone().multiply(held[i]).decompose(bone.position,bone.quaternion,scale));neck.updateMatrixWorld(true);
  }
  // After the body is posed: a mouth that speaks, a hand that helps, and a head that looks around while standing.
  function express(person,dt){
    const {avatar,avatarYaw,size}=state,around=turned(avatar),mine=(x,y,z)=>new THREE.Vector3(x,y,z).applyQuaternion(around);
    if(speech.who===person&&person.jaw){
      const t=speech.clock,open=Math.max(0,.5+.5*Math.sin(t*12+2*Math.sin(t*3.7)))*(.6+.4*Math.sin(t*1.9));
      person.jaw.bone.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(person.jaw.about,open*3.5*RAD*Math.min(1,speech.left*3)));
      person.jaw.bone.updateMatrixWorld(true);
    }
    const gesture=speech.gesture?.who===person?speech.gesture:null;
    if(gesture){
      gesture.t+=dt;if(gesture.t>=gesture.time)speech.gesture=null;
      const w=smooth(clamp(Math.min(gesture.t,gesture.time-gesture.t)/.75,0,1)),arm=person.arms[gesture.arm],{out}=arm;
      if(w>.001){
        const from=sampleArm(arm),shoulder=world(arm.upper),beat=Math.sin(gesture.t*5.2);
        const by=(x,y,z)=>shoulder.clone().add(mine(x,y,z).multiplyScalar(size)),high=by(out*.06,-.27,.14),goal=by(-out*.02,-.24+.018*beat,.30);
        // Up along the chest first, so that the hand passes the edge of the table.
        const target=from.wrist.clone().multiplyScalar((1-w)*(1-w)).addScaledVector(high,2*w*(1-w)).addScaledVector(goal,w*w);
        placeHand(arm,{target,turn:from.turn.clone().slerp(handTurn(mine(-out*.3,.28,1),mine(out*.8,-.45+.1*beat,.15)),w),bend:from.bend.clone().lerp(mine(out*.55,-1,-.35),w)});
      }
    }
    if(!own(person).sitting&&!person.path&&!routines.busy(person)){
      const look=person.glance;look.left-=dt;
      if(look.left<=0){
        const at=own(person).position,near=level(at,current.at)&&gap(at,current.at)<3,to=wrap(Math.atan2(current.at[0]-at[0],current.at[1]-at[1])-avatarYaw);
        look.goal=near&&Math.abs(to)<1.1&&Math.random()<.6?to*.75:Math.random()<.5?0:random(-.55,.55);look.left=random(2,6);
      }
      look.at=THREE.MathUtils.damp(look.at,look.goal,2.6,dt);
      if(Math.abs(look.at)>.004)turnTo(person.head,new THREE.Quaternion().setFromAxisAngle(UP,-look.at).multiply(turned(person.head)));
    }else person.glance.at=0;
    turnHead(person,dt);
  }
  function walk(person,dt){
    const goal=person.path[0],from=state.position,x=goal[0]-from[0],y=goal[1]-from[1],far=Math.hypot(x,y);
    if(far<.04){person.path.shift();if(!person.path.length)person.path=null;return {moving:Boolean(person.path),distance:0,direction:new THREE.Vector3(Math.sin(state.avatarYaw),0,-Math.cos(state.avatarYaw))};}
    const step=Math.min(far,dt*1.05*(.5+.5*state.size));
    // Somebody at a counter stands closer to it than one can walk: the first centimetres lead away from there.
    state.position=free(from)?move(from,[x/far*step,y/far*step],metadata.colliders,doorsBlock,WALK_RADIUS):[from[0]+x/far*step,from[1]+y/far*step,from[2]];
    const distance=gap(from,state.position);
    if(distance<step*.3&&(person.stuck+=dt)>.4){person.path=null;person.passable=2.5;}
    state.yaw=Math.atan2(x,y);
    return {moving:distance>.0001,distance,direction:new THREE.Vector3(state.position[0]-from[0],0,from[1]-state.position[1]).normalize()};
  }
  // Eyes and lids are only worth the work where they can be seen.
  const watched=person=>person.head.getWorldPosition(new THREE.Vector3()).distanceTo(camera.position)<FACES;
  const frustum=new THREE.Frustum(),matrix=new THREE.Matrix4(),ball=new THREE.Sphere(new THREE.Vector3(),1.1);
  function update(dt){
    if(!current)return;
    current.at=state.position;for(const key of ["position","avatarYaw","avatar","sitting","seatApproach","avatarTransition"])current.body.state[key]=state[key];
    talk(dt);cartoon.update(dt);
    // Down in the building nobody sees them: they wait as they are until he is back.
    const below=state.position[2]<-1.5;for(const person of others())if(below)person.body.state.avatar.visible=false;
    if(below)return;
    if(!state.menu)routines.update(dt);
    for(const person of people)shades.update(person,own(person),dt);
    if(!state.menu&&routines.letting(current))as(current,()=>routines.hands(current,dt));
    if(!state.menu)as(current,()=>updateFace(current.body,dt,null,state.avatar.visible&&watched(current)));
    const wish=wayWanted();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const person of others()){
      const {position,sitting}=person.body.state,far=gap(position,state.position);
      person.passable=Math.max(0,person.passable-dt);
      if(!sitting&&wish&&level(position,state.position)&&far<.8&&((position[0]-state.position[0])*wish[0]+(position[1]-state.position[1])*wish[1])/Math.max(far,.01)>.35){
        // Who is busy stays for a moment: often he finds his own way round. Nobody is walked through before he has insisted.
        const busy=routines.busy(person);if((person.pressed+=dt)>(busy?1.1:.12))askAside(person,{from:[...state.position],heading:wish,firm:busy&&person.pressed<3});
      }else person.pressed=0;
      // Nobody stays standing in the way of a door.
      if(sitting||person.path||person.passable>0||routines.busy(person))person.inWay=0;
      else if((person.look=(person.look||0)-dt)<=0){person.look=.5;person.inWay=inSwing(position,.30)?(person.inWay||0)+.5:0;if(person.inWay>1){person.inWay=0;askAside(person,{from:[...state.position]});}}
      // Out of sight they move on four times a second, further away every other frame.
      person.wait+=dt;ball.center.set(position[0],position[2]+.9,-position[1]);
      const seen=frustum.intersectsSphere(ball);
      if(!state.menu)notice(person,dt);
      const busy=person.path||routines.busy(person);
      if(seen?far>7&&person.wait<1/40:person.wait<(busy?.08:.25))continue;
      const time=Math.min(person.wait,.25),target=lookedAt(person);person.wait=0;
      as(person,()=>{
        const way=!state.menu&&(person.path?walk(person,time):routines.step(person,time))||{moving:false,distance:0,direction:new THREE.Vector3(0,0,-1)};
        const looking=greeting(person)||routines.eyes(person)||target;
        animate(way.moving,time,way.distance,way.direction,{target:looking});
        if(!state.menu){express(person,time);routines.hands(person,time);updateFace(person.body,time,looking,seen&&watched(person));}
      });
    }
  }

  // ---- Switching ---------------------------------------------------------------------------------------------------
  // Those near enough to switch to, for the app's list of things in reach.
  function near(){
    const reach=state.sitting?NEAR.sitting:NEAR.standing;
    return others().map(person=>{
      const {position}=person.body.state,aim=world(person.head),x=position[0]-state.position[0],y=position[1]-state.position[1];aim.y-=.14;
      return {type:"person",person,aim,reach,distance:Math.hypot(x,y,position[2]-state.position[2]),
        facing:(x*Math.sin(state.yaw)+y*Math.cos(state.yaw))/Math.max(.01,Math.hypot(x,y))};
    });
  }
  // The app calls this once it wears the new person's body.
  function become(person){
    const last=current;current=person;current.at=state.position;Object.assign(person,{path:null,passable:0,pressed:0,greet:null});
    routines.end(person);Object.assign(last,{away:0});
    keepSeats();if(speech.who===person)speech.who=null;if(speech.gesture?.who===person)speech.gesture=null;
    if(!own(last).sitting&&(narrow(own(last).position)||inSwing(own(last).position)))
      askAside(last,{from:[...state.position]});
  }
  const forbids=entry=>Boolean(current?.child)&&(entry?.type==="fire"||Boolean(entry?.item)&&FIRE.test([entry.item.id,entry.item.node,entry.item.label].join(" ")));

  const shades=createSeatShades(surface,sitting=>sitting.recliner?indian.object({node:sitting.recliner.replace("#","/seat#")}):null);
  const cartoon=createCartoon({state,scene,television:()=>metadata.layout.family===false?null:televisionAt(state.position[2])||television(),theater,open,notify});
  return {people,add,start,alone,update,near,become,blocks,holds,clearSpot,forbids,keepSeats,routines,
    get current(){return current;},
    // For the theater and the room light.
    others:()=>others().map(({body:{state:{avatar,position,sitting}}})=>({avatar,position,sitting})),
    get status(){return {current:current?.id,talking:speech.who?.id||null,television:cartoon.status,routine:routines.status,
      people:people.map(person=>({id:person.id,position:[...own(person).position],yaw:own(person).avatarYaw,sitting:own(person).sitting?.id||null,steps:Boolean(person.path),passable:person.passable>0}))};}};
}

// ---- Shadow on the seat -----------------------------------------------------------------------------------------------
// A soft dark plane under whoever sits. It is laid over the cushion once and then belongs to the seat, so that it moves
// with a chair, the swing or a recliner. It multiplies, so that it can only darken, also on a dark seat. surface(points,depth,part) gives the first solid below each point: {y,object} or null;
// partOf(seat) the part to look at where the seat isn't among the solids.
function createSeatShades(surface,partOf){
  const WIDE=.72,LONG=.70,AHEAD=.05,N=12,DARK=.67,canvas=document.createElement("canvas");canvas.width=canvas.height=128;
  const pen=canvas.getContext("2d"),gradient=pen.createRadialGradient(64,64,4,64,64,63);
  for(const [at,a] of [[0,.9],[.4,.8],[.58,.5],[.76,.18],[.9,.04],[1,0]])gradient.addColorStop(at,`rgba(140,112,87,${a})`);
  pen.fillStyle=gradient;pen.fillRect(0,0,128,128);
  const map=new THREE.CanvasTexture(canvas),shades=new Map();map.colorSpace=THREE.SRGBColorSpace;
  function create(){
    const geometry=new THREE.PlaneGeometry(1,1,N,N),mesh=new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({map,vertexColors:true,transparent:true,
      opacity:0,depthWrite:false,blending:THREE.MultiplyBlending,premultipliedAlpha:true,toneMapped:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
    geometry.setAttribute("color",new THREE.BufferAttribute(new Float32Array((N+1)**2*4).fill(1),4));
    // The app gives everything in a room its light map and reflections. They would turn the shadow grey.
    for(const key of ["envMap","lightMap"])Object.defineProperty(mesh.material,key,{get:()=>null,set(){}});
    mesh.name="Seat shadow";mesh.renderOrder=2;mesh.userData.reflectionVisitor=true;mesh.raycast=()=>{};
    return {mesh,hip:new THREE.Vector3(),yaw:0,wait:0};
  }
  // Lays the plane over the seat. Where the seat ends or something stands on it, it is clear.
  function lay(shade,hip,{avatarYaw,size,sitting}){
    const {mesh}=shade,{position,color,uv}=mesh.geometry.attributes,ahead=[Math.sin(avatarYaw),-Math.cos(avatarYaw)],top=sitting.position[2]+sitting.height;
    const points=[...Array(position.count).keys()].map(i=>{
      const side=(uv.getX(i)-.5)*WIDE*size,far=((uv.getY(i)-.5)*LONG+AHEAD)*size;
      return new THREE.Vector3(hip.x+ahead[0]*far-ahead[1]*side,top+.2,hip.z+ahead[1]*far+ahead[0]*side);
    });
    const hits=surface(points,.34,partOf(sitting));if(!hits)return null;const near=hits.map((hit,i)=>({hit,far:Math.hypot(uv.getX(i)-.5,uv.getY(i)-.5)})).filter(({hit})=>hit).sort((a,b)=>a.far-b.far)[0]?.hit;
    if(!near)return false;
    mesh.removeFromParent();near.object.updateWorldMatrix(true,false);
    const inverse=near.object.matrixWorld.clone().invert();
    points.forEach((point,i)=>{
      const hit=hits[i],on=hit&&Math.abs(hit.y-near.y)<.07;
      point.y=(on?hit.y:near.y)+.004;point.applyMatrix4(inverse);position.setXYZ(i,point.x,point.y,point.z);color.setW(i,on?1:0);
    });
    position.needsUpdate=color.needsUpdate=true;mesh.geometry.computeBoundingSphere();
    near.object.add(mesh);mesh.updateMatrixWorld(true);
    shade.hip.copy(hip).applyMatrix4(inverse);shade.yaw=avatarYaw;return true;
  }
  return {update(person,state,dt){
    const {motion,bones}=person.body,rests=Boolean(state.sitting)&&!state.seatStandPending&&(motion.name==="seated"||motion.name==="sit"&&motion.elapsed>1.5);
    let shade=shades.get(person);
    if(!shade){if(!rests)return;shades.set(person,shade=create());shade.pelvis=boneOf(bones,"Pelvis");}
    const {mesh}=shade;shade.wait-=dt;
    if(rests&&shade.wait<=0){
      shade.wait=.3;
      const hip=world(shade.pelvis),moved=!mesh.parent||Math.abs(wrap(state.avatarYaw-shade.yaw))>.12||
        mesh.parent.localToWorld(shade.hip.clone()).setY(hip.y).distanceTo(hip)>.04;
      if(moved){const laid=lay(shade,hip,state);if(!laid)shade.wait=laid===null?.05:2;}
    }
    if(!mesh.parent)return;
    mesh.material.opacity=THREE.MathUtils.clamp(mesh.material.opacity+(rests?dt/.6:-dt/.35)*DARK,0,DARK);
    mesh.visible=mesh.material.opacity>.01;
    if(!rests&&!mesh.visible){mesh.removeFromParent();shade.wait=0;}
  }};
}

// ---- Television ------------------------------------------------------------------------------------------------------
// The theater's film on the living room's television, quietly. It stops while nobody can see it from where the visitor
// is, and while the theater plays. It must not compete with the rooms: a still picture is there from the start, and the
// film is asked for only when state.homeLoaded says that everything else has arrived. It goes on from that picture.
const STILL={url:new URL("./assets/family/cartoon.webp",import.meta.url).href,at:95};
const FILES=[["mp4",'video/mp4; codecs="avc1.64001f, mp4a.40.2"'],["webm",'video/webm; codecs="vp9, opus"']]
  .map(([end,type])=>({url:new URL("../versions/guided/theater/big-buck-bunny-720p."+end,import.meta.url).href,type}));
function createCartoon({state,scene,television,theater,open,notify}){
  let video=null,texture=null,mesh=null,shows=null,files=null,frames=0,shown=0,moves=0,away=9,pending=false,silent=false;
  const uniforms={movie:{value:null},still:{value:null},moves:{value:0},on:{value:0},shown:{value:0}};
  function build(item){
    const material=new THREE.ShaderMaterial({uniforms,toneMapped:false,transparent:true,depthWrite:false,
      vertexShader:"varying vec2 p;void main(){p=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:`varying vec2 p;uniform sampler2D movie,still;uniform float moves,on,shown;
      void main(){
        vec3 c=mix(texture2D(still,p).rgb,texture2D(movie,p).rgb,moves);c=mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,vec3(lessThanEqual(c,vec3(.04045))));
        gl_FragColor=vec4(c*on+vec3(.007,.011,.014)*(1.-on),shown);
        #include <colorspace_fragment>
      }`});
    mesh=new THREE.Mesh(new THREE.PlaneGeometry(...item.size),material);mesh.name="Television cartoon";mesh.renderOrder=1;
    mesh.visible=false;scene.add(mesh);
    new THREE.TextureLoader().load(STILL.url,picture=>{picture.colorSpace=THREE.NoColorSpace;picture.anisotropy=4;uniforms.still.value=picture;},
      undefined,()=>console.error("The cartoon's still picture could not be loaded; the television shows paintings until the film runs."));
  }
  // One picture for all televisions: it hangs on the one of the home the visitor is in.
  function hang(item){
    shows=item;mesh.scale.set(item.size[0]/mesh.geometry.parameters.width,item.size[1]/mesh.geometry.parameters.height,1);
    mesh.position.set(item.pivot[0],item.pivot[2],-item.pivot[1]);mesh.rotation.y=item.turn+Math.PI;mesh.translateZ(.003);
  }
  const count=()=>{frames++;video?.requestVideoFrameCallback(count);};
  function load(){
    if(!files){const probe=document.createElement("video");files=probe.requestVideoFrameCallback?FILES.filter(({type})=>probe.canPlayType(type)):[];}
    const file=files.shift();
    if(!file){video=null;files=[];console.error("The cartoon could not be loaded, so its still picture stays.");return;}
    const element=video=document.createElement("video");
    Object.assign(video,{playsInline:true,loop:true,preload:"auto",muted:true,src:file.url+"#t="+STILL.at});
    video.addEventListener("error",()=>{if(video===element)load();});
    texture?.dispose();texture=new THREE.VideoTexture(video);texture.colorSpace=THREE.NoColorSpace;
    texture.generateMipmaps=true;texture.minFilter=THREE.LinearMipmapLinearFilter;texture.anisotropy=4;
    uniforms.movie.value=texture;frames=0;video.requestVideoFrameCallback(count);
  }
  return {
    update(dt){
      const item=television();if(!item)return;
      if(!mesh)build(item);
      if(shows!==item)hang(item);
      const eyes=[state.position[0],state.position[1],state.position[2]+1.3],far=Math.hypot(eyes[0]-item.pivot[0],eyes[1]-item.pivot[1]);
      const seen=state.entered&&Math.abs(state.position[2]+1.15-item.pivot[2])<1.6&&far<14&&open(eyes,item.pivot);
      away=seen?0:away+dt;
      const wanted=item.target>.5&&away<1.2&&!theater()?.status.power&&!document.hidden&&!state.menu;
      if(wanted&&state.homeLoaded&&!video&&files?.length!==0)load();
      if(video){
        video.muted=!state.sound||silent;video.volume=.32*Math.max(0,1-far/10)**1.4;
        if(wanted&&video.paused&&!pending&&!video.error){
          const element=video;pending=true;
          element.play().catch(error=>{if(error.name==="NotAllowedError")silent=true;}).finally(()=>{pending=false;});
        }else if(!wanted&&!video.paused&&!pending)video.pause();
      }
      const runs=Boolean(video)&&frames>0;
      moves=clamp(moves+(runs?dt:-dt)/.6,0,1);shown=clamp(shown+(runs||uniforms.still.value?dt:-dt)/.6,0,1);
      uniforms.moves.value=uniforms.still.value?smooth(moves):1;uniforms.on.value=item.progress;uniforms.shown.value=smooth(shown);mesh.visible=item.progress>0&&shown>0;
    },
    get status(){return {on:Boolean(television()?.target>.5),playing:Boolean(video)&&!video.paused,time:video?.currentTime||0,frames,shown,still:Boolean(uniforms.still.value)&&moves<1,volume:video?.muted?0:video?.volume||0};},
  };
}
