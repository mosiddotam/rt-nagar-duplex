// The prayer mats. They lie in the niches of their cabinet, folded lengthwise and rolled up flat. One press lays them out:
// each slides out, unrolls away from the cabinet and opens its outer half. The next press puts them back the same way.
// The files hold a mat as it lies on the floor; every other shape is that mesh, bent here while it moves. How the roll lies is
// in assets/indian-parts.json.
import * as THREE from "three";
import {circleRect} from "./physics.mjs";

const V=(x,y,z)=>new THREE.Vector3(x,z,-y),clamp=THREE.MathUtils.clamp,smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
// Seconds: out of the niche, down to the floor, one turn of the roll, from one turn to the next, the outer half. The other mat
// starts a little later.
const OUT=.6,DOWN=.24,TURN=.5,NEXT=.33,OPEN=.7,LATER=.4,WHOLE=OUT+DOWN+TURN+3*NEXT+OPEN;
// The outer half's far end follows, how round it bends, and how dark the mat is in its niche (its light is kept as a root).
const LAG=.3,CURL=.15,SHADE=Math.sqrt(.55);

// Across, a folded mat bends in its middle: how long that bend is at its tightest, and where it begins.
const middle=({wide,thick})=>{const tight=Math.PI*(thick+.0005)/2;return {tight,edge:(wide-tight)/2};};
// Where the mesh needs points to bend round: [0 along or 1 across, where].
function seams(mat){
  const {tight,edge}=middle(mat),lines=[0,.25,.5,.75,1].map(n=>[1,edge+n*tight]);
  for(const [from,length] of mat.roll.bends){const steps=Math.ceil(Math.PI/2/Math.acos(1-.0008*Math.PI/length));for(let i=0;i<=steps;i++)lines.push([0,from+length*i/steps]);}
  return lines;
}
// The same mesh with its triangles cut along these lines, so nothing changes where it lies flat.
function finer(geometry,rest,lines){
  const sets=[...Object.entries(geometry.attributes).map(([name,{array,itemSize,normalized}])=>({name,size:itemSize,normalized,type:array.constructor,data:Array.from(array)})),{size:6,data:Array.from(rest)}],places=sets.at(-1).data;
  let index=Array.from(geometry.index.array);
  for(const [axis,line] of lines){
    const next=[],made=new Map(),off=i=>{const d=places[i*6+axis]-line;return Math.abs(d)<.0002?0:d;};
    const between=(a,b)=>{
      const key=a<b?a+"_"+b:b+"_"+a;if(made.has(key))return made.get(key);
      const share=off(a)/(off(a)-off(b)),i=places.length/6;for(const {data,size} of sets)for(let k=0;k<size;k++)data.push(data[a*size+k]+(data[b*size+k]-data[a*size+k])*share);
      made.set(key,i);return i;
    };
    for(let t=0;t<index.length;t+=3){
      const corners=[index[t],index[t+1],index[t+2]],sides=corners.map(i=>Math.sign(off(i)));
      if(!sides.includes(1)||!sides.includes(-1)){next.push(...corners);continue;}
      for(const side of [1,-1]){
        const shape=[];corners.forEach((a,k)=>{const b=corners[(k+1)%3];if(sides[k]!==-side)shape.push(a);if(sides[k]*sides[(k+1)%3]<0)shape.push(between(a,b));});
        for(let k=2;k<shape.length;k++)next.push(shape[0],shape[k-1],shape[k]);
      }
    }
    index=next;
  }
  const result=new THREE.BufferGeometry();result.setIndex(index);
  for(const {name,data,size,type,normalized} of sets)if(name)result.setAttribute(name,new THREE.BufferAttribute(type.from(data),size,normalized));
  return {geometry:result,rest:Float32Array.from(places)};
}

