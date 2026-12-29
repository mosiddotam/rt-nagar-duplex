// street-gate.mjs: what moves and what stops him in the street front. Plan metres: x east, y north, z up, ground -12. No drawing in here.
// Two sliding halves on two tracks, one at a time; a small gate in the south half that opens inward; the walk ends at the edge of AREA.
export const G=-12,ROAD=-12.15,AREA=[-8.45,-.76,0,11.41],START={position:[-6.7,5,G],yaw:1.57,pitch:-.45,view:{back:2.65,side:-1,up:.25,fov:75,focus:8}};
export const TRAVEL=5.05,LINE=[-.87,-.64],SOUTH=[.2,5.4],NORTH=[5.25,10.45],SMALL=[3.85,4.85],HINGE=[-.694,4.852],LEAF={long:1,half:.024},OPEN=Math.PI/2;
const TOP=.75,PULL=.35,SWING=1.5,RADIUS=.29,FIXED=[
  {name:"South pier",rect:[-.86,-.92,-.70,.2],z0:-12.5,z1:-9.84},{name:"North pier",rect:[-.86,10.45,-.70,11.57],z0:-12.5,z1:-9.84},
  {name:"Letter boxes",rect:[-.93,-.69,-.86,-.13],z0:-11.04,z1:-10.54},
  {name:"South planter",rect:[-.70,-.92,0,-.10],z0:-12.5,z1:-9.84},{name:"North planter",rect:[-.70,10.75,0,11.57],z0:-12.5,z1:-9.84},
  {name:"Gate motor",rect:[-.64,5.165,-.33,5.485],z0:-12.5,z1:-9.58},
  {name:"Sensor post",rect:[-.66,.2,-.62,.28],z0:-12.5,z1:-11.4},{name:"Sensor post",rect:[-.66,10.37,-.62,10.45],z0:-12.5,z1:-11.4},
  {name:"Parked car",rect:[-8.61,10.63,-6.63,14.56],z0:-12.5,z1:-10.6},{name:"Parked scooter",rect:[-8.5,2.55,-7.45,4.40],z0:-12.5,z1:-10.9}];
export const COLLIDERS=FIXED;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const near=(x,y,r,q)=>(x-clamp(x,r[0],r[2]))**2+(y-clamp(y,r[1],r[3]))**2<q*q-1e-8;

// ---- Ground: the same curves as in street.py ---------------------------------------------------------------------------
const crossing=y=>smooth((y-.05+.55)/.55)*smooth((10.6+.55-y)/.55);
export function ground(x,y){
  if(x<-2.6)return ROAD+.065*(1-((x+5.6)/3)**2);
  const a=G-.012*clamp(-.9-x,0,9),b=ROAD+.022+(a-ROAD-.022)*clamp((x+2.6)/.42,0,1);
  return a+(b-a)*crossing(y);
}
export const surface=(x,y)=>x<-2.6?"asphalt":x<-.905?"paving":Math.abs(x+.77)<.13?"steel":"paving";

