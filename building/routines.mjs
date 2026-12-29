// What the family does by itself. Now and then one of those whom nobody controls gets up, walks somewhere, does something
// ordinary there and comes back to sit down.
// A routine is a generator that runs inside the person's own body (family.mjs puts it on for a moment): every "yield" is
// one step of time. It yields the way walked in it, or nothing while standing, and gets the next step's seconds back.
// So it can end at any moment, wherever the person is: stop() just forgets it.
import * as THREE from "three";
import {blocked,interactionCollision,move,stairHeight} from "./physics.mjs";
import {boneOf,handTurn,placeHand,sampleArm,turnTo} from "./gaze.mjs";

const RADIUS=.29,CELL=.12,ROOMY=.42,PACE=1.02,GAIN=1.5,PATIENCE=20;   // PATIENCE: seconds somebody waits where the way is blocked
const FIRST=[35,55],PAUSE=[90,170];                 // seconds before the first routine, and between two
const RAD=Math.PI/180,clamp=THREE.MathUtils.clamp,damp=THREE.MathUtils.damp,smooth=t=>t*t*(3-2*t);
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle)),gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const random=(from,to)=>from+Math.random()*(to-from),pick=list=>list[Math.floor(Math.random()*list.length)];
const V=(x=0,y=0,z=0)=>new THREE.Vector3(x,y,z),v=(x,y,z)=>new THREE.Vector3(x,z,-y),Q=()=>new THREE.Quaternion();
const world=bone=>bone.getWorldPosition(V()),turned=bone=>bone.getWorldQuaternion(Q());
const heading=yaw=>new THREE.Vector3(Math.sin(yaw),0,-Math.cos(yaw)),bearing=(a,b)=>Math.atan2(b[0]-a[0],b[1]-a[1]);