export function createPrayerMats({nodeOf,state,audio,notify,radius}) {
  const sound=createClothSound({audio,state}),sets=new Map();

  // Each mat gets its own copy of the mesh, measured from the corner at the cabinet beside the other mat: u along the mat,
  // w across it towards its outer edge, s up.
  function prepare(mat){
    const object=nodeOf(mat.node),meshes=[];object.updateWorldMatrix(true,true);
    const axes=[V(...mat.along,0),V(...mat.across,0),V(0,0,1)],corner=V(...mat.corner);
    object.traverse(mesh=>{
      if(!mesh.isMesh)return;
      let geometry=mesh.geometry;const {position,normal}=geometry.attributes,n=position.count;
      const back=mesh.matrixWorld.clone().invert(),turn=new THREE.Matrix3().setFromMatrix4(back),point=new THREE.Vector3();let rest=new Float32Array(n*6);
      const spin=new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
      for(let i=0;i<n;i++){
        point.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld).sub(corner);axes.forEach((axis,k)=>{rest[i*6+k]=point.dot(axis);});
        point.fromBufferAttribute(normal,i).applyMatrix3(spin).normalize();axes.forEach((axis,k)=>{rest[i*6+3+k]=point.dot(axis);});
      }
      ({geometry,rest}=finer(geometry,rest,seams(mat)));mesh.geometry=geometry;
      for(const name of ["position","normal"])geometry.getAttribute(name).setUsage(THREE.DynamicDrawUsage);
      const own=corner.clone().applyMatrix4(back),frame=axes.map(axis=>axis.clone().applyMatrix3(turn));
      const middle=V(mat.corner[0]+mat.along[0]*mat.long/2,mat.corner[1]+mat.along[1]*mat.long/2,mat.corner[2]).applyMatrix4(back);
      geometry.boundingBox=null;geometry.boundingSphere=new THREE.Sphere(middle,mat.long+.4);
      const light=["_l0","_l1"].map(name=>geometry.getAttribute(name)).filter(Boolean).map(attribute=>({attribute,full:attribute.array.slice()}));
      // Points at the same distance along the mat bend alike: each keeps which of these distances is its own.
      const n6=rest.length/6,places=new Map(),row=new Uint16Array(n6),us=[];
      for(let i=0;i<n6;i++){const u=rest[i*6],key=Math.round(u*1e6);if(!places.has(key)){places.set(key,us.length);us.push(u);}row[i]=places.get(key);}
      meshes.push({geometry,rest,n:n6,row,us,ways:new Float64Array(us.length*9),corner:own.toArray(),frame:frame.flatMap(axis=>axis.toArray()),light});
    });
    return {...mat,meshes,clock:0,v:0,shown:null};
  }

  function pose(mat){
    if(mat.shown===mat.clock)return;mat.shown=mat.clock;
    const {long,wide,thick,stow,roll}=mat,t=mat.clock,away=1-smooth(t/OUT),low=1-smooth((t-OUT)/DOWN),shade=1-(1-SHADE)*away;
    const turns=roll.bends.map((_,i)=>Math.PI*(1-smooth((t-OUT-DOWN-i*NEXT)/TURN))),open=(t-OUT-DOWN-3*NEXT-TURN)/OPEN;
    // The middle of the folded cloth, as straight pieces and arcs: where each begins, its heading and how much it bends.
    const pieces=[[0,0,roll.half,0,0]];
    const follow=([from,x,z,angle,bend],u)=>{const d=u-from,to=angle+bend*d;return Math.abs(bend)<1e-6?[x+Math.cos(angle)*d,z+Math.sin(angle)*d,angle]:[x+(Math.sin(to)-Math.sin(angle))/bend,z+(Math.cos(angle)-Math.cos(to))/bend,to];};
    roll.bends.forEach(([from,length],i)=>{
      pieces.push([from,...follow(pieces.at(-1),from),turns[i]/length]);pieces.push([from+length,...follow(pieces.at(-1),from+length),0]);
    });
    const {tight,edge}=middle(mat);
    for(const {geometry,rest,n,row,us,ways,corner:[cx,cy,cz],frame:[ax,ay,az,bx,by,bz,ux,uy,uz],light} of mat.meshes){
      const at=geometry.attributes.position.array,to=geometry.attributes.normal.array;
      us.forEach((u,j)=>{
        let piece=pieces.length-1;while(piece&&u<pieces[piece][0])piece--;
        const [x,z,b]=follow(pieces[piece],u),fold=Math.PI*(1-smooth(open*(1+LAG)-LAG*clamp(u/long,0,1))),bend=tight+CURL*Math.sin(fold);
        ways.set([x,z,Math.cos(b),Math.sin(b),fold,bend,fold>1e-6?bend/fold:0,Math.cos(fold),Math.sin(fold)],j*9);
      });
      for(let i=0,j=0,k=0;i<n;i++,j+=6,k+=3){
        const o=row[i]*9,fold=ways[o+4],bend=ways[o+5],w=rest[j+1],nw=rest[j+4],ns=rest[j+5],nu=rest[j+3];
        let side=w,up=rest[j+2],mw=nw,mu=ns;
        // First across: the outer half over the inner one.
        if(w>edge&&fold>1e-6){
          const s=up-thick/2,beyond=w-edge-bend,r=ways[o+6];let ca,sa;
          if(beyond>=0){ca=ways[o+7];sa=ways[o+8];}else{const a=fold*(w-edge)/bend;ca=Math.cos(a);sa=Math.sin(a);}
          const over=beyond>0?beyond:0;
          side=edge+r*sa+over*ca-s*sa;up=thick/2+r*(1-ca)+over*sa+s*ca;mw=nw*ca-ns*sa;mu=nw*sa+ns*ca;
        }
        // Then along the roll.
        const cb=ways[o+2],sb=ways[o+3],off=up-roll.half,p=ways[o]-off*sb-stow[0]*away,q=ways[o+1]+off*cb+stow[1]*low,pn=nu*cb-mu*sb,qn=nu*sb+mu*cb;
        at[k]=cx+ax*p+bx*side+ux*q;at[k+1]=cy+ay*p+by*side+uy*q;at[k+2]=cz+az*p+bz*side+uz*q;
        to[k]=ax*pn+bx*mw+ux*qn;to[k+1]=ay*pn+by*mw+uy*qn;to[k+2]=az*pn+bz*mw+uz*qn;
      }
      geometry.attributes.position.needsUpdate=geometry.attributes.normal.needsUpdate=true;
      for(const one of light){
        if(one.shade===shade)continue;one.shade=shade;
        for(let i=0;i<one.full.length;i++)one.attribute.array[i]=one.full[i]*shade;
        one.attribute.needsUpdate=true;
      }
    }
  }

  // Nobody stands where the mats move: he is told to step off, the others step aside, and only then it begins. While they
  // move, nobody walks in; lying or put away, they are in nobody's way.
  const level=(item,z)=>Math.abs(z-item.mats[0].corner[2])<1.2;
  function occupied(item,family){
    const within=position=>level(item,position[2])&&circleRect(position[0],position[1],item.rect,radius+.005);
    const his=!state.sitting&&within(state.position),theirs=family?.others?.().some(({position,sitting})=>!sitting&&within(position));
    if(his&&!item.waits)notify(item.target>.5?"Step back a little and the prayer mats are laid out.":"Step off the prayer mats and they are folded away.");
    item.waits=his;
    // Asks as a drawer does that comes out over the whole place; its reach is a little wider, because "holds" looks closer.
    if(theirs)family.holds({...item,kind:"drawer",solid:true,rect:item.rect.map((n,i)=>i%2?n+(i>1?.06:-.06):n-100+(i>1?.06:-.06)),delta:[100,0,0],progress:0,target:1});
    return his||Boolean(theirs);
  }
  function moves(item,dt,family){
    if(item.kind!=="mats")return false;
    if(!sets.has(item))sets.set(item,item.mats.map(prepare));
    const mats=sets.get(item),end=item.target>.5?WHOLE:0,rests=mats.every(mat=>mat.clock===0)||mats.every(mat=>mat.clock===WHOLE);
    let fastest=0;
    if(mats.every(mat=>mat.clock===end))item.waits=false;
    else if(!(rests&&occupied(item,family))){
      const lead=Math.abs(mats[0].clock-(WHOLE-end));
      mats.forEach((mat,i)=>{
        const want=mat.clock===end||i&&lead<LATER&&mats[0].clock!==end?0:Math.sign(end-mat.clock);
        mat.v+=clamp(want-mat.v,-dt/.12,dt/.12);
        const next=mat.clock+mat.v*dt;mat.clock=mat.v*(end-mat.clock)>0&&(next-end)*(mat.clock-end)<=0?end:clamp(next,0,WHOLE);
        if(mat.clock===end)mat.v=0;
        fastest=Math.max(fastest,Math.abs(mat.v));
      });
    }
    mats.forEach(pose);
    item.progress=mats.reduce((sum,mat)=>sum+mat.clock,0)/WHOLE/mats.length;item.solid=item.progress>0&&item.progress<1;
    const [a,b,c,d]=item.rect;
    if(level(item,state.position[2]))sound(fastest*clamp(1-Math.hypot(state.position[0]-(a+c)/2,state.position[1]-(b+d)/2)/6,0,1));
    return true;
  }

  // He looks at the cabinet, or at the floor before it, or at any part of the mats that lie there.
  function aim(item,camera){
    if(item.kind!=="mats")return null;
    const ahead=camera.getWorldDirection(new THREE.Vector3()),lies=item.target>.5,spots=[];
    for(const {corner:[x,y,z],along,across,long,wide} of item.mats)for(const u of lies?[.12,.5,.88].map(n=>n*long):[-.05,.35])
      spots.push(V(x+along[0]*u+across[0]*wide/2,y+along[1]*u+across[1]*wide/2,z+(u<0?.15:.02)));
    const near=spots.filter(spot=>Math.hypot(spot.x-state.position[0],spot.z+state.position[1])<1.5),worth=spot=>ahead.dot(spot.clone().sub(camera.position).normalize());
    return (near.length?near:spots).reduce((best,spot)=>worth(spot)>worth(best)?spot:best);
  }

  return {moves,aim,offered:item=>item.kind!=="mats"||!state.sitting&&!state.seatApproach,
    get status(){return [...sets].map(([item,mats])=>({id:item.id,at:mats.map(mat=>mat.clock/WHOLE),waits:Boolean(item.waits),solid:Boolean(item.solid)}));}};
}

// Cloth sliding over itself: soft noise that follows the movement and fades by itself.
function createClothSound({audio,state}) {
  let context=null,out;
  function build(){
    context=audio();out=context.createGain();out.gain.value=0;out.connect(context.destination);
    const length=context.sampleRate*2,buffer=context.createBuffer(1,length,context.sampleRate),samples=buffer.getChannelData(0);
    let low=0;for(let i=0;i<length;i++){low=low*.7+(Math.random()*2-1)*.3;samples[i]=low*Math.min(1,i/2000,(length-i)/2000)*(.55+.45*Math.sin(i/context.sampleRate*Math.PI*5)**2);}
    const noise=context.createBufferSource(),filter=context.createBiquadFilter();noise.buffer=buffer;noise.loop=true;
    filter.type="bandpass";filter.frequency.value=1500;filter.Q.value=.5;noise.connect(filter);filter.connect(out);noise.start();
  }
  return speed=>{
    if(!context){if(!state.sound||!speed)return;build();}
    const now=context.currentTime;
    out.gain.cancelScheduledValues(now);out.gain.setTargetAtTime(state.sound?.05*speed:0,now,.06);out.gain.setTargetAtTime(0,now+.4,.1);
  };
}