export function createGate({say=()=>{},play=()=>{},free=()=>true}={}){
  const leaf={south:{at:0,v:0,want:0,name:"south"},north:{at:0,v:0,want:0,name:"north"}},small={at:0,want:0,alone:0};
  let told=-1e9,clock=0;
  const shut=l=>l.at<1e-4&&l.want===0,other=l=>l===leaf.south?leaf.north:leaf.south;
  const tell=(text,ms=2600)=>{if(clock-told<2.5)return;told=clock;say(text,ms);};
  // Where a half stands now, as [from, to] along the gate line.
  const span=l=>l===leaf.south?[SOUTH[0]+l.at,SOUTH[1]+l.at]:[NORTH[0]-l.at,NORTH[1]-l.at];
  function bars(){
    const out=[],s=span(leaf.south),n=span(leaf.north),hole=small.at>.02&&leaf.south.at<1e-4;
    if(hole)out.push([s[0],SMALL[0]],[SMALL[1],s[1]]);else out.push(s);
    out.push(n);return out.map(([a,b])=>[LINE[0],a,LINE[1],b]);
  }
  // The small gate as a thin turned plate: distance from p to its middle line.
  function plate(p,angle,radius){
    const d=[Math.sin(angle),-Math.cos(angle)],q=[p[0]-HINGE[0],p[1]-HINGE[1]],t=clamp(q[0]*d[0]+q[1]*d[1],0,LEAF.long);
    return Math.hypot(q[0]-d[0]*t,q[1]-d[1]*t)<radius+LEAF.half;
  }
  const inHole=p=>p[0]>LINE[0]-.31&&p[0]<LINE[1]+.31;
  function blocks(p,radius=RADIUS){
    if(p[2]>-9||p[0]<-1.6||p[0]>.95)return false;
    if(bars().some(r=>near(p[0],p[1],r,radius)))return true;
    return small.at>.02&&leaf.south.at<1e-4&&plate(p,small.at*OPEN,radius);
  }
  const fixed=(p,radius=RADIUS)=>FIXED.some(c=>c.z1>p[2]+.25&&c.z0<p[2]+1.75&&near(p[0],p[1],c.rect,radius));

  // ---- Movement of the gates ---------------------------------------------------------------------------------------------
  function slide(l,dt,p){
    if(l.want!==l.at&&small.at>0){small.want=0;return;}                       // first the small gate has to be shut
    if(l.want>0&&other(l).at>1e-4){l.v=0;return;}                               // then the other half, see useLeaf()
    const left=l.want*TRAVEL-l.at,way=Math.sign(left);
    if(Math.abs(left)<.002){if(l.v){l.v=0;l.at=l.want*TRAVEL;play(l.want?"gate-open":"gate-shut",{at:[-.8,span(l)[0],-11],level:1});}return;}
    if(!l.v)play("gate-start",{at:[-.45,5.33,-11.7],level:1});
    const step=Math.min(Math.abs(left),(l.v=Math.min(TOP,l.v+PULL*dt,Math.sqrt(2*PULL*Math.abs(left))+.01))*dt)*way,was=l.at;
    l.at+=step;
    // Light barrier: the closing half never touches him. It stops, and opens again.
    const edge=l===leaf.south?span(l)[0]:span(l)[1],toward=l===leaf.south?-way:way;
    if(way<0&&p&&p[2]<-9&&inHole(p)&&(edge-p[1])*(l===leaf.south?1:-1)<.75&&(edge-p[1])*(l===leaf.south?1:-1)>-.35){l.at=was;l.v=0;l.want=1;other(l).want=0;tell("The gate opens again while someone stands in it.");}
  }
  function swing(dt,p,push){
    const way=Math.sign(small.want-small.at);if(!way)return;
    const next=clamp(small.at+way*dt/SWING*(.25+.75*Math.sin(Math.PI*clamp(small.at,.12,.88))),0,1);
    if(p&&p[2]<-9&&(plate(p,next*OPEN,RADIUS+.015)||way<0&&next<.35&&p[0]>LINE[0]-.27&&p[0]<LINE[1]+.27&&p[1]>SMALL[0]-.1&&p[1]<SMALL[1]+.1)){
      if(way>0&&push){push(dt);return;}                                       // opening: he takes a step back
      small.want=1;return;                                                    // closing: it waits for him
    }
    if(small.at===0&&next>0)play("latch",{at:[-.76,3.87,-10.9],level:.8});
    small.at=Math.abs(small.want-next)<1e-3?small.want:next;
    if(small.at===0)play("latch",{at:[-.76,3.87,-10.9],level:1});
  }
  function update(dt,p,push){
    clock+=dt;dt=Math.min(dt,.05);
    slide(leaf.south,dt,p);slide(leaf.north,dt,p);
    if(small.want===0||leaf.south.at<1e-4&&shut(leaf.north))swing(dt,p,push);
    // A gate nobody uses falls shut by itself.
    const away=!p||p[2]>-9||Math.hypot(p[0]+.75,p[1]-4.35)>2.2;
    small.alone=small.at===1&&away?small.alone+dt:0;if(small.alone>6)small.want=0;
  }
  const moving=()=>[leaf.south,leaf.north].some(l=>l.v>0);
  function useSmall(){
    if(!shut(leaf.south)||!shut(leaf.north)){tell("Close the large gate first. The small gate is part of it.");return false;}
    small.want=small.want?0:1;return true;
  }
  function useLeaf(name){const l=leaf[name];l.want=l.want?0:1;l.v=0;if(l.want)other(l).want=0;return true;}

  // ---- What E does ---------------------------------------------------------------------------------------------------------
  function candidate(p,look,head=1.66){
    if(!inside(p,.75))return undefined;
    const eye=[p[0],p[1],p[2]+head],found=[],add=(at,prompt,act,reach,wide=.55,bonus=0)=>{
      const d=at.map((v,i)=>v-eye[i]),flat=Math.hypot(d[0],d[1]),long=Math.hypot(...d),face=(d[0]*look[0]+d[1]*look[1]+d[2]*look[2])/long,level=(d[0]*look[0]+d[1]*look[1])/(flat*Math.hypot(look[0],look[1])||1);
      // Close to it the ring is far below his eyes; then it only matters that he turns to it.
      const facing=Math.max(face,flat<.9?level-.05:-1);
      if(flat<reach&&facing>wide)found.push({type:"street",prompt,act,aim:at,score:flat+3*(1-facing)-bonus,item:{}});
    };
    const large=!shut(leaf.south)||!shut(leaf.north),out=p[0]<-.75;
    if(!large||out||small.at>0)add([-.76,small.at>.5?4.6:4.1,-10.9],large?"The small gate works when the large gate is shut":small.want?"E  Close the small gate":"E  Open the small gate",useSmall,1.75,.6);
    for(const [name,y,word] of [["south",.09,"south"],["north",10.56,"north"]])
      add([out?-.88:-.68,y,-10.94],(leaf[name].want?"E  Close the ":"E  Open the ")+word+" half of the gate",()=>useLeaf(name),1.35,.62,.1);
    if(out)add([-.875,-.085,-10.68],"E  Ring the bell",()=>{play("bell",{at:[-.875,-.085,-10.68],level:1});return true;},1.1,.96,.12);
    return found.sort((a,b)=>a.score-b.score)[0]||null;
  }

  // ---- His step --------------------------------------------------------------------------------------------------------------
  const inside=(p,edge=0)=>p[2]<-9&&p[0]<edge&&p[0]>AREA[0]-1&&p[1]>AREA[1]-.6&&p[1]<AREA[3]+.6;
  const within=q=>q[0]>=AREA[0]-1e-9&&(q[0]>-.5||q[1]>=AREA[1]-1e-9&&q[1]<=AREA[3]+1e-9);
  const stands=q=>!fixed(q)&&!blocks(q)&&(q[0]<0||free(q));
  function step(from,d){
    const to=[...from];
    for(const i of [0,1]){const q=[...to];q[i]+=d[i];if(stands(q))to.splice(0,2,q[0],q[1]);}
    return to;
  }
  // Near the end of the walk he slows down over half a metre and stands still; nothing is in his way.
  function ends(p,d){
    let end=false;const out=[...d];
    for(const [i,lo,hi] of [[0,AREA[0],1e9],[1,AREA[1],AREA[3]]]){
      const room=out[i]<0?p[i]-lo:hi-p[i];if(p[0]>-.5&&i===1)continue;
      if(room<.5){const k=smooth(clamp(room,0,.5)/.5);out[i]*=k;if(k<.12){out[i]=0;end=true;}}
      if(Math.abs(out[i])>Math.max(0,room))out[i]=Math.sign(out[i])*Math.max(0,room);
    }
    return [out,end];
  }
  function walk(from,delta){
    if(!inside(from))return null;
    const [d,end]=ends(from,delta),wish=Math.hypot(...d);
    if(end&&Math.hypot(...delta)>1e-4)tell("The walk ends here.");
    if(wish<1e-7)return [...from.slice(0,2),ground(from[0],from[1])+sill(from)];
    let to=step(from,d);
    if(Math.hypot(to[0]-from[0],to[1]-from[1])<.5*wish){                       // a post or the edge of the opening: he goes round it
      const u=d.map(v=>v/wish);search:for(let a=.03;a<.34;a+=.03)for(const way of [1,-1]){
        const side=[u[1]*way,-u[0]*way],q=[from[0]+side[0]*a,from[1]+side[1]*a,from[2]];if(!stands(q)||!within(q))continue;
        const f=step(q,u.map(v=>v*.06));if(Math.hypot(f[0]-q[0],f[1]-q[1])<.055)continue;
        to=step(from,side.map(v=>v*Math.min(a,wish*.8)));break search;}
    }
    const z=to[0]<0?ground(to[0],to[1])+sill(to):G;return [to[0],to[1],z];
  }
  // The low step in the small gate: his foot goes over it.
  const sill=p=>small.at>.5&&p[1]>SMALL[0]&&p[1]<SMALL[1]?.04*smooth(1-Math.abs(p[0]+.73)/.30):0;
  function height(x,y,previous){return previous<-9&&x<0&&x>AREA[0]-1&&y>AREA[1]-1&&y<AREA[3]+1?ground(x,y)+sill([x,y]):null;}
  return {leaf,small,update,blocks,candidate,walk,inside,height,moving,useSmall,useLeaf,bars,span,stands,
    pose:()=>({south:leaf.south.at,north:-leaf.north.at,small:small.at*OPEN}),
    get status(){return {south:+leaf.south.at.toFixed(3),north:+leaf.north.at.toFixed(3),small:+small.at.toFixed(3),want:[leaf.south.want,leaf.north.want,small.want],moving:moving()};}};
}