export function createRoutines({away=()=>false,bring=()=>{},state,scene,metadata,indian,doorItems,doorsBlock,surface,people,current,keepSeats}){
  // Inside a routine "state" is the person's own. Everybody else's, the visitor's too, is in their body.
  const own=person=>person.body.state,seatsKept=person=>{own(person).sitting=state.sitting;keepSeats();};
  const homes=new Map(),booked=new Map(),others=person=>people.filter(one=>one!==person);
  const itemOf=node=>doorItems.find(item=>item.node===node);
  let next=random(...FIRST),last=null,active=null;

  // ---- The floor -----------------------------------------------------------------------------------------------------
  // The doors between rooms: a way may go through them, whether they stand open or not. Not the front door.
  const roomDoors=()=>doorItems.filter(item=>item.floor==="F4"&&item.kind==="door"&&!item.subtype&&!item.locked&&!item.machine&&
    item.solid!==false&&(item.z1??3)-(item.z0??0)>1.7&&!/entrance/i.test(item.node||item.id));
  // The front door only leads home: for somebody who was left standing in the lobby.
  const frontDoor=()=>doorItems.filter(item=>item.floor==="F4"&&item.kind==="door"&&!item.locked&&/entrance/i.test(item.node||item.id));
  const doorsFor=point=>away(point)?[...roomDoors(),...frontDoor()]:roomDoors();
  const leavesOf=door=>door.pair?doorItems.filter(item=>item.pair===door.pair):[door];
  const solids=new Map();
  // Walls and furniture, which never move: each place is asked only once.
  function wall(x,y,z,radius){
    const key=Math.round(x*200)+","+Math.round(y*200)+","+Math.round(z*20)+","+radius;
    let hit=solids.get(key);if(hit===undefined)solids.set(key,hit=blocked([x,y,z],metadata.colliders,radius));
    return hit;
  }
  // What stands in the way now: the moving furniture as it is, the doors as they are when open, and people who stand.
  // passing: without the people, for the way somebody would take if nobody stood there.
  function obstacles(person,passing=false){
    const doors=new Set(doorsFor(state.position)),items=doorItems.filter(item=>item.floor==="F4"&&item.solid!==false&&item.kind!=="swing"&&(item.z0??0)<1.75).map(item=>({item,at:doors.has(item)?1:item.progress}));
    const bodies=passing?[]:others(person).filter(one=>!own(one).sitting).map(one=>[own(one).position,one===current()?.58:.52]);
    // Out of the lobby, but not into it: somebody may have been left standing there.
    const home=!away(state.position);
    return (x,y,z,radius)=>home&&away([x,y,z])||wall(x,y,z,radius)||items.some(({item,at})=>interactionCollision([x,y,z],item,at,radius))||
      bodies.some(([at,far])=>Math.abs(at[2]-z)<1.2&&Math.hypot(at[0]-x,at[1]-y)<far);
  }
  // The shortest comfortable way to a place, as points close together, or null. It keeps to the middle of passages.
  // Asked a little at a time, so that no frame waits for it.
  function* route(person,goal,passing=false){
    for(const cell of [CELL,CELL*.55]){const line=yield* search(person,goal,cell,passing);if(line)return line;}
    return null;
  }
  function* search(person,goal,STEP,passing=false){
    const shut=obstacles(person,passing),from=state.position,start=[0,0],cells=new Map(),heap=[];
    if(shut(goal[0],goal[1],goal[2],RADIUS))return null;                 // somebody or something is on the place itself
    const push=cell=>{let i=heap.push(cell)-1;while(i){const up=(i-1)>>1;if(heap[up].f<=cell.f)break;heap[i]=heap[up];i=up;}heap[i]=cell;};
    const pop=()=>{const top=heap[0],end=heap.pop();if(heap.length){let i=0;for(;;){let k=2*i+1;if(k>=heap.length)break;if(k+1<heap.length&&heap[k+1].f<heap[k].f)k++;if(heap[k].f>=end.f)break;heap[i]=heap[k];i=k;}heap[i]=end;}return top;};
    const add=(i,j,z,g,before)=>{
      const key=i+","+j,old=cells.get(key);if(old&&old.g<=g+1e-6)return;
      const point=[from[0]+i*STEP,from[1]+j*STEP,z],cell={i,j,g,f:g+gap(point,goal),point,before,done:false};cells.set(key,cell);push(cell);
    };
    const near=new Map(),tight=(key,x,y,z)=>{let hit=near.get(key);if(hit===undefined)near.set(key,hit=shut(x,y,z,ROOMY));return hit;};
    add(...start,from[2],0,null);let count=0,found=null;
    while(heap.length){
      const cell=pop();if(cell.done||cells.get(cell.i+","+cell.j)!==cell)continue;cell.done=true;
      if(gap(cell.point,goal)<STEP*1.5&&Math.abs(cell.point[2]-goal[2])<.3&&[.25,.5,.75,1].every(t=>!shut(cell.point[0]+(goal[0]-cell.point[0])*t,cell.point[1]+(goal[1]-cell.point[1])*t,goal[2],RADIUS))){found=cell;break;}
      if(++count>26000)return null;
      if(count%220===0)yield;
      for(const [di,dj] of [[1,0],[-1,0],[0,1],[0,-1],[1,1],[1,-1],[-1,1],[-1,-1]]){
        const i=cell.i+di,j=cell.j+dj,key=i+","+j,known=cells.get(key);if(known?.done||known===null)continue;
        const x=from[0]+i*STEP,y=from[1]+j*STEP,z=stairHeight(x,y,cell.point[2]);
        if(Math.abs(z-cell.point[2])>.24||shut(x,y,z,RADIUS)){if(!di||!dj)cells.has(key)||cells.set(key,null);continue;}
        if(di&&dj&&(shut(x,cell.point[1],z,RADIUS)||shut(cell.point[0],y,z,RADIUS)))continue;
        add(i,j,z,cell.g+STEP*Math.hypot(di,dj)*(tight(key,x,y,z)?1.7:1),cell);
      }
    }
    if(!found)return null;
    const rough=[];for(let cell=found;cell;cell=cell.before)rough.unshift(cell.point);
    rough[0]=[...from];rough[rough.length-1]=[...goal];
    // Straight lines where they are as free, then rounded corners.
    const free=(a,b,radius)=>{const n=Math.ceil(gap(a,b)/.06);for(let k=1;k<n;k++){const t=k/n;if(shut(a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2],radius))return false;}return Math.abs(a[2]-b[2])<.01;};
    const corners=[rough[0]];let at=0;
    while(at<rough.length-1){
      let far=at+1;
      for(const radius of [.38,.31]){for(let k=Math.min(rough.length-1,at+Math.round(5.2/STEP));k>at+1;k-=k-at>12?3:1){if(free(rough[at],rough[k],radius)){far=k;break;}if(k%4===0)yield;}if(far>at+1)break;}
      corners.push(rough[far]);at=far;yield;
    }
    const line=[];
    for(let k=1;k<corners.length;k++){const a=corners[k-1],b=corners[k],n=Math.max(1,Math.round(gap(a,b)/.05));for(let i=0;i<n;i++)line.push(a.map((value,axis)=>value+(b[axis]-value)*i/n));}
    line.push(corners.at(-1));
    for(let round=0;round<6;round++)for(let k=1;k<line.length-1;k++){
      const q=[(line[k-1][0]+2*line[k][0]+line[k+1][0])/4,(line[k-1][1]+2*line[k][1]+line[k+1][1])/4,line[k][2]];
      if(!shut(...q,.30))line[k]=q;
    }
    return line;
  }

  // ---- Walking -------------------------------------------------------------------------------------------------------
  // Somebody who stands or walks right ahead. A little nearer than a way may pass them (see obstacles), or she would plan
  // the way past them and stop on it again and again.
  const ahead=(person,point)=>others(person).some(one=>{
    const {position,sitting}=own(one);
    return !sitting&&Math.abs(position[2]-point[2])<1.2&&gap(position,point)<(one===current()?.54:.48)&&gap(position,point)<gap(position,state.position)+.01;
  });
  // The whole way of a leaf, in steps of at most 6 degrees: some open 170 degrees.
  const sweeps=(leaf,at,radius)=>{const n=Math.max(4,Math.ceil(Math.abs(leaf.angle||0)/.1));for(let i=0;i<=n;i++)if(interactionCollision(at,leaf,i/n,radius))return true;return false;};
  const inSweep=(leaves,at,radius)=>leaves.some(leaf=>sweeps(leaf,at,radius));
  function* rest(seconds){for(let t=0;t<seconds;)t+=yield;}
  // Turns on the spot, at a natural speed: the recorded turning steps play meanwhile.
  function* face(yaw,limit=.06){
    for(let t=0;t<4;){
      const off=wrap(yaw-state.avatarYaw);if(Math.abs(off)<limit)return;
      t+=yield {moving:true,distance:0,direction:heading(state.avatarYaw+clamp(off,-.30,.30))};
    }
  }
  // Opens a door from outside its sweep. False when somebody is in its way.
  function* openDoor(person,leaves){
    try{return yield* pullOpen(person,leaves);}finally{drop(person,1);}
  }
  function* pullOpen(person,leaves){
    const middle=leaves.map(leaf=>[(leaf.rect[0]+leaf.rect[2])/2,(leaf.rect[1]+leaf.rect[3])/2]),at=[0,1].map(axis=>middle.reduce((sum,point)=>sum+point[axis],0)/middle.length);
    yield* face(bearing(state.position,at),.2);
    for(let t=0;people.some(one=>one!==person&&!own(one).sitting&&inSweep(leaves,own(one).position,.30));){t+=yield;if(t>5)return false;}
    // The hand goes to the handle where that is near enough, which is the case on the side a door swings away from.
    const leaf=leaves[0],[x0,y0,x1,y1]=leaf.rect,along=x1-x0>y1-y0,end=[[x0,y0],[x1,y1]].sort((a,b)=>gap(b,leaf.pivot)-gap(a,leaf.pivot))[0];
    const grip=along?[end[0]+Math.sign(leaf.pivot[0]-end[0])*.08,(y0+y1)/2]:[(x0+x1)/2,end[1]+Math.sign(leaf.pivot[1]-end[1])*.08];
    const near=gap(grip,state.position)<.74*(.35+.65*state.size)+.16;
    if(near){reach(person,1,{at:()=>v(...grip,(state.position[2]||0)+1.0*(.55+.45*state.size)),fingers:[-.15,.25,1],back:[-.35,1,-.1],curl:.35});yield* rest(.55);}
    for(const one of leaves)one.target=1;
    if(near){yield* rest(.18);drop(person,1);}
    for(let t=0;leaves.some(one=>one.progress<.975);){
      t+=yield;if(t>6||leaves.some(one=>one.target<1))return false;
    }
    leaves.opened=person.clock;leaves.through=false;leaves.waited=0;if(!(person.doors??=[]).includes(leaves))person.doors.push(leaves);
    return true;
  }
  // Out of a door's way, to the nearest free place on this side of it.
  function* stepOut(person,leaves){
    const from=state.position,out=away(from),shut=(x,y)=>!out&&away([x,y,from[2]])||wall(x,y,from[2],RADIUS)||doorsBlock([x,y,from[2]]);let best=null;
    for(let far=.1;far<1.9&&!best;far+=.1)for(let k=0;k<16&&!best;k++){
      const x=Math.sin(k*Math.PI/8),y=Math.cos(k*Math.PI/8),point=[from[0]+x*far,from[1]+y*far,from[2]];
      if(inSweep(leaves,point,.36)||!clearAt(person,point))continue;
      let free=true;for(let d=.05;d<far&&free;d+=.05)free=!shut(from[0]+x*d,from[1]+y*d);
      if(free)best=point;
    }
    if(!best)return false;
    const n=Math.max(2,Math.round(gap(from,best)/.05));
    return (yield* follow(person,[...Array(n+1).keys()].map(i=>from.map((value,axis)=>value+(best[axis]-value)*i/n))))==="there";
  }
  // Before somebody waits: not in the way of any door.
  function* leaveSwing(person){
    for(const leaf of doorItems)if((leaf.kind==="door"&&!leaf.subtype||leaf.kind==="slider")&&leaf.solid!==false&&sweeps(leaf,state.position,.31)){yield* stepOut(person,leavesOf(leaf));return;}
  }
  // Doors this person has opened go shut again behind them, unless somebody else is near.
  function shutBehind(person){
    person.doors=(person.doors||[]).filter(leaves=>{
      if(leaves.some(leaf=>leaf.target<1))return false;
      // Only once they have gone through, or have changed their mind.
      if(!leaves.through&&leaves.some(leaf=>interactionCollision(state.position,leaf,0,.12)))leaves.through=true;
      if(!leaves.through&&person.clock-leaves.opened<9)return true;
      if(inSweep(leaves,state.position,.36))return true;
      const [x0,y0,x1,y1]=leaves[0].rect,middle=[(x0+x1)/2,(y0+y1)/2];
      if(people.some(one=>one!==person&&!own(one).sitting&&gap(own(one).position,middle)<1.7)){leaves.waited=(leaves.waited||0)+1;return leaves.waited<600;}
      for(const leaf of leaves)leaf.target=0;
      return false;
    });
  }
  // Walks to a place. True once there; false when it can't be reached for now.
  function* go(person,goal){
    // Whoever has just waited in vain doesn't wait again for the next bed or seat.
    let since=null;const patience=person.clock-(person.gave??-99)<45?0:PATIENCE;
    for(let tries=0;tries<9;tries++){
      if(gap(state.position,goal)<.03)return true;
      const line=yield* route(person,goal);
      if(!line){
        // Somebody stands in the only way: up to them, a look, some patience, and then back.
        since??=person.clock;if(person.clock-since>=patience){person.gave=person.clock;break;}
        const near=yield* route(person,goal,true);
        if(near)yield* follow(person,near);
        yield* leaveSwing(person);
        const one=current(),at=own(one).position;
        if(gap(at,state.position)<1.8){lookFor(person,world(one.head));yield* face(bearing(state.position,at),.5);}
        yield* rest(2.4);lookFor(person,null);continue;
      }
      if((yield* follow(person,line))==="there")return true;
      yield* leaveSwing(person);yield* rest(random(.3,.8));
    }
    person.gave=person.clock;
    return false;
  }
  function* follow(person,line){
    const crossings=[];
    for(const leaf of doorsFor(state.position)){
      const at=line.findIndex(point=>interactionCollision(point,leaf,0,.12));
      if(at<0||crossings.some(({leaves})=>leaves.includes(leaf)))continue;
      const leaves=leavesOf(leaf);let wait=at;while(wait>0&&inSweep(leaves,line[wait],.33))wait--;
      crossings.push({at,wait,leaves});
    }
    crossings.sort((a,b)=>a.at-b.at);
    const end=line.length-1,start=bearing(state.position,line[Math.min(8,end)]);let at=0,speed=0,held=0,lost=0;
    if(Math.abs(wrap(start-state.avatarYaw))>1.1)yield* face(start,.5);
    let dt=yield;
    while(true){
      // How far along the line: never back.
      let best=Infinity;for(let k=at;k<=Math.min(end,at+14);k++){const far=gap(line[k],state.position);if(far<best-1e-6){best=far;at=k;}}
      if(best>.45)return "lost";
      const left=gap(state.position,line[end]);
      if(at>=end-2&&left<.02){state.position=[line[end][0],line[end][1],state.position[2]];return "there";}
      const door=crossings.find(crossing=>!crossing.done&&at<=crossing.at);
      let stop=end;
      if(door){
        if(door.leaves.every(leaf=>leaf.progress>.975&&leaf.target===1))door.done=true;
        else if(at>=door.wait-1){
          speed=0;
          if(inSweep(door.leaves,state.position,.31)){yield* stepOut(person,door.leaves);return "again";}
          if(!(yield* openDoor(person,door.leaves)))return "again";
          door.done=true;dt=yield;continue;
        }
        else stop=door.wait;
      }
      shutBehind(person);
      const to=line[Math.min(stop,at+(at>=end-6?6:7))],x=to[0]-state.position[0],y=to[1]-state.position[1],far=Math.hypot(x,y)||1;
      if(ahead(person,[state.position[0]+x/far*.32,state.position[1]+y/far*.32,state.position[2]])){
        speed=0;held+=dt;if(held>1.5)return "again";dt=yield;continue;
      }
      held=Math.max(0,held-dt);
      const yaw=Math.atan2(x,y),off=wrap(yaw-state.avatarYaw),before=state.position,remaining=stop===end?left:(stop-at)*.05;
      const most=PACE*(.5+.5*state.size)*clamp(Math.cos(off*.9),.25,1);
      speed=Math.min(speed+GAIN*dt,most,Math.sqrt(2*GAIN*.8*Math.max(0,remaining))+.10);
      const step=Math.min(far,speed*dt);
      state.position=move(before,[x/far*step,y/far*step],metadata.colliders,doorsBlock,RADIUS);
      const done=gap(before,state.position);
      if(done<step*.3){lost+=dt;if(lost>.7)return "again";}else lost=0;
      state.yaw=yaw;
      dt=yield {moving:true,distance:done,direction:heading(state.avatarYaw+clamp(off,-.42,.42))};
    }
  }

  // ---- Sitting -------------------------------------------------------------------------------------------------------
  const seatOf=id=>indian.places().find(seat=>seat.id===id);
  const placeOf=seat=>{const item=seat.carrier&&itemOf(seat.carrier),shift=item?item.seated-1:0;return item?[seat.position[0]+item.delta[0]*shift,seat.position[1]+item.delta[1]*shift,seat.position[2]]:seat.position;};
  // Whether nobody sits there, near it, or is about to.
  function vacant(person,seat){
    return others(person).every(one=>{
      const {sitting,seatApproach}=own(one),used=sitting||seatApproach?.seat,mine=booked.get(one);
      return (!used||used.id!==seat.id&&(Math.abs(used.position[2]-seat.position[2])>1||gap(used.position,placeOf(seat))>=.5))&&(!mine||mine!==seat.id&&gap(seatOf(mine).position,seat.position)>=.5);
    });
  }
  const book=(person,seat)=>{if(seat)booked.set(person,seat.id);else booked.delete(person);seatsKept(person);};
  const clearAt=(person,point)=>!obstacles(person)(point[0],point[1],point[2],RADIUS);
  // The nearest place to stand from "at" on, going back from a table or a counter in steps.
  const before=(person,at,[x,y])=>[...Array(16).keys()].map(i=>[at[0]+x*i*.02,at[1]+y*i*.02,0]).find(point=>clearAt(person,point))||null;
  function* standUp(person){
    const seat=state.sitting;if(!seat)return true;
    const side=seat.entry==="side";
    if(side){
      state.seatStandPending=true;
      for(let t=0;!indian.standsClear();){t+=yield;if(t>9){state.seatStandPending=false;return false;}}
    }else for(let t=0;person.body.motion.name!=="seated";){t+=yield;if(t>8)return false;}
    const free=[seat.standPoint,...seat.standPoints].find(point=>point&&!doorsBlock(point)&&clearAt(person,point));
    state.seatStandPending=false;if(!free)return false;
    state.avatarTransition={kind:"stand",from:[...state.position],seat,fromPelvis:state.pelvis.getWorldPosition(V())};
    state.position=[...free];state.sitting=null;booked.delete(person);seatsKept(person);
    for(let t=0;t<7&&(t<.4||state.avatarTransition);)t+=yield;
    yield* rest(.25);
    if(side){                                                            // the chair goes back under the table
      const chair=itemOf(seat.carrier),back=seat.home?.position||seat.position;
      if(chair&&chair.progress>.9){
        yield* face(bearing(state.position,back),.35);
        const arm=(back[0]-state.position[0])*Math.cos(state.avatarYaw)-(back[1]-state.position[1])*Math.sin(state.avatarYaw)>0?1:0;
        reach(person,arm,{at:()=>{const shift=chair.progress-1;return v(back[0]+chair.delta[0]*shift-Math.sin(seat.yaw)*.20,back[1]+chair.delta[1]*shift-Math.cos(seat.yaw)*.20,.90);},fingers:[0,-.35,1],back:[0,1,.35],curl:.45,far:1.15});
        yield* rest(.6);chair.target=0;yield* rest(.8);drop(person,arm);
      }
    }
    return true;
  }
  function* sitDown(person,seat){
    if(!vacant(person,seat))return false;
    book(person,seat);
    const places=seat.anchors.flatMap(anchor=>anchor.standPoints.map(point=>({anchor,point})));
    const chair=seat.carrier&&itemOf(seat.carrier);
    const spot=places.find(({point})=>clearAt(person,point));
    if(!spot||!(yield* go(person,spot.point))){book(person,null);return false;}
    const {anchor,point}=spot,approachYaw=bearing(anchor.position,point);
    if(chair&&chair.progress<.995){
      yield* face(bearing(point,seat.position),.3);
      const arm=(seat.position[0]-point[0])*Math.cos(state.avatarYaw)-(seat.position[1]-point[1])*Math.sin(state.avatarYaw)>0?1:0;
      reach(person,arm,{at:()=>{const shift=chair.progress-1;return v(seat.position[0]+chair.delta[0]*shift-Math.sin(seat.yaw)*.20,seat.position[1]+chair.delta[1]*shift-Math.cos(seat.yaw)*.20,.90);},fingers:[0,-.35,1],back:[0,1,.35],curl:.45,far:1.15});
      yield* rest(.6);chair.target=1;
      for(let t=0;chair.progress<.996;){t+=yield;if(t>6){drop(person,arm);book(person,null);return false;}}
      drop(person,arm);yield* rest(.25);
    }
    if(!vacant(person,seat)){book(person,null);return false;}
    yield* face(approachYaw,.05);
    state.position=[...point];
    state.seatApproach={seat:{...seat,...anchor,standPoint:point,approachYaw},stage:"turn"};
    for(let t=0;state.seatApproach;){t+=yield;if(t>4){state.seatApproach=null;book(person,null);return false;}}
    seatsKept(person);
    for(let t=0;t<9&&person.body.motion.name!=="seated";)t+=yield;
    if(chair)for(let t=0;t<6&&(indian.hold.turn<1||Math.abs(chair.target-chair.progress)>.003);)t+=yield;
    booked.delete(person);
    return true;
  }
  // Back to the place they had at the start, or, when it is taken, to another one near it.
  function* settle(person,wishes=[]){
    const home=homes.get(person),near=home?indian.places().filter(seat=>Math.abs(seat.position[2]-home.position[2])<1&&/dining|sofa|bench_gallery/i.test(seat.id)&&!/gazebo/i.test(seat.id)).sort((a,b)=>gap(placeOf(a),placeOf(home))-gap(placeOf(b),placeOf(home))):[];
    for(const seat of [...wishes,...near].filter(Boolean).slice(0,6))if(vacant(person,seat)&&(yield* sitDown(person,seat)))return true;
    return false;
  }

  // ---- Hands ---------------------------------------------------------------------------------------------------------
  // reach() sends a hand somewhere: "at" gives the place for the fingers in the scene, "fingers" and "back" the way they
  // and the back of the hand point in the person's own directions (left, up, ahead). It follows until drop().
  function reach(person,arm,wish){const hand=(person.hands??=[{w:0},{w:0}])[arm];hand.wish=wish;hand.on=true;if(!hand.w)hand.place=null;}
  function drop(person,arm){const hand=person.hands?.[arm];if(hand)hand.on=false;}
  // Which way a finger bends: the turn that brings its tip towards the palm.
  function palmOf(person,arm){
    if(arm.palm)return arm.palm;
    const {bones}=person.body,side=arm.out>0?"L":"R",finger=(n,k="")=>boneOf(bones,side+"Finger"+n+k);
    const along=world(finger(2)).sub(world(arm.hand)).normalize(),across=world(finger(1)).sub(world(finger(4)));
    // The palm is on the side the thumb's tip leans to.
    let palm=along.clone().cross(across).normalize();if(palm.dot(world(finger(0,"2")).sub(world(arm.hand)))<0)palm.negate();
    const inverse=turned(arm.hand).invert(),joints=[];
    for(const n of [1,2,3,4])for(const k of ["","1","2"]){
      const bone=finger(n,k),tip=finger(n,"2"),rest_=bone.quaternion.clone();let best=null,most=-Infinity;
      if(k==="2"){joints.push({...joints.at(-1),bone});continue;}
      const before=world(tip);
      for(const axis of [V(1),V(0,1),V(0,0,1)])for(const way of [-1,1]){
        const about=axis.clone().multiplyScalar(way);bone.quaternion.copy(rest_).multiply(Q().setFromAxisAngle(about,.3));bone.updateMatrixWorld(true);
        const moved=world(tip).sub(before).dot(palm);if(moved>most){most=moved;best=about;}
      }
      bone.quaternion.copy(rest_);bone.updateMatrixWorld(true);joints.push({bone,about:best});
    }
    return arm.palm={normal:palm.applyQuaternion(inverse),along:along.applyQuaternion(inverse),length:world(finger(2)).distanceTo(world(arm.hand)),joints};
  }
  const curl=(palm,amount)=>{if(amount)for(const {bone,about} of palm.joints)bone.quaternion.multiply(Q().setFromAxisAngle(about,amount));palm.joints[0].bone.parent.updateMatrixWorld(true);};
  // The ends of thumb and index finger: the last bone starts one joint before the tip.
  const tipOf=(person,arm,n)=>{const side=arm.out>0?"L":"R",a=world(boneOf(person.body.bones,side+"Finger"+n+"1")),b=world(boneOf(person.body.bones,side+"Finger"+n+"2"));return b.clone().add(b.clone().sub(a).multiplyScalar(.85));};
  // Turns the two lower joints of the thumb until its end comes to "goal", or as near as it reaches.
  function thumbTo(person,arm,goal,w){
    const side=arm.out>0?"L":"R";
    for(let round=0;round<3;round++)for(const name of [side+"Finger01",side+"Finger0"]){
      const bone=boneOf(person.body.bones,name),root=world(bone),tip=tipOf(person,arm,0),to=goal(tip);
      const turn=Q().setFromUnitVectors(tip.sub(root).normalize(),to.sub(root).normalize()),most=.35*w,angle=2*Math.acos(clamp(Math.abs(turn.w),0,1));
      if(angle>1e-4)turnTo(bone,Q().slerp(turn,Math.min(1,most/angle)*w).multiply(turned(bone)));
    }
  }
  // Thumb and index finger "wide" metres apart.
  const pinch=(person,arm,wide,w)=>thumbTo(person,arm,tip=>{const index=tipOf(person,arm,1);return index.clone().add(tip.clone().sub(index).setLength(wide));},w);
  // After the body is posed.
  function hands(person,dt){
    const around=turned(state.avatar),mine=([x,y,z])=>V(x,y,z).applyQuaternion(around);
    if(person.bend){
      const lean=person.bend;lean.now=damp(lean.now,lean.goal,4,dt);
      if(Math.abs(lean.now)>.002){for(const name of ["Spine1","Spine2"]){const bone=boneOf(person.body.bones,name),turn=Q().setFromAxisAngle(V(1).applyQuaternion(around),lean.now*.5).multiply(turned(bone));bone.quaternion.copy(turned(bone.parent).invert().multiply(turn));bone.updateMatrixWorld(true);}}
      else if(!lean.goal)person.bend=null;
    }
    (person.hands||[]).forEach((hand,i)=>{
      const arm=person.arms[i];hand.w=clamp(hand.w+(hand.on?dt/.55:-dt/.55),0,1);
      if(!hand.w||!hand.wish)return;
      const palm=palmOf(person,arm),from=sampleArm(arm),{at,fingers,back,curl:bend=.2,far=1.02}=hand.wish;
      const turn=handTurn(mine(typeof fingers==="function"?fingers():fingers),mine(typeof back==="function"?back():back));
      // The wrist lies behind the place the fingers hold.
      const goal=at().sub(palm.along.clone().multiplyScalar(palm.length*far).applyQuaternion(turn)).sub(palm.normal.clone().multiplyScalar((hand.wish.palm??.02)*state.size).applyQuaternion(turn));
      if(!hand.place){hand.place=goal.clone();hand.turn=turn.clone();hand.bent=bend;}
      const k=1-Math.exp(-(hand.wish.quick||7)*dt);hand.place.lerp(goal,k);hand.turn.slerp(turn,k);hand.bent+=(bend-hand.bent)*k;
      const w=smooth(hand.w),target=from.wrist.clone().lerp(hand.place,w);
      target.y+=.10*state.size*Math.sin(Math.PI*w)*(hand.wish.lift??1);
      placeHand(arm,{target,turn:from.turn.clone().slerp(hand.turn,w),bend:from.bend.clone().lerp(mine(hand.wish.elbow||[arm.out*.75,-1,-.35]),w)});
      curl(palm,hand.bent*w);
      if(hand.wish.pinch||hand.wish.thumb){
        // Small things are held between thumb and index finger: the point between their ends goes to the thing itself.
        // With a place of its own for the thumb, the index finger goes to the thing and the thumb to that place.
        const own_=hand.wish.thumb;if(!own_)pinch(person,arm,hand.wish.pinch,w);
        const middle=own_?tipOf(person,arm,1):tipOf(person,arm,0).add(tipOf(person,arm,1)).multiplyScalar(.5),off=at().sub(middle);
        hand.off=(hand.off||off.clone().multiplyScalar(0)).lerp(off,k);
        placeHand(arm,{target:target.add(hand.off.clone().multiplyScalar(w)),turn:from.turn.clone().slerp(hand.turn,w),bend:from.bend.clone().lerp(mine(hand.wish.elbow||[arm.out*.75,-1,-.35]),w)});
        if(own_)thumbTo(person,arm,own_,w);
      }else hand.off=null;
    });
    for(const thing of things.values())if(thing.by===person)carry(person,thing,dt);
  }

  // ---- Things --------------------------------------------------------------------------------------------------------
  // A few small things of their own: each lies in its place until somebody takes it.
  const things=new Map();
  function thing(name,make,place,theirs=false){
    let one=things.get(name);
    if(!one){
      const spot=place();if(!spot)return null;
      one={name,object:make(),home:spot,by:null,arm:1,blend:1,theirs};if(theirs){things.set(name,one);return one;}one.object.name="Family "+name;one.object.userData.reflectionVisitor=true;
      one.object.position.copy(spot.at);one.object.quaternion.copy(spot.turn);scene.add(one.object);things.set(name,one);
    }
    return one;
  }
  // From now on it goes with the hand; "hold" gives its place and turn while held.
  function take(person,one,arm,hold){Object.assign(one,{by:person,arm,hold,blend:0,from:{at:one.object.position.clone(),turn:one.object.quaternion.clone()}});}
  function put(one){if(one)Object.assign(one,{by:null,hold:null,blend:0,from:{at:one.object.position.clone(),turn:one.object.quaternion.clone()}});}
  function carry(person,one,dt){
    one.blend=Math.min(1,one.blend+dt/.28);
    const {at,turn}=one.hold(person.arms[one.arm]),k=smooth(one.blend);
    one.object.position.lerpVectors(one.from.at,at,k);one.object.quaternion.slerpQuaternions(one.from.turn,turn,k);
  }
  // In the palm: "along" and "out" shift it from the middle of the grip, "turn" is its turn in the hand.
  const inHand=(person,{along=.92,out=.02,turn=null}={})=>arm=>{
    const palm=palmOf(person,arm),own_=turned(arm.hand);
    const at=world(arm.hand).add(palm.along.clone().multiplyScalar(palm.length*along).add(palm.normal.clone().multiplyScalar(out*state.size)).applyQuaternion(own_));
    // x along the fingers, y out of the palm, z across the hand.
    const x=palm.along.clone().applyQuaternion(own_).normalize(),y=palm.normal.clone().applyQuaternion(own_);y.addScaledVector(x,-x.dot(y)).normalize();
    const basis=Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,x.clone().cross(y)));
    return {at,turn:turn?basis.multiply(turn):basis};
  };
  // The things take the light of the room they are in from the people there.
  // Every frame: a room's reflection is deleted as soon as there is a newer one, and what still asks for it turns black.
  function light(dt){
    const again=(light.t=(light.t||0)-dt)<=0;if(again)light.t=.5;
    for(const one of things.values()){
      const {object,by,theirs}=one;if(theirs)continue;
      if(!again&&one.lamp){shine(one);continue;}
      const near=by||[...people].sort((a,b)=>gap(own(a).position,[object.position.x,-object.position.z])-gap(own(b).position,[object.position.x,-object.position.z]))[0];
      one.lamp=null;own(near).avatar.traverse(part=>{if(part.isMesh&&[part.material].flat()[0].envMap)one.lamp??=[part.material].flat()[0];});
      shine(one);
    }
  }
  function shine(one){
    const environment=one.lamp?.envMap;if(!environment||one.lit===environment)return;
    one.lit=environment;one.object.traverse(part=>{if(part.isMesh&&part.material.envMap!==environment){part.material.envMap=environment;part.material.needsUpdate=true;}});
  }
  const material=(color,roughness,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness,envMapIntensity:.8,side:THREE.DoubleSide});
  function makeTumbler(){
    const shape=[[0,0],[.027,0],[.029,.004],[.0325,.05],[.0355,.095],[.0368,.0985],[.0352,.0985],[.0335,.093],[.0305,.05],[.0272,.007],[0,.006]].map(([x,y])=>new THREE.Vector2(x,y));
    const group=new THREE.Group();group.add(new THREE.Mesh(new THREE.LatheGeometry(shape,40),material(0xb9bcc0,.26,1)));
    const water=new THREE.Mesh(new THREE.CircleGeometry(.0325,32),material(0x9db4bd,.08));water.rotation.x=-Math.PI/2;water.position.y=.074;water.name="water";group.add(water);
    return group;
  }
  // A wooden spoon along y, its bowl at the lower end.
  function makeSpoon(){
    const wood=material(0x8a5a30,.62),group=new THREE.Group(),stem=new THREE.Mesh(new THREE.CylinderGeometry(.0062,.0052,.27,12),wood);stem.position.y=.035;
    const bowl=new THREE.Mesh(new THREE.SphereGeometry(1,20,12),wood);bowl.scale.set(.027,.040,.0075);bowl.position.y=-.125;group.add(stem,bowl);return group;
  }
  // An open book in the plane of x and y, its back along y, the pages towards z; "shut" is a second, closed one.
  function makeBook(){
    const cover=material(0x274a3f,.66),paper=material(0xe9e0cc,.92),gold=material(0xb08a45,.4,.8),group=new THREE.Group(),W=.135,H=.205;
    const open=new THREE.Group(),closed=new THREE.Group();open.name="open";closed.name="closed";
    for(const side of [-1,1]){
      const board=new THREE.Mesh(new THREE.BoxGeometry(W+.004,H+.008,.0026),cover);board.position.set(side*(W/2+.003),0,-.0025);
      const shape=new THREE.PlaneGeometry(W,H,14,1),at=shape.attributes.position;
      for(let i=0;i<at.count;i++){const u=(at.getX(i)+W/2)/W;at.setX(i,side*(.001+u*W*.985));at.setZ(i,.0005+.0125*Math.sin(Math.PI*Math.min(1,u*1.06+.07))**.7*(1-.35*u));}
      if(side<0)shape.index.array.reverse();shape.computeVertexNormals();
      const page=new THREE.Mesh(shape,paper);page.material=paper;open.add(board,page);
      // Lines of print, too small to read.
      for(let row=0;row<15;row++){const line=new THREE.Mesh(new THREE.PlaneGeometry(W*(row%5===4?.45:.74),.0022),PRINT);line.position.set(side*(W*.5+.002)-(row%5===4?side*0+W*.145:0),H*.40-row*.0112,.0142);line.scale.x=1;open.add(line);}
    }
    const block=new THREE.Mesh(new THREE.BoxGeometry(W-.004,H-.006,.021),paper);const boards=[-1,1].map(side=>{const one=new THREE.Mesh(new THREE.BoxGeometry(W,H,.0026),cover);one.position.z=side*.0118;return one;});
    const spine=new THREE.Mesh(new THREE.BoxGeometry(.0034,H,.0262),cover);spine.position.x=-W/2;const band=new THREE.Mesh(new THREE.BoxGeometry(W*.62,.004,.0004),gold);band.position.set(0,H*.30,.0133);const band2=band.clone();band2.position.y=-H*.30;
    closed.add(block,...boards,spine,band,band2);open.visible=false;group.add(open,closed);return group;
  }
  const PRINT=material(0x6f675c,.95);
  // A flat free place on a table: "size" metres around the point, tried one after another.
  function flat(points,size,lift=0,turn=Q()){
    for(const [x,y] of points){
      const found=surface([[0,0],[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>v(x+i*size,y+j*size,1.35)),1.2);
      if(!found)return null;                                             // not known yet
      const heights=found.map(hit=>hit?.y??-9);
      if(Math.max(...heights)-Math.min(...heights)<.006&&heights[0]>.3)return {at:v(x,y,heights[0]+lift),turn};
    }
    return undefined;
  }

  // ---- The routines --------------------------------------------------------------------------------------------------
  const lookFor=(person,point)=>{person.eyes=point;};
  // Until thumb and index finger are at a place, but not for ever.
  function* touching(person,at,near=.006,most=1.4){for(let t=0;t<most&&tipOf(person,person.arms[1],0).add(tipOf(person,person.arms[1],1)).multiplyScalar(.5).distanceTo(at)>near;)t+=yield;}
  // Her hand on the knob: it turns with her fingers.
  function* knobTurn(person,burner,on){
    const turn=on?1:-1,knob=v(...burner.knob),grip=knob.clone().add(V(0,.012,0));let t=0;lookFor(person,knob);lean(person,.43);
    reach(person,1,{at:()=>grip.clone(),fingers:()=>[.32+turn*(.5*smooth(clamp((t-1)*2.4,0,1))-.25),-.62,1],back:[0,1,.62],curl:.42,far:1.35,pinch:.030,quick:16,elbow:[-.9,-.7,-.3]});
    while(t<.7)t+=yield;
    yield* touching(person,grip);t=1;
    const done=indian.stove.set(burner.id,on,person.id);
    if(on&&burner.on)person.flame={burner,seen:burner.changes};           // from this moment on hers to turn off
    while(t<1.65)t+=yield;
    lean(person,.14);return done;
  }
  const lean=(person,goal)=>{if(goal||person.bend)(person.bend??={now:0}).goal=goal;};
  const mouth=person=>{const lips=["MUpperLip","MBottomLip"].map(name=>world(boneOf(person.body.bones,name)));return lips[0].lerp(lips[1],.5);};
  const local=(...at)=>V(...at).applyQuaternion(turned(state.avatar));

  // A short step closer to a counter than one may walk, or back again: the feet move, the eyes stay on the work.
  function* nudge(point,yaw){
    for(let t=0;t<2;){
      const x=point[0]-state.position[0],y=point[1]-state.position[1],far=Math.hypot(x,y);if(far<.004)break;
      const dt=yield {moving:true,distance:Math.min(far,.012),direction:heading(yaw)},go_=Math.min(far,.42*dt);t+=dt;
      state.position=[state.position[0]+x/far*go_,state.position[1]+y/far*go_,state.position[2]];
    }
    state.position=[...point];
  }
  // The pot on the burner, in plan metres, and where its lid lies meanwhile. The lid is a part of the furniture; where
  // there is none, the pot stays shut and she only watches over it.
  const POT={at:[13.605,3.105],rim:1.084,food:1.051},LID={aside:[13.885,3.03,.921],knob:.031};
  const lidOf=()=>indian.object({node:"pot_hob/pot_hob_lid#0"})||indian.object({node:"pot_hob_lid#0"})||null;
  // The mother cooks for a while: lights the burner, takes the lid off, stirs, covers the pot and turns the burner off.
  function* cook(person){
    const burner=indian.stove?.burners[0];if(!burner)return false;
    const node=lidOf(),flatSpoon=Q().setFromEuler(new THREE.Euler(0,0,Math.PI/2)).premultiply(Q().setFromAxisAngle(V(0,1),.10));
    const lid=node?thing("lid",()=>node,()=>({at:node.position.clone(),turn:node.quaternion.clone()}),true):null;
    let spoon=null;if(lid)for(let t=0;t<4&&!spoon;){spoon=thing("spoon",makeSpoon,()=>flat([[13.88,2.86],[13.86,2.85],[13.90,2.87]],.028,.009,flatSpoon));t+=yield;}
    if(!(yield* standUp(person))||!(yield* go(person,burner.stand)))return false;
    yield* face(burner.yaw,.05);
    const base=[...state.position],near=[base[0]+.08,base[1]+.135,base[2]],knob=v(...burner.knob),pot=v(...POT.at,POT.rim);
    person.base=base;yield* nudge(near,burner.yaw);lean(person,.14);
    const there=()=>gap(state.position,near)<.05;
    const again=function*(){lookFor(person,null);yield* rest(1.2);if(yield* go(person,base)){yield* face(burner.yaw,.05);yield* nudge(near,burner.yaw);}};
    if(!burner.on)yield* knobTurn(person,burner,true);
    const seen=person.flame?.burner===burner?person.flame.seen:burner.changes;person.flame={burner,seen};
    if(lid&&spoon&&there()){
      // The lid goes by its knob: up, across, and down on the counter.
      const grip={fingers:[.12,-.66,.75],back:[.02,.75,.66],curl:.48,far:1.12,palm:.024,pinch:.040,elbow:[-1,-.55,-.3],quick:14,lift:.6};
      const carryLid=function*(from,to){
        const [a,b]=[from,to].map(place=>place.clone()),high=Math.max(a.y,b.y)+.055;let t=0;
        const at=()=>{const k=smooth(clamp((t-.35)/1.0,0,1)),up=smooth(clamp(t/.45,0,1)),down=smooth(clamp((t-1.15)/.5,0,1)),place=a.clone().lerp(b,k);place.y=THREE.MathUtils.lerp(THREE.MathUtils.lerp(a.y,high,up),b.y,down);return place;};
        reach(person,1,{...grip,at:()=>a.clone().add(V(0,LID.knob,0))});lookFor(person,a.clone());lean(person,.36);for(let w=0;w<.75;)w+=yield;yield* touching(person,a.clone().add(V(0,LID.knob,0)));if(!there()){lean(person,.14);return;}
        take(person,lid,1,()=>({at:at(),turn:lid.home.turn}));lid.blend=1;
        reach(person,1,{...grip,at:()=>at().add(V(0,LID.knob,0))});
        while(t<1.7&&there()){t+=yield;lookFor(person,at());}
        lean(person,.14);
      };
      const aside=v(...LID.aside);
      yield* carryLid(lid.home.at,aside);if(lid.by===person)indian.stove.uncover?.(burner.id,true);
      // The spoon stands in the pot and goes round slowly, close to the edge.
      reach(person,1,{at:()=>spoon.home.at.clone().add(V(0,.004,0)),fingers:[.25,-.66,.72],back:[0,.74,.68],curl:.48,far:1.15,pinch:.026,quick:14,elbow:[-1,-.6,-.3]});lookFor(person,spoon.home.at.clone());lean(person,.30);if(there()){yield* rest(.8);yield* touching(person,spoon.home.at.clone().add(V(0,.004,0)));}lean(person,.14);
      let turning=0,clock=0,dip=0;const up=local(-.22,.87,-.44).normalize(),middle=v(...POT.at,POT.food);
      const bowl=()=>middle.clone().add(V(Math.cos(turning)*.046,-.006+.16*(1-smooth(dip)),Math.sin(turning)*.046)),stem=()=>up.clone().add(V(Math.cos(turning)*.05,0,Math.sin(turning)*.05)).normalize();
      // From the counter to the pot and back: "over" goes from 0 to 1, and the hand goes with the spoon all the way.
      let over=0;const held=()=>{
        const k=smooth(over),way=stem(),at=spoon.home.at.clone().lerp(bowl().addScaledVector(way,.125),k),turn=spoon.home.turn.clone().slerp(Q().setFromUnitVectors(V(0,1),way),k);
        at.y+=.05*Math.sin(Math.PI*k);return {at,turn,grip:at.clone().addScaledVector(V(0,1).applyQuaternion(turn),.10*k).add(V(0,.004*(1-k),0))};};
      const mix=(a,b)=>()=>a.map((x,i)=>THREE.MathUtils.lerp(x,b[i],smooth(over)));
      if(there()){
        take(person,spoon,1,held);spoon.blend=1;
        reach(person,1,{at:()=>held().grip,fingers:mix([.25,-.66,.72],[.75,.35,.50]),back:mix([0,.74,.68],[-.55,.80,.25]),far:1.05,elbow:[-1,-.68,-.28],quick:16,lift:0,
          get curl(){return THREE.MathUtils.lerp(.48,.72,smooth(over));},get palm(){return THREE.MathUtils.lerp(.02,.018,smooth(over));},pinch:.020});
        while(over<1&&there())over=Math.min(1,over+(yield)/.85);
      }
      lookFor(person,middle.clone());
      const long=random(22,32);
      for(let t=0;t<long&&there();){
        const dt=yield;t+=dt;clock+=dt;dip=Math.min(1,dip+dt/.7);if(clock>.9&&clock%9>1.5)turning-=dt*2.3;                  // now and then she pauses
        lookFor(person,clock%11>9.6?knob.clone().add(V(.1,.05,-.15)):middle.clone());
      }
      // Somebody needed the place: she comes back to it and finishes.
      if(!there()){put(spoon);drop(person,1);yield* again();}
      // Back to its place, and the lid on again.
      if(spoon.by===person){
      while(dip>0)dip=Math.max(0,dip-(yield)/.4);
      lookFor(person,spoon.home.at.clone());lean(person,.30);while(over>0)over=Math.max(0,over-(yield)/.95);
      yield* rest(.12);put(spoon);lean(person,.14);
      }
      if(there()&&lid.by===person)yield* carryLid(aside,lid.home.at);
      if(lid.by===person)put(lid);indian.stove.uncover?.(burner.id,false);
    }else{
      // Nothing to stir: she watches the flame and the pot.
      drop(person,1);
      for(let k=0;k<4&&there();k++){lookFor(person,k%2?knob.clone().add(V(.1,.05,-.15)):pot.clone());yield* rest(random(2.5,4));}
    }
    if(!there())yield* again();
    // Whoever lit it: she turns it off before she goes, unless the visitor has used it meanwhile.
    if(burner.on&&burner.changes===seen&&there())yield* knobTurn(person,burner,false);
    if(!owes(person))person.flame=null;
    drop(person,1);lean(person,0);lookFor(person,null);yield* rest(.5);
    if(there())yield* nudge(base,burner.yaw);person.base=null;
    return true;
  }
  // Whether a flame is still burning that she has cooked on and nobody has switched since.
  const owes=person=>Boolean(person.flame?.burner.on&&person.flame.burner.changes===person.flame.seen);
  // Somebody else stands where she has to stand for it.
  const atStove=person=>others(person).some(one=>!own(one).sitting&&gap(own(one).position,person.flame.burner.stand)<.85);
  // Only to the stove, the burner off, and back.
  function* off(person){
    const {burner}=person.flame;
    if(!(yield* standUp(person))||!(yield* go(person,burner.stand))||!owes(person))return false;
    yield* face(burner.yaw,.05);
    const base=[...state.position];person.base=base;yield* nudge([base[0]+.08,base[1]+.135,base[2]],burner.yaw);
    if(owes(person)&&gap(state.position,base)<.3)yield* knobTurn(person,burner,false);
    if(!owes(person))person.flame=null;
    drop(person,1);lean(person,0);lookFor(person,null);yield* rest(.5);
    if(gap(state.position,base)<.3)yield* nudge(base,burner.yaw);person.base=null;
    return true;
  }
  // The son drinks a glass of water at the kitchen counter.
  function* water(person){
    let glass=null;for(let t=0;t<4&&!glass;){glass=thing("tumbler",makeTumbler,()=>flat([[12.55,.63],[12.35,.63],[12.15,.62],[14.2,.63]],.05));t+=yield;}
    if(!glass||glass.by||!(yield* standUp(person)))return false;
    const home=glass.home.at,spot=before(person,[home.x-.06,-home.z+.42],[0,1]);
    if(!spot||!(yield* go(person,spot)))return false;
    yield* face(Math.PI,.05);
    const fill=glass.object.getObjectByName("water");fill.visible=true;fill.position.y=.074;
    lookFor(person,home.clone());lean(person,.12);
    const side={fingers:[.75,-.05,.75],back:[-.75,.1,.65],curl:.42,far:1.0,palm:.036,pinch:.076,elbow:[-1,-.8,-.2]};
    reach(person,1,{...side,at:()=>home.clone().add(V(0,.055,0))});yield* rest(1);
    // It stands upright in the hand, and tips at the mouth round the edge that lies on the lower lip.
    let tip=0,lift=0;
    const place=()=>{const up=local(0,Math.cos(tip),-Math.sin(tip)),edge=mouth(person).add(local(0,-.0015,-.0025)),high=edge.add(local(0,Math.sin(tip),Math.cos(tip)).multiplyScalar(.0362)).addScaledVector(up,-.0985),low=home.clone();return {at:low.lerp(high,smooth(lift)).add(V(0,.10*Math.sin(Math.PI*smooth(lift)),0)),up};};
    take(person,glass,1,()=>{const {at,up}=place();return {at,turn:Q().setFromUnitVectors(V(0,1),up)};});
    reach(person,1,{at:()=>{const {at,up}=place();return at.addScaledVector(up,.050);},fingers:()=>[.86,.05*Math.cos(tip),.42],back:()=>[-.42,.35*Math.sin(tip)+.05,.88],curl:.42,far:1.0,palm:.036,pinch:.076,elbow:[-1,-.62,-.1],quick:14,lift:0});
    lean(person,0);lookFor(person,null);
    for(let t=0;t<1.1;){const dt=yield;t+=dt;lift=clamp(t/1.0,0,1);}
    for(let sip=0;sip<3;sip++){
      for(let t=0;t<.7;){const dt=yield;t+=dt;tip=damp(tip,.55+sip*.16,5,dt);person.tilt=tip*.32;}
      for(let t=0;t<1.5;){const dt=yield;t+=dt;tip=damp(tip,.62+sip*.18,3,dt);person.tilt=tip*.32;fill.position.y=Math.max(.012,fill.position.y-dt*.014);}
      const low=.62;for(let t=0;t<.9;){const dt=yield;t+=dt;tip=damp(tip,.08,5,dt);lift=damp(lift,sip<2?low:.5,4,dt);person.tilt=tip*.32;}
      if(sip<2)for(let t=0;t<.6;){const dt=yield;t+=dt;lift=damp(lift,1,6,dt);}
    }
    fill.visible=false;person.tilt=0;lookFor(person,home.clone());lean(person,.12);
    for(let t=0;t<1.1;){const dt=yield;t+=dt;lift=Math.max(0,lift-dt/.9);tip=damp(tip,0,8,dt);}
    put(glass);yield* rest(.25);drop(person,1);lean(person,0);lookFor(person,null);yield* rest(.6);
    return true;
  }
  // The father fetches his book from the table in the hall, reads on the sofa, and takes it back.
  function* read(person){
    const shut=Q().setFromEuler(new THREE.Euler(-Math.PI/2,0,1.35));
    let book_=null;for(let t=0;t<4&&!book_;){book_=thing("book",makeBook,()=>flat([[10.90,7.25],[10.90,7.10],[10.90,7.40],[10.90,6.95],[10.90,7.55]],.09,.0135,shut));t+=yield;}
    if(!book_||book_.by||!(yield* standUp(person)))return false;
    const home=book_.home.at,stand=before(person,[home.x+.42,-home.z],[1,0]),[open,closed]=["open","closed"].map(name=>book_.object.getObjectByName(name));
    const fetch={at:()=>home.clone().add(V(0,.012,0)),fingers:[.2,-.45,1],back:[0,1,.4],curl:.25,far:1.2};
    if(!stand||!(yield* go(person,stand)))return false;
    yield* face(-Math.PI/2,.06);lean(person,.14);lookFor(person,home.clone());
    reach(person,1,fetch);yield* rest(.85);
    take(person,book_,1,inHand(person,{along:1.05,out:.028,turn:Q().setFromEuler(new THREE.Euler(-Math.PI/2,0,Math.PI/2))}));
    lean(person,0);lookFor(person,null);yield* rest(.25);drop(person,1);yield* rest(.5);
    const sofas=indian.places().filter(seat=>/^sofa_u/.test(seat.id)&&vacant(person,seat)).map(seat=>({seat,near:Math.min(9,...others(person).filter(one=>own(one).sitting).map(one=>gap(own(one).position,seat.position)))})).sort((a,b)=>b.near-a.near);
    let sat=false;for(const {seat} of sofas.slice(0,3))if(sat=yield* sitDown(person,seat))break;
    if(sat){
      // Both hands hold it open above the lap; the eyes go along the lines.
      // Measured from the shoulders, so that both hands reach it however far he leans back.
      const middle=()=>world(person.arms[0].upper).add(world(person.arms[1].upper)).multiplyScalar(.5).add(local(0,-.15*state.size,.44*state.size));
      const tilt=42*RAD,[rise,away]=[Math.cos(tilt),Math.sin(tilt)],frame=()=>{const x=local(-1,0,0),z=local(0,Math.sin(tilt),-Math.cos(tilt)),y=z.clone().cross(x);return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));};
      for(const i of [0,1]){const out=i?-1:1;
        // The fingers lie behind the cover and point inwards and up; the thumb stays in front.
        const on=(x,y,z)=>()=>middle().add(local(out*x,y*rise+z*away,y*away-z*rise));   // x to the side, y up the page, z out of it
        reach(person,i,{at:on(.076,-.030,-.010),thumb:on(.122,-.066,.017),fingers:[-out*.70,.5*rise,.5*away],back:[out*.12,-away,rise],curl:.16,far:1.0,palm:.010,elbow:[out*.9,-1,-.45],lift:.6});}
      take(person,book_,1,()=>({at:middle(),turn:frame()}));closed.visible=false;open.visible=true;
      yield* rest(.9);
      const long=random(38,60);
      for(let t=0;t<long;){const dt=yield;t+=dt;const line=(t%2.6)/2.6,row=(t%26)/26;const down=.07-.14*row;lookFor(person,middle().add(local((t%13<6.5?.07:-.07)+.05-.10*line,down*rise,down*away)));}
      lookFor(person,null);open.visible=false;closed.visible=true;
      take(person,book_,1,inHand(person,{along:1.05,out:.028,turn:Q().setFromEuler(new THREE.Euler(-Math.PI/2,0,Math.PI/2))}));drop(person,0);drop(person,1);yield* rest(.8);
      if(!(yield* standUp(person)))return false;
    }
    if(yield* go(person,stand)){
      yield* face(-Math.PI/2,.06);lean(person,.14);lookFor(person,home.clone());reach(person,1,fetch);yield* rest(.8);put(book_);yield* rest(.3);drop(person,1);lean(person,0);lookFor(person,null);yield* rest(.6);
    }else put(book_);
    return true;
  }
  // The father goes out on the master balcony for some air, both hands on the wall in front of him.
  function* air(person){
    if(!(yield* standUp(person)))return false;
    const spots=[5.55,5.2,4.9,5.9].map(y=>before(person,[.36,y],[1,0])).filter(Boolean);
    let there=false;for(const spot of spots.slice(0,2))if(there=yield* go(person,spot))break;
    if(!there)return true;
    yield* face(-Math.PI/2,.06);const at=[...state.position];
    for(const i of [0,1]){const out=i?-1:1;reach(person,i,{at:()=>v(.085,at[1]+out*-.27,1.105),fingers:[-out*.15,-.08,1],back:[out*.1,1,.05],curl:.12,far:1.1,palm:.004,elbow:[out*.8,-1,-.4]});}
    lean(person,.10);
    const views=[v(-14,at[1]+6,-2),v(-16,at[1]-3,1),v(-9,at[1]+1,-4),v(-20,at[1]-10,3)];
    for(let k=0;k<4;k++){lookFor(person,views[k%4]);yield* rest(random(3.5,6));if(gap(at,state.position)>.1)break;}
    drop(person,0);drop(person,1);lean(person,0);lookFor(person,null);yield* rest(.8);
    return true;
  }
  // The daughter sits on the bed in the children's room for a while.
  function* bed(person){
    if(!(yield* standUp(person)))return false;
    const beds=indian.places().filter(seat=>/^bed_160_emerald/.test(seat.id)&&vacant(person,seat));
    let sat=false;for(const seat of beds.slice(0,4))if(sat=yield* sitDown(person,seat))break;
    if(sat){
      const at=state.position,round=[[1.4,.5,.6],[1.2,1.0,-.9],[.6,-.35,.2],[1.6,.8,1.2]];
      for(let k=0;k<5;k++){const [far,high,side]=round[k%4],yaw=state.avatarYaw;lookFor(person,v(at[0]+Math.sin(yaw)*far+Math.cos(yaw)*side,at[1]+Math.cos(yaw)*far-Math.sin(yaw)*side,high));yield* rest(random(4,7));}
      lookFor(person,null);if(!(yield* standUp(person)))return false;
    }
    return true;
  }
  const PLAN={father:[read,air],mother:[cook],son:[water],daughter:[bed]};
  // Children come back to another seat on the sofa; the parents to their chairs.
  const back=person=>person.child?indian.places().filter(seat=>/^sofa_u/.test(seat.id)&&vacant(person,seat)&&seat.id!==person.sat).sort(()=>Math.random()-.5):[];

  function* whole(person,routine){
    person.sat=state.sitting?.id;
    if(routine)yield* routine(person);
    lookFor(person,null);person.tilt=0;lean(person,0);for(const i of [0,1])drop(person,i);
    for(const one of things.values())if(one.by===person)put(one);
    if(!state.sitting&&!(yield* settle(person,back(person)))&&(away(state.position)||state.position[2]<-.05))person.lost=1;
    for(let t=0;person.doors?.length&&t<8;){shutBehind(person);t+=yield;}
  }
  // ---- One at a time -------------------------------------------------------------------------------------------------
  // Who may get up now: at home on this floor, on a seat one can simply leave, and not controlled.
  const able=person=>person!==current()&&!person.task&&!person.path&&(Math.abs(own(person).position[2])<.05||away(own(person).position)&&own(person).position[2]>-1)&&!outside(person)&&
    !own(person).sitting?.recliner&&!own(person).sitting?.swingAnchor&&!own(person).avatarTransition&&!own(person).seatApproach;
  function begin(person,name=null){
    if(!person||!able(person))return false;
    const plan=PLAN[person.id]||[],routine=name==="off"?off:name?plan.find(one=>one.name===name):own(person).sitting?plan[(person.turns=(person.turns??-1)+1)%plan.length]:null;
    if(name&&!routine)return false;
    person.task=whole(person,routine||null);person.doing=routine?.name||"home";active=person;return true;
  }
  const LIFT=[12.6,5.12,13.98,6.6];                                       // the lift car; its doors don't open for somebody alone
  const outside=person=>{const [x,y,z]=own(person).position;return z<-1||z<-.05&&!away([x,y,z])||z<1.5&&x>LIFT[0]&&x<LIFT[2]&&y>LIFT[1]&&y<LIFT[3];};
  // The visitor is at home with the front door shut, or more than a floor away.
  function unseen(person){
    const at=own(person).position,me=state.position;
    if(!away(at)&&at[2]>-1)return false;                                 // at home they walk
    return Math.abs(at[2]-me[2])>4||!away(me)&&me[2]>-1&&frontDoor().every(leaf=>leaf.progress<.01);
  }
  function toSeat(person){
    const home=homes.get(person);if(!home)return false;
    const seat=indian.places().filter(seat=>Math.abs(seat.position[2]-home.position[2])<1&&/dining|sofa|bench_gallery/i.test(seat.id)&&!/gazebo/i.test(seat.id)&&vacant(person,seat)).sort((a,b)=>gap(placeOf(a),placeOf(home))-gap(placeOf(b),placeOf(home)))[0];
    if(!seat)return false;
    bring(person,seat);keepSeats();return true;
  }
  function update(dt){
    // What was let go returns to its place: over a longer way slowly and in an arc.
    for(const one of things.values())if(!one.by&&one.blend<1&&one.from){const way=one.from.at.distanceTo(one.home.at);one.blend=Math.min(1,one.blend+dt/(way>.06?.75:.25));const k=smooth(one.blend);one.object.position.lerpVectors(one.from.at,one.home.at,k);if(way>.06)one.object.position.y+=.07*Math.sin(Math.PI*k);one.object.quaternion.slerpQuaternions(one.from.turn,one.home.turn,k);}
    if(things.size)light(dt);
    // Whoever the visitor has left standing somewhere goes back to sit down after a while, later while he is near.
    for(const person of people){
      if(person===current()||own(person).sitting||person.task||person.path){person.alone=0;continue;}
      person.alone=(person.alone||0)+dt;
      // From the lift, the stairs or another floor nobody finds home on foot: there again as soon as the visitor can't see it.
      if((outside(person)||person.lost)&&person.alone>12&&unseen(person)&&toSeat(person)){person.alone=person.lost=0;return;}
      if(!active?.task&&person.alone>(gap(own(person).position,own(current()).position)<2.5?60:18)&&begin(person)){person.alone=0;return;}
    }
    // No flame of theirs burns on for good: as soon as the place at the stove is free it is turned off, also while somebody
    // else is busy. If she can't come (the visitor plays her, or she is upstairs), the other parent does it.
    const owner=people.find(owes);
    if(owner&&!owner.task){
      const other=people.find(one=>one!==owner&&!one.child&&able(one)),can=able(owner);owner.late=can?0:(owner.late||0)+dt;
      if(!can&&owner.late>30&&other){other.flame=owner.flame;owner.flame=null;owner.late=0;}
      else if(can){owner.ready=atStove(owner)?0:(owner.ready||0)+dt;if(owner.ready>1.5&&begin(owner,"off")){owner.ready=0;return;}}
    }
    if(active){if(people.some(person=>person.task))return;active=null;next=random(...PAUSE);}
    if((next-=dt)>0)return;
    const free=people.filter(able);if(!free.length){next=10;return;}
    const chosen=pick(free.filter(person=>person!==last).length?free.filter(person=>person!==last):free);last=chosen;begin(chosen);
  }
  // One step for a person who is busy; null for one who isn't.
  function step(person,dt){
    if(!person.task)return null;
    person.clock=(person.clock||0)+dt;
    if(state.sitting?.entry==="side"||indian.hold.used)indian.chair(dt);
    let way=null;
    try{const {value,done}=person.task.next(dt);way=value;if(done)end(person);}
    catch(error){console.error(person.name+"'s routine",error);end(person);}
    return way||null;
  }
  // Somebody busy has to step aside: the hands let go first.
  function pause(person){for(const i of [0,1])drop(person,i);for(const one of things.values())if(one.by===person)put(one);if(person.base)indian.stove?.uncover?.(indian.stove.burners[0].id,false);}
  function end(person){
    if(person.base){own(person).position=[...person.base];state.position=[...person.base];person.base=null;indian.stove?.uncover?.(indian.stove.burners[0].id,false);}
    person.task=null;person.doing=null;person.eyes=null;person.tilt=0;if(booked.delete(person))keepSeats();
    lean(person,0);for(const hand of person.hands||[])hand.on=false;
    for(const one of things.values())if(one.by===person){put(one);const open=one.object.getObjectByName("open");if(open){open.visible=false;one.object.getObjectByName("closed").visible=true;}}
  }
  // Hands that were busy when the visitor took over come down by themselves.
  const letting=person=>Boolean(person.bend||person.hands?.some(hand=>hand.w>0)||[...things.values()].some(one=>one.by===person));
  return {begin,update,step,hands,reach,drop,pause,end,letting,home:(person,seat)=>homes.set(person,seat),booked,able,
    busy:person=>Boolean(person.task),eyes:person=>person.eyes||null,
    // Settings for tests: seconds until the next one begins.
    soon(seconds=0){next=seconds;},
    get status(){return {active:active?.id||null,doing:active?.doing||null,next,things:[...things.values()].map(({name,by,object})=>({name,by:by?.id||null,at:object.position.toArray()}))};}};
}
