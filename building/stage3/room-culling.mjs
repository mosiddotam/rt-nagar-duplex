// Leaves out what the camera can't see: whatever is behind walls, floors and closed solid doors.
// The rooms and the gaps between them are worked out from metadata.layout and the wall colliders, so they follow the plan.
// Meshes are hidden only while three.js draws; every other part of the app still finds them visible.
// userData.alwaysDraw=true on a mesh or group keeps it out of this. The building's core has that too, because it chooses for itself what
// is seen from the lobby and the stairs; but from inside a home it is seen only through the front door, so there it is left out like the rest.
import * as THREE from "three";

// RECESS: how far behind the face of a wall something can lie and still belong to the room, like the coloured walls behind the beds (3 cm).
const TOUCH=.02,RECESS=.04,HAIR=.001,SHADER_REACH=.3,NEAREST=.001,MAX_STEPS=4000,TRIANGLES_A_FRAME=4000,NEW_A_FRAME=12,GRID=.05,ROOF=.3,LOWEST_HEAD=1.8;
// CLEAR: added to what the near plane of the camera reaches. BLOCK: how finely a large mesh is looked at, in metres, and MOST_BLOCKS: in how many parts.
const CLEAR=.005,BLOCK=1.5,MOST_BLOCKS=64;
const mm=n=>Math.round(n*1000)/1000;
const inside=(x,y,r)=>x>r[0]&&x<r[2]&&y>r[1]&&y<r[3];
// What closes a storey's boundary, seen from the room or from the band between the storeys.
const FLOOR=1,CEILING=2,LINTEL=4,FLOOR_BELOW=8,CEILING_ABOVE=16;

function storeysOf({layout,colliders}){
  const levels=[...layout.levels].sort((a,b)=>a.elevation-b.elevation);
  return levels.map((level,index)=>{
    const base=level.elevation,own=kind=>colliders.filter(c=>c.name.startsWith(level.id+" "+kind)&&/ (wall|sill)\d+$/.test(c.name));
    const walls=own("wall"),sills=own("sill"),last=index===levels.length-1;
    return {level,base,top:Math.max(...walls.map(w=>w.z1)),
      // The walls stand a little above the floor, and that slit can be looked through.
      foot:Math.max(0,...walls.map(w=>mm(w.z0-base))),walls:walls.map(w=>w.rect.map(mm)),sills:sills.map(w=>w.rect.map(mm)),
      wells:last?[]:[index===levels.length-2?layout.terrace?.required_stair_opening_m:null,...(level.stairs||[]).map(s=>s?.rect)].filter(Boolean).map(r=>r.map(mm))};
  });
}
const plateOf=metadata=>metadata.layout.plate.map(mm);

// ---- What is measured on a mesh is kept with it, so that a home that comes or goes costs only its own meshes -----------------------------
const REACH=.06,SMALL=.0008,kept=new WeakMap();
const versionOf=a=>a?a.version??a.data.version:-1;
// Everything the measures of a mesh depend on. A new record as soon as one of these differs.
function recordOf(o,place=o.matrixWorld){
  const {geometry}=o,{index,attributes:{position}}=geometry,side=[].concat(o.material)[0].side,e=place.elements,{start,count}=geometry.drawRange;
  let r=kept.get(o);
  if(r&&r.geometry===geometry&&r.position===position&&r.index===index&&r.versions[0]===versionOf(position)&&r.versions[1]===versionOf(index)&&r.side===side&&r.range[0]===start&&r.range[1]===count){
    let same=true;for(let i=0;same&&i<16;i++)same=r.matrix[i]===e[i];
    if(same)return r;
  }
  kept.set(o,r={geometry,position,index,versions:[versionOf(position),versionOf(index)],side,range:[start,count],matrix:Float64Array.from(e),turned:place.determinant()<0?-1:1,flat:null,walls:null});
  return r;
}
// All corners in the world, x y z after one another. The same buffer each time.
const WHOLE=new Map([[Uint32Array,4294967295],[Uint16Array,65535],[Uint8Array,255],[Uint8ClampedArray,255],[Int32Array,2147483647],[Int16Array,32767],[Int8Array,127]]);
let room=new Float64Array(3e5);
function cornersOf({position,matrix:e}){
  const n=position.count;if(room.length<n*3)room=new Float64Array(n*3);
  const data=position.isInterleavedBufferAttribute?position.data:null,array=data?data.array:position.array,step=data?data.stride:position.itemSize,first=data?position.offset:0;
  const plain=data||position.getX===THREE.BufferAttribute.prototype.getX,whole=position.normalized?WHOLE.get(array.constructor)||0:1;
  for(let i=0,k=0,at=first;i<n;i++,k+=3,at+=step){
    let x,y,z;
    if(!plain||!whole){x=position.getX(i);y=position.getY(i);z=position.getZ(i);}
    else if(whole===1){x=array[at];y=array[at+1];z=array[at+2];}
    else{x=Math.max(array[at]/whole,-1);y=Math.max(array[at+1]/whole,-1);z=Math.max(array[at+2]/whole,-1);}
    room[k]=e[0]*x+e[4]*y+e[8]*z+e[12];room[k+1]=e[1]*x+e[5]*y+e[9]*z+e[13];room[k+2]=e[2]*x+e[6]*y+e[10]*z+e[14];
  }
  return room;
}
// Its level triangles that reach the middle of a square of the 5 cm grid: height, the side they show (0 both), and those squares.
function flatOf(r,hull,columns,rows){
  if(r.flat&&r.flat.hull.every((n,i)=>n===hull[i]))return r.flat;
  const P=cornersOf(r),list=r.index?.array,count=(r.index||r.position).count,heights=[],shown=[],from=[],squares=[];let last=NaN,seen=NaN;
  for(let n=0;n+2<count;n+=3){
    const a=(list?list[n]:n)*3,b=(list?list[n+1]:n+1)*3,c=(list?list[n+2]:n+2)*3;
    const x0=P[a],x1=P[b],x2=P[c],y0=-P[a+2],y1=-P[b+2],y2=-P[c+2];
    const i0=Math.max(0,Math.ceil((Math.min(x0,x1,x2)-hull[0])/GRID-.5)),i1=Math.min(columns-1,Math.floor((Math.max(x0,x1,x2)-hull[0])/GRID-.5));if(i0>i1)continue;
    const j0=Math.max(0,Math.ceil((Math.min(y0,y1,y2)-hull[1])/GRID-.5)),j1=Math.min(rows-1,Math.floor((Math.max(y0,y1,y2)-hull[1])/GRID-.5));if(j0>j1)continue;
    const ux=P[b]-P[a],uy=P[b+1]-P[a+1],uz=P[b+2]-P[a+2],vx=P[c]-P[a],vy=P[c+1]-P[a+1],vz=P[c+2]-P[a+2];
    const nx=uy*vz-uz*vy,ny=uz*vx-ux*vz,nz=ux*vy-uy*vx,length=Math.sqrt(nx*nx+ny*ny+nz*nz);
    if(Math.abs(ny)<.95*length||!length)continue;
    const z=(P[a+1]+P[b+1]+P[c+1])/3,faces=r.side===THREE.DoubleSide?0:Math.sign(ny)*r.turned*(r.side===THREE.BackSide?-1:1);
    const area=(x1-x0)*(y2-y0)-(x2-x0)*(y1-y0),before=squares.length;
    for(let i=i0;i<=i1;i++){
      const px=hull[0]+(i+.5)*GRID;
      for(let j=j0;j<=j1;j++){
        const py=hull[1]+(j+.5)*GRID;
        if(((x1-x0)*(py-y0)-(px-x0)*(y1-y0))*area>=-1e-9&&((x2-x1)*(py-y1)-(px-x1)*(y2-y1))*area>=-1e-9&&((x0-x2)*(py-y2)-(px-x2)*(y0-y2))*area>=-1e-9)squares.push(i*rows+j);
      }
    }
    if(squares.length>before&&(z!==last||faces!==seen)){heights.push(last=z);shown.push(seen=faces);from.push(before);}
  }
  from.push(squares.length);
  return r.flat={hull:hull.slice(),heights:Float64Array.from(heights),shown:Int8Array.from(shown),from:Int32Array.from(from),squares:Int32Array.from(squares)};
}
// Its upright triangles square to the plan, for each axis: corners [along,up] x 3, the turn, the nearest and farthest depth, and which way they face
// (1 up the axis, 2 down it, 3 both). near(axis,at): those close to a line of the plan, one list for each way.
function wallsOf(r){
  if(r.walls)return r.walls;
  const P=cornersOf(r),list=r.index?.array,count=(r.index||r.position).count,start=r.range[0],end=Math.min(count,start+r.range[1]),flip=r.turned*(r.side===THREE.BackSide?-1:1),found=[{at:[],turn:[],depth:[],ways:[]},{at:[],turn:[],depth:[],ways:[]}];
  for(let n=start;n+2<end;n+=3){
    const a=(list?list[n]:n)*3,b=(list?list[n+1]:n+1)*3,c=(list?list[n+2]:n+2)*3;
    for(let axis=0;axis<2;axis++){
      const k=axis?2:0,m=axis?-1:1,d0=m*P[a+k],d1=m*P[b+k],d2=m*P[c+k];
      if(Math.abs(d1-d0)>.002||Math.abs(d2-d0)>.002)continue;
      const u=axis?0:2,w=axis?1:-1,u0=w*P[a+u],u1=w*P[b+u],u2=w*P[c+u],z0=P[a+1],z1=P[b+1],z2=P[c+1],area=(u1-u0)*(z2-z0)-(u2-u0)*(z1-z0);
      if(Math.abs(area)<SMALL)continue;
      const q=found[axis];q.at.push(u0,z0,u1,z1,u2,z2);q.turn.push(Math.sign(area));q.depth.push(Math.min(d0,d1,d2),Math.max(d0,d1,d2));
      // It has to face out of the wall.
      const face=area*flip*(axis?1:-1);q.ways.push(r.side===THREE.DoubleSide?3:(face<0?0:1)|(-face<0?0:2));
    }
  }
  const lists=found.map(q=>({at:Float64Array.from(q.at),turn:Int8Array.from(q.turn),depth:Float64Array.from(q.depth),ways:Uint8Array.from(q.ways)})),lines=[new Map(),new Map()];
  return r.walls={near(axis,at){
    let two=lines[axis].get(at);if(two)return two;
    const q=lists[axis],picked=[[],[]];
    for(let i=0;i<q.turn.length;i++)if(q.depth[i*2]>at-REACH&&q.depth[i*2+1]<at+REACH){if(q.ways[i]&1)picked[0].push(i);if(q.ways[i]&2)picked[1].push(i);}
    two=picked.map(rows=>{
      if(!rows.length)return null;
      const box=[Infinity,Infinity,-Infinity,-Infinity];
      for(const i of rows)for(let k=0;k<6;k+=2){const u=q.at[i*6+k],z=q.at[i*6+k+1];if(u<box[0])box[0]=u;if(z<box[1])box[1]=z;if(u>box[2])box[2]=u;if(z>box[3])box[3]=z;}
      return {rows:Int32Array.from(rows),box,...q};
    });
    lines[axis].set(at,two);return two;
  }};
}

// The heights at which floors and ceilings are looked for: [layer, what it closes, the side it shows, from, to], and those a mesh reaches.
function bandsOf(storeys){
  return storeys.flatMap((s,i)=>{
    const next=storeys[i+1];
    return [[i,FLOOR,1,s.base-.05,s.base+.02],[i,FLOOR_BELOW,-1,i?storeys[i-1].top+.01:s.base-.3,s.base+.02],
      [i+1,CEILING,-1,s.top-.5,s.top+.01],[i+1,LINTEL,-1,s.base+LOWEST_HEAD,s.top+.01],[i+1,CEILING_ABOVE,1,s.top-.5,next?next.base-.01:s.top+ROOF]];
  });
}
function bandsAt(wanted,box){
  const low=box.min.y,high=box.max.y,flat=high-low<.02;
  return wanted.filter(([,bit,,z0,z1])=>high>=z0&&low<=z1&&(bit===CEILING||bit===LINTEL||flat||low<z1-.021));
}
// Measures ahead what a plan will ask for, a little in each picture, so that the plan itself finds everything done. parts: [mesh, the place it will
// have in the world]. leaves: [door leaf, the axis across it], measured while at(run) holds them in their place. It only fills the store: a mesh that
// arrives otherwise than announced is measured again then. A slow computer has long pictures; there it takes up to a quarter of each.
async function measureAhead(metadata,{parts,leaves:doors=[],at=run=>run()},{pause=()=>new Promise(done=>requestAnimationFrame(done)),least=4,most=16,stopped=()=>false}={}){
  const hull=plateOf(metadata),storeys=storeysOf(metadata),wanted=bandsOf(storeys),columns=Math.ceil((hull[2]-hull[0])/GRID),rows=Math.ceil((hull[3]-hull[1])/GRID),box=new THREE.Box3();
  const lines=[0,1].map(axis=>[...new Set(storeys.flatMap(s=>[hull,...s.walls,...s.level.openings.map(o=>o.at.map(mm)),...s.level.rooms.flatMap(r=>[r.rect.map(mm),...(r.cutouts||[]).map(c=>c.map(mm))]),...s.wells])
    .flatMap(r=>[r[axis],r[axis+2]]).map(n=>Math.min(Math.max(n,hull[axis]),hull[axis+2])))]);
  let began=performance.now(),share=least;
  // False when nobody needs it any more.
  const rest=async()=>{
    if(performance.now()-began<share)return !stopped();
    const worked=performance.now()-began,left=performance.now();await pause();began=performance.now();
    share=Math.min(most,Math.max(least,(worked+began-left)/4));return !stopped();
  };
  for(const [leaf,axis] of doors){at(()=>measureLeaf(leaf,axis));if(!await rest())return false;}
  for(const [o,place] of parts){
    if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||!o.geometry?.attributes.position)continue;
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(place);
    const near=[lines[0].filter(at=>box.max.x>at-REACH&&box.min.x<at+REACH),lines[1].filter(at=>-box.min.z>at-REACH&&-box.max.z<at+REACH)],level=bandsAt(wanted,box).length>0;
    if(!level&&!near[0].length&&!near[1].length)continue;
    const r=recordOf(o,place);
    if(level){flatOf(r,hull,columns,rows);if(!await rest())return false;}
    if(near[0].length||near[1].length){const walls=wallsOf(r);near.forEach((list,axis)=>{for(const at of list)walls.near(axis,at);});if(!await rest())return false;}
  }
  return true;
}

// The same for the scene as it is, before the first plan is worked out.
const across=([x0,y0,x1,y1])=>x1-x0>y1-y0?1:0;
export function measureScene({scene,metadata,doors=[]},settings){
  scene.updateMatrixWorld(true);const parts=[];
  scene.traverseVisible(o=>{if(o.isMesh)parts.push([o,o.matrixWorld.clone()]);});
  return measureAhead(metadata,{parts,leaves:doors.filter(d=>d.kind==="door"&&!d.subtype&&!d.glazed&&d.object).map(d=>[d.object,across(d.rect)])},settings);
}

// Where the model really has floors and ceilings, on a 5 cm grid. The plan doesn't say which rooms go without.
function measureSlabs(scene,metadata,solid){
  const storeys=storeysOf(metadata),hull=plateOf(metadata),columns=Math.ceil((hull[2]-hull[0])/GRID),rows=Math.ceil((hull[3]-hull[1])/GRID);
  const layers=Array.from({length:storeys.length+1},()=>new Uint8Array(columns*rows)),wanted=bandsOf(storeys);
  const ceilings=storeys.map(()=>new Float32Array(columns*rows).fill(Infinity)),heads=storeys.map(()=>new Float32Array(columns*rows).fill(Infinity));
  const box=new THREE.Box3();
  scene.updateMatrixWorld(true);
  scene.traverseVisible(o=>{
    if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||!solid(o))return;
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    const here=bandsAt(wanted,box);
    if(!here.length)return;
    const {heights,shown,from,squares}=flatOf(recordOf(o),hull,columns,rows);
    for(let k=0;k<heights.length;k++){
      const z=heights[k],faces=shown[k];
      for(const w of here)if(z>=w[3]&&z<=w[4]&&(!faces||faces===w[2])){
        const bit=w[1],layer=layers[w[0]],height=ceilings[w[0]-1],head=heads[w[0]-1];
        if(bit===CEILING)for(let q=from[k],end=from[k+1];q<end;q++){const n=squares[q];if(!(layer[n]&CEILING)||z>height[n])height[n]=z;layer[n]|=CEILING;}
        else if(bit===LINTEL)for(let q=from[k],end=from[k+1];q<end;q++){const n=squares[q];if(z<head[n])head[n]=z;layer[n]|=LINTEL;}
        else for(let q=from[k],end=from[k+1];q<end;q++)layer[squares[q]]|=bit;
      }
    }
  });
  return {columns,rows,layers,ceilings,heads};
}

// The part of a door leaf that is closed right across, and the depths between which its edge is solid all the way round.
// Handles, hinges and carving stand outside that. Null if there are holes through the leaf, or it is open from one side.
const leaves=new WeakMap();
function measureLeaf(object,axis){
  const now=[axis];object.traverse(o=>{now.push(o.visible);if(o.isMesh)now.push(o.geometry,o.geometry.index,o.geometry.attributes.position,versionOf(o.geometry.index),versionOf(o.geometry.attributes.position),[].concat(o.material)[0].side,...o.matrixWorld.elements);});
  const had=leaves.get(object);if(had&&had.now.length===now.length&&had.now.every((q,i)=>q===now[i]))return had.leaf;
  const leaf=measureLeafNow(object,axis);leaves.set(object,{now,leaf});return leaf;
}
function measureLeafNow(object,axis){
  const along=1-axis,bounds=new THREE.Box3().setFromObject(object),STEP=.005,INSET=.0005;
  const lo=[bounds.min.x,-bounds.max.z,bounds.min.y],hi=[bounds.max.x,-bounds.min.z,bounds.max.y];
  const [u,v]=[along,2].map(k=>{const length=hi[k]-lo[k]-2*INSET,count=Math.max(2,Math.ceil(length/STEP)+1);return {k,from:lo[k]+INSET,count,step:length/(count-1)};});
  const first=new Float32Array(u.count*v.count).fill(Infinity),last=new Float32Array(u.count*v.count).fill(-Infinity);
  object.traverseVisible(o=>{
    if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh)return;
    const r=recordOf(o),P=cornersOf(r),{side}=r,list=r.index?.array,count=(r.index||r.position).count,k=axis?0:2,m=axis?1:-1,e=axis?2:0,w=axis?-1:1;
    const flip=(axis?-1:1)*r.turned*(side===THREE.BackSide?-1:1);
    for(let n=0;n+2<count;n+=3){
      const a=(list?list[n]:n)*3,b=(list?list[n+1]:n+1)*3,c=(list?list[n+2]:n+2)*3;
      const U0=(m*P[a+k]-u.from)/u.step,U1=(m*P[b+k]-u.from)/u.step,U2=(m*P[c+k]-u.from)/u.step,V0=(P[a+1]-v.from)/v.step,V1=(P[b+1]-v.from)/v.step,V2=(P[c+1]-v.from)/v.step;
      const i0=Math.max(0,Math.ceil(Math.min(U0,U1,U2))),i1=Math.min(u.count-1,Math.floor(Math.max(U0,U1,U2))),j0=Math.max(0,Math.ceil(Math.min(V0,V1,V2))),j1=Math.min(v.count-1,Math.floor(Math.max(V0,V1,V2)));
      if(i0>i1||j0>j1)continue;
      const area=(U1-U0)*(V2-V0)-(U2-U0)*(V1-V0);if(Math.abs(area)<1e-9)continue;
      const D0=w*P[a+e],D1=w*P[b+e],D2=w*P[c+e],front=side===THREE.DoubleSide||area*flip<0,back=side===THREE.DoubleSide||area*flip>0;
      const u1=U1-U0,u2=U2-U0,v1=V1-V0,v2=V2-V0,d1=D1-D0,d2=D2-D0;
      for(let i=i0;i<=i1;i++){
        const q1=(i-U0)*v2,q2=(i-U0)*v1,line=i*v.count;
        for(let j=j0;j<=j1;j++){
          const f=(q1-u2*(j-V0))/area;if(f<-1e-9)continue;
          const g=(u1*(j-V0)-q2)/area;if(g<-1e-9||f+g>1+1e-9)continue;
          const depth=D0+f*d1+g*d2,at=line+j;
          if(front&&depth<first[at])first[at]=depth;
          if(back&&depth>last[at])last[at]=depth;
        }
      }
    }
  });
  const edge=[0,u.count-1,0,v.count-1],closed=at=>first[at]<=last[at]+1e-6;
  const line=side=>{
    const list=[];
    if(side<2)for(let j=edge[2];j<=edge[3];j++)list.push(edge[side]*v.count+j);
    else for(let i=edge[0];i<=edge[1];i++)list.push(i*v.count+edge[side]);
    return list;
  };
  // Leave out what only sticks out at the edge.
  for(let tries=0;;tries++){
    const open=[0,1,2,3].map(side=>{const list=line(side);return list.filter(at=>!closed(at)).length/(list.length||1);}),most=Math.max(...open);
    if(!most)break;
    const side=open.indexOf(most);edge[side]+=side%2?-1:1;
    if(tries>24||edge[0]>=edge[1]||edge[2]>=edge[3])return null;
  }
  let from=-Infinity,to=Infinity;
  for(let side=0;side<4;side++)for(const at of line(side)){from=Math.max(from,first[at]);to=Math.min(to,last[at]);}
  if(to-from<.004)return null;
  for(let i=edge[0];i<=edge[1];i++)for(let j=edge[2];j<=edge[3];j++){const at=i*v.count+j;if(!closed(at)||first[at]>to||last[at]<from)return null;}
  return {faces:[from,to],along:[u.from+edge[0]*u.step,u.from+edge[1]*u.step],up:[v.from+edge[2]*v.step,v.from+edge[3]*v.step]};
}

// Plan coordinates in here: x east, y north, z up. A cell is a room, a gap in a wall, a connected open area,
// the slit under a storey's walls, or the band between two storeys. slabs: from measureSlabs; without it the plan is taken at its word.
export function planCells(metadata,slabs){
  const hull=plateOf(metadata),storeys=storeysOf(metadata),cells=[{name:"outside",kind:"outside",gaps:[]}],gaps=[];
  const add=cell=>{cells.push({gaps:[],...cell});return cells.length-1;};
  // b lies on the higher side of the axis.
  // way: 1 only from a to b, -1 only from b to a, 0 both.
  const connect=(a,b,axis,at,min,max,way=0)=>{
    const gap={a,b,axis,at,min,max,way};gaps.push(gap);if(way>=0)cells[a].gaps.push([gap,b,1]);if(way<=0)cells[b].gaps.push([gap,a,-1]);
  };
  const flat=(a,b,z,r,way)=>connect(a,b,2,z,[r[0]-TOUCH,r[1]-TOUCH,z],[r[2]+TOUCH,r[3]+TOUCH,z],way);
  const spot=(x,y)=>Math.min(slabs.columns-1,Math.max(0,Math.floor((x-hull[0])/GRID)))*slabs.rows+Math.min(slabs.rows-1,Math.max(0,Math.floor((y-hull[1])/GRID)));
  const bits=(layer,x,y)=>slabs.layers[layer][spot(x,y)];
  const inWell=(index,x,y)=>!!storeys[index]?.wells.some(w=>inside(x,y,w));
  // A ceiling without a top still closes the room below it: each way is looked at by itself. Without a way: open in one of them.
  const floorOpen=(index,x,y,way=0)=>{
    if(inWell(index-1,x,y))return true;
    if(!slabs)return false;
    const b=bits(index,x,y),down=!(b&FLOOR),up=index>0?!(b&FLOOR_BELOW):down;return way>0?up:way<0?down:up||down;
  };
  const ceilingOpen=(index,x,y,cell,way=0)=>{
    if(inWell(index,x,y))return true;
    const last=index===storeys.length-1;
    if(!slabs)return last&&cell?.kind==="open";
    const b=bits(index+1,x,y),up=!(b&(cell?.opening?LINTEL:CEILING)),down=last?up:!(b&CEILING_ABOVE);return way>0?up:way<0?down:up||down;
  };
  for(const [index,s] of storeys.entries()){
    const {level}=s,openings=level.openings.map(o=>({...o,at:o.at.map(mm)}));
    const rooms=level.rooms.map(r=>({name:r.name,rect:r.rect.map(mm),cutouts:(r.cutouts||[]).map(c=>c.map(mm))}));
    const wells=[...s.wells,...(storeys[index-1]?.wells||[])];
    const lines=axis=>[...new Set([hull,...s.walls,...openings.map(o=>o.at),...rooms.flatMap(r=>[r.rect,...r.cutouts]),...wells]
      .flatMap(r=>[r[axis],r[axis+2]]).map(n=>Math.min(Math.max(n,hull[axis]),hull[axis+2])))].sort((a,b)=>a-b);
    const xs=s.xs=lines(0),ys=s.ys=lines(1),columns=xs.length-1,rows=ys.length-1,grid=s.grid=new Int16Array(columns*rows).fill(-2);
    const known=new Map(),cell=(key,make)=>{if(!known.has(key))known.set(key,add({level:level.id,...make()}));return known.get(key);};
    for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
      const x=(xs[i]+xs[i+1])/2,y=(ys[j]+ys[j+1])/2,o=openings.findIndex(o=>inside(x,y,o.at));
      if(o>=0)grid[i*rows+j]=cell("o"+o,()=>({name:level.id+" "+openings[o].type+o,kind:openings[o].type,opening:openings[o]}));
      else if(s.walls.some(w=>inside(x,y,w)))grid[i*rows+j]=-1;
      else{
        const r=rooms.findIndex(r=>inside(x,y,r.rect)&&!r.cutouts.some(c=>inside(x,y,c)));
        if(r>=0)grid[i*rows+j]=cell("r"+r,()=>({name:level.id+" "+rooms[r].name,kind:"room"}));
      }
    }
    // What no room claims: stair well, terrace, balconies. Connected pieces become one cell each.
    for(let start=0;start<grid.length;start++)if(grid[start]===-2){
      const id=add({name:level.id+" open area "+cells.length,kind:"open",level:level.id}),stack=[start];
      while(stack.length){
        const n=stack.pop();if(grid[n]!==-2)continue;grid[n]=id;
        const i=Math.floor(n/rows),j=n%rows;
        if(i)stack.push(n-rows);if(i<columns-1)stack.push(n+rows);if(j)stack.push(n-1);if(j<rows-1)stack.push(n+1);
      }
    }
    s.low=index?storeys[index-1].top:s.base-.3;
    s.band=add({name:"under "+level.id,kind:"band"});s.slit=s.foot>HAIR?add({name:level.id+" wall foot",kind:"foot"}):-1;
    s.raised=id=>id===-1||cells[id]?.opening?.sill>0;
    const heights=(a,b)=>{
      let z0=s.base-HAIR,z1=s.top+HAIR;
      for(const id of [a,b]){const o=cells[id].opening;if(o?.sill!==undefined)z0=Math.max(z0,s.base+o.sill-TOUCH);if(o?.head!==undefined)z1=Math.min(z1,s.base+o.head+TOUCH);}
      return [z0,z1];
    };
    const at=(i,j)=>i<0||j<0||i>=columns||j>=rows?0:grid[i*rows+j];
    const border=(axis,lines,across,count,look)=>{
      for(let i=0;i<lines.length;i++)for(let j=0,from=0;j<=count;j++){
        const now=j<count?look(i,j):[-1,-1],before=look(i,from);
        if(j<count&&now[0]===before[0]&&now[1]===before[1])continue;
        const [a,b]=before,join=(a,b,z0,z1)=>{
          const min=[0,0,z0],max=[0,0,z1];
          min[axis]=max[axis]=lines[i];min[1-axis]=across[from]-TOUCH;max[1-axis]=across[j]+TOUCH;connect(a,b,axis,lines[i],min,max);
        };
        if(a!==b&&a>=0&&b>=0)join(a,b,...heights(a,b));
        if(s.slit>=0&&s.raised(a)!==s.raised(b))join(s.raised(a)?s.slit:a,s.raised(b)?s.slit:b,s.base-HAIR,s.base+s.foot+HAIR);
        from=j;
      }
    };
    border(0,xs,ys,rows,(i,j)=>[at(i-1,j),at(i,j)]);
    border(1,ys,xs,columns,(j,i)=>[at(i,j-1),at(i,j)]);
  }
  const each=(s,rect,found)=>{
    const rows=s.ys.length-1;
    for(let i=0;i<s.xs.length-1;i++)if(s.xs[i+1]>rect[0]&&s.xs[i]<rect[2])for(let j=0;j<rows;j++)if(s.ys[j+1]>rect[1]&&s.ys[j]<rect[3])found(s.grid[i*rows+j],i,j);
  };
  // Holes in floors and ceilings, and the band between the storeys that they and the wall tops open into.
  for(const [index,s] of storeys.entries()){
    // Gathered under numbers: floor of a cell, slit under a wall or sill, ceiling of a cell; each for both ways.
    const holes=new Map(),half=GRID/2,above=storeys[index+1]?.band??0,last=index===storeys.length-1,blocks=[...s.walls,...s.sills];
    const grow=(kind,n,way,x,y,a,b,z)=>{
      const key=((n*3+kind)*2)+(way>0?0:1),h=holes.get(key);
      if(!h)holes.set(key,{r:[x-half,y-half,x+half,y+half],a,b,z,way});
      else{const {r}=h;if(x-half<r[0])r[0]=x-half;if(y-half<r[1])r[1]=y-half;if(x+half>r[2])r[2]=x+half;if(y+half>r[3])r[3]=y+half;}
    };
    for(let i=0;i<s.xs.length-1;i++)for(let j=0;j<s.ys.length-1;j++){
      const id=s.grid[i*(s.ys.length-1)+j],cell=cells[id],raised=s.raised(id),top=cell?.opening?LINTEL:CEILING;
      const mx=(s.xs[i]+s.xs[i+1])/2,my=(s.ys[j]+s.ys[j+1])/2,wellBelow=inWell(index-1,mx,my),wellHere=inWell(index,mx,my),lows=slabs?.layers[index],highs=slabs?.layers[index+1];
      for(let x=(Math.floor(s.xs[i]/GRID)+.5)*GRID;x<s.xs[i+1];x+=GRID)if(x>s.xs[i]){const column=slabs?Math.min(slabs.columns-1,Math.max(0,Math.floor((x-hull[0])/GRID)))*slabs.rows:0;for(let y=(Math.floor(s.ys[j]/GRID)+.5)*GRID;y<s.ys[j+1];y+=GRID)if(y>s.ys[j]){
        // Which ways the floor and the ceiling are open here; see floorOpen and ceilingOpen.
        const n=slabs?column+Math.min(slabs.rows-1,Math.max(0,Math.floor((y-hull[1])/GRID))):0,low=slabs?lows[n]:0,high=slabs?highs[n]:0;let up,down,over,under;
        if(wellBelow)up=down=true;else if(!slabs)up=down=false;else{down=!(low&FLOOR);up=index>0?!(low&FLOOR_BELOW):down;}
        if(wellHere)over=under=true;else if(!slabs)over=under=last&&cell?.kind==="open";else{over=!(high&top);under=last?over:!(high&CEILING_ABOVE);}
        if(!up&&!down&&(id<0||!over&&!under))continue;
        for(const way of [1,-1]){
          if(way>0?up:down){
            if(!raised)grow(0,id,way,x,y,s.band,id,s.base);
            else if(s.slit>=0)for(let w=0;w<blocks.length;w++)if(inside(x,y,blocks[w]))grow(1,w,way,x,y,s.band,s.slit,s.base);
          }
          if(id>=0&&(way>0?over:under))grow(2,id,way,x,y,id,above,s.top);
        }
      }}
    }
    for(const {r,a,b,z,way} of holes.values())flat(a,b,z,r,way);
    for(const axis of [0,1])for(const side of [0,2]){
      const min=[hull[0],hull[1],s.low],max=[hull[2],hull[3],s.base];min[axis]=max[axis]=hull[axis+side];
      connect(side?s.band:0,side?0:s.band,axis,hull[axis+side],min,max);
    }
  }
  flat(0,storeys[0].band,storeys[0].low,hull);
  // The plan says only of windows how high they are. A doorway is as high as the lowest thing over it.
  for(const [index,s] of storeys.entries())if(slabs)for(const cell of cells)if(cell.level===s.level.id&&cell.opening&&cell.opening.head===undefined){
    const r=cell.opening.at;let low=Infinity;
    for(let x=r[0]+GRID/2;x<r[2];x+=GRID)for(let y=r[1]+GRID/2;y<r[3];y+=GRID)low=Math.min(low,slabs.heads[index][spot(x,y)]);
    if(low<Infinity)cell.head=low-s.base;
  }
  // Whether something between these heights is clear of a cell's sill and lintel.
  const free=(s,id,z0,z1)=>{
    const cell=cells[id],o=cell?.opening;
    return id>=0&&!(o?.sill!==undefined&&z0<s.base+o.sill||o&&z1>s.base+(o.head??cell.head??LOWEST_HEAD));
  };
  // The bounds on the screen of the part of a flat piece that lies in an upright box, or null. Its corners are [x,y,z, screen x,screen y].
  const part=(corners,r,z0=-Infinity,z1=Infinity)=>{
    let list=corners;
    for(const [k,sign,limit] of [[0,1,r[0]],[0,-1,-r[2]],[1,1,r[1]],[1,-1,-r[3]],[2,1,z0],[2,-1,-z1]]){
      if(limit===-Infinity)continue;
      const next=[];
      for(let i=0;i<list.length;i++){
        const p=list[i],q=list[(i+1)%list.length],a=sign*p[k]-limit,b=sign*q[k]-limit;
        if(a>=0)next.push(p);
        if(a>=0!==b>=0)next.push(p.map((n,m)=>n+(q[m]-n)*a/(a-b)));
      }
      if(!(list=next).length)return null;
    }
    const u=list.map(p=>p[3]),v=list.map(p=>p[4]);return [Math.min(...u),Math.min(...v),Math.max(...u),Math.max(...v)];
  };
  const beyond=(x,y)=>x<=hull[0]||y<=hull[1]||x>=hull[2]||y>=hull[3];
  return {cells,gaps,storeys,hull,
    // The cell a point is in, or -1 in something solid. near: how far from there, both ways along each axis, nothing solid may be;
    // that close, the camera cuts it open.
    at(x,y,z,near){
      const out=beyond(x,y);
      for(const [index,s] of storeys.entries()){
        if(z>=s.low&&z<s.base)return !near&&out?0:!near&&floorOpen(index,x,y)&&(!index||ceilingOpen(index-1,x,y))?s.band:near&&out&&this.at(x+near[3],y,z)+this.at(x+near[0],y,z)+this.at(x,y+near[4],z)+this.at(x,y+near[1],z)===0?0:-1;
        if(z<s.base||z>s.top)continue;
        const r=near||[0,0,0,0,0,0],z0=z+r[2],z1=z+r[5];let found=out?0:-1,clear=true;
        each(s,[x+r[0]-1e-6,y+r[1]-1e-6,x+r[3]+1e-6,y+r[4]+1e-6],id=>{if(!free(s,id,z0,z1))clear=false;});
        if(near&&!clear)return -1;
        if(!out)each(s,[x-1e-6,y-1e-6,x+1e-6,y+1e-6],id=>{found=Math.max(found,id);});
        if(near&&found>0&&(z0<s.base&&!floorOpen(index,x,y,-1)||z1>Math.min(s.top,slabs?slabs.ceilings[index][spot(x,y)]:Infinity)&&!ceilingOpen(index,x,y,cells[found],1)))return -1;
        return found;
      }
      return near&&!out&&z>storeys[0].base&&z+near[2]<storeys.at(-1).top+ROOF?-1:0;
    },
    // Where sight begins when something solid is so close that the camera's near plane may cut it open. corners: the near plane's four, as
    // [x,y,z, screen x,screen y]. depthOf(axis,at,way,from,to,z0,z1): how far behind the plan's face of a wall its real one lies at least.
    // Returns the cells with the part of the screen that begins in each, and in open the parts that begin inside something solid: there
    // anything may be seen. Null at a floor or ceiling.
    begins(x,y,z,corners,depthOf){
      const index=storeys.findIndex(s=>z>=s.base&&z<=s.top),s=storeys[index],range=k=>[Math.min(...corners.map(p=>p[k])),Math.max(...corners.map(p=>p[k]))];
      const [x0,x1]=range(0),[y0,y1]=range(1),[z0,z1]=range(2);
      if(!s||z0<s.base+HAIR||z1>s.top-HAIR)return null;
      for(const px of [x,x0,x1])for(const py of [y,y0,y1])if(!beyond(px,py)&&slabs&&z1>slabs.ceilings[index][spot(px,py)]-HAIR&&!ceilingOpen(index,px,py,null,1))return null;
      const starts=[],open=[],columns=s.xs.length-1,rows=s.ys.length-1,cellAt=(i,j)=>i<0||j<0||i>=columns||j>=rows?0:s.grid[i*rows+j];
      const add=(id,window)=>{if(window)id<0?open.push(window):starts.push([id,window]);};
      each(s,[x0-.07,y0-.07,x1+.07,y1+.07],(id,i,j)=>{
        const r=[s.xs[i],s.ys[j],s.xs[i+1],s.ys[j+1]],cell=cells[id],o=cell?.opening;
        if(id<0){
          // Only what lies behind the real faces.
          const lines=[i,j,i+1,j+1].map((n,k)=>k%2?s.ys[n]:s.xs[n]),beside=[[i-1,j],[i,j-1],[i+1,j],[i,j+1]];
          for(let k=0;k<4;k++){
            const axis=k%2,way=k<2?1:-1,a=axis?[Math.max(x0,r[0]),Math.min(x1,r[2])]:[Math.max(y0,r[1]),Math.min(y1,r[3])];
            r[k]+=way*(cellAt(...beside[k])<0?-HAIR:(a[0]<=a[1]&&depthOf?depthOf(axis,lines[k],way,a[0],a[1],z0,z1):-.06)-HAIR);
          }
          add(-1,part(corners,r));return;
        }
        if(!o){add(id,part(corners,[r[0]-RECESS,r[1]-RECESS,r[2]+RECESS,r[3]+RECESS]));return;}
        // A shut leaf may stand out of its doorway a little.
        const slab=cell.shut?.flatMap(q=>q.map(g=>[g.axis,g.at]))||[],low=s.base+(o.sill??-1),high=s.base+(o.head??cell.head??LOWEST_HEAD);
        for(const [axis,at] of slab){r[axis]=Math.min(r[axis],at-CLEAR);r[axis+2]=Math.max(r[axis+2],at+CLEAR);}
        const wide=[r[0]-HAIR,r[1]-HAIR,r[2]+HAIR,r[3]+HAIR];
        add(id,part(corners,wide,low-HAIR,high+HAIR));
        if(o.sill!==undefined)add(-1,part(corners,wide,-Infinity,low+.05));
        add(-1,part(corners,wide,high-(o.head===undefined?.01:.05),Infinity));
      });
      if(beyond(x0,y0)||beyond(x1,y1))starts.push([0,[-1,-1,1,1]]);
      const own=this.at(x,y,z);
      starts.sort((a,b)=>(b[0]===own)-(a[0]===own)||(cells[b[0]].kind==="room")-(cells[a[0]].kind==="room"));
      return starts.length?{starts,open}:null;
    },
    // Every cell a box reaches into, with some margin.
    reached(min,max,margin,found){
      const extra=margin-TOUCH,z0=min[2]-extra,z1=max[2]+extra,wide=extra+RECESS,rect=[min[0]-margin,min[1]-margin,max[0]+margin,max[1]+margin],
        round=[min[0]-wide,min[1]-wide,max[0]+wide,max[1]+wide];
      if(rect[0]<hull[0]||rect[1]<hull[1]||rect[2]>hull[2]||rect[3]>hull[3]||z1+TOUCH>storeys.at(-1).top||z0-TOUCH<storeys[0].low)found.add(0);
      for(const s of storeys){
        if(z1+TOUCH>s.base&&z0-TOUCH<s.top)each(s,round,id=>{if(id>0)found.add(id);});
        if(z0<s.base-HAIR&&z1>s.low-HAIR)found.add(s.band);
        if(s.slit>=0&&z1>s.base-HAIR&&z0<s.base+s.foot+HAIR)each(s,[min[0]+.005-extra,min[1]+.005-extra,max[0]-.005+extra,max[1]-.005+extra],id=>{if(s.raised(id))found.add(s.slit);});
      }
      return found;
    }};
}

// Returns null, and everything is drawn as before, if the plan can't be worked out.
export function createRoomCulling(options){
  let current=null,enabled=true,closed=false;
  function refresh(){
    if(closed)throw Error("Room culling is disposed");
    current?.dispose();current=null;
    try{current=cullRooms(options);current.enabled=enabled;return true;}
    catch(error){console.warn("Hidden rooms are drawn too:",error);return false;}
  }
  if(!refresh())return null;
  const {scene}=options,before=scene.onBeforeRender,after=scene.onAfterRender;
  const onBefore=scene.onBeforeRender=function(gl,world,view,...rest){
    before.call(this,gl,world,view,...rest);current?.beforeRender(view);
  };
  const onAfter=scene.onAfterRender=function(gl,world,view,...rest){
    current?.afterRender(view);after.call(this,gl,world,view,...rest);
  };
  return {
    refresh,
    // For what is about to arrive; see measureAhead. home: its storey and walls, which the plan does not have yet.
    async prepare({parts,leaves,at,stopped=()=>false},home,settings){
      const metadata={layout:{...options.metadata.layout,levels:[...options.metadata.layout.levels,home.level]},colliders:[...options.metadata.colliders,...home.colliders]},own={stopped:()=>closed||stopped(),...settings};
      const here=[];options.scene.traverseVisible(o=>{if(o.isMesh)here.push([o,o.matrixWorld]);});
      return await measureAhead(metadata,{parts,leaves,at},own)&&measureAhead(metadata,{parts:here},own);
    },
    get stats(){return current?.stats??null;},
    get plan(){return current?.plan??null;},
    get enabled(){return Boolean(current?.enabled);},
    set enabled(on){enabled=Boolean(on);if(current)current.enabled=enabled;},
    skipped(view){return current?.skipped(view)??[];},
    dispose(){
      if(closed)return;closed=true;current?.dispose();current=null;
      if(scene.onBeforeRender===onBefore)scene.onBeforeRender=before;
      if(scene.onAfterRender===onAfter)scene.onAfterRender=after;
    },
  };
}
function cullRooms({scene,camera,metadata,doors}){
  const solid=object=>{let ok=true;object.traverse(o=>{for(const m of o.isMesh?[].concat(o.material):[])if(m.transparent||m.transmission>0||m.alphaTest>0||!m.depthWrite)ok=false;});return ok;};
  const plan=planCells(metadata,measureSlabs(scene,metadata,solid)),{cells}=plan,pieces=new WeakMap(),hidden=[],mirrors=new Set(),stats={cell:"",seen:[],pieces:0,hidden:0,ms:0};
  let enabled=true,frame=0,budget=0,main=false;

  // A doorway is shut only by a solid hinged leaf that fills it and has come fully to rest, under a solid wall.
  // What little can still be seen past it goes through the slits around the leaf.
  for(const cell of cells)if(cell.kind==="door"){
    const r=cell.opening.at,along=r[2]-r[0]>r[3]-r[1]?0:1;
    cell.height=plan.storeys.find(s=>s.level.id===cell.level).base+1.5;
    cell.leaves=doors.filter(d=>d.kind==="door"&&!d.subtype&&d.floor===cell.level&&!d.glazed&&
      d.rect[0]>r[0]-.06&&d.rect[1]>r[1]-.06&&d.rect[2]<r[2]+.06&&d.rect[3]<r[3]+.06&&
      d.rect[along]-r[along]<.05&&r[along+2]-d.rect[along+2]<.05);
  }
  const OVER=.05,SLACK=.003,ray=new THREE.Raycaster();
  // Every solid mesh with its size and bounds. While all doors are looked at one after the other, the same list serves them all.
  let standing=null;
  function solids(){
    if(standing)return standing;
    const list=[];
    scene.traverse(o=>{if(o.isMesh&&!o.isSkinnedMesh&&!o.isInstancedMesh&&solid(o))list.push([(o.geometry.index||o.geometry.attributes.position).count,o,new THREE.Box3().setFromObject(o)]);});
    return list;
  }
  function slitsAround(cell,leaf){
    const r=cell.opening.at,axis=r[2]-r[0]>r[3]-r[1]?1:0,along=1-axis,storey=plan.storeys.find(s=>s.level.id===cell.level),closed=measureLeaf(leaf.object,axis);
    if(!closed)return null;
    const top=closed.up[1]+OVER;
    const walls=[];
    for(const [size,o,w] of solids())if(o!==leaf.object&&w.max.y>=top&&w.min.y<=storey.top&&w.max.x>=r[0]-.05&&w.min.x<=r[2]+.05&&-w.min.z>=r[1]-.05&&-w.max.z<=r[3]+.05)walls.push([size,o]);
    walls.sort((a,b)=>a[0]-b[0]);
    const covered=(share,z,way)=>{
      const p=[0,0];p[along]=r[along]+share*(r[along+2]-r[along]);p[axis]=way>0?r[axis]-.05:r[axis+2]+.05;
      ray.ray.origin.set(p[0],z,-p[1]);ray.ray.direction.set(axis?0:way,0,axis?-way:0);ray.near=0;ray.far=r[axis+2]-r[axis]+.05;
      return walls.some(([,o])=>ray.intersectObject(o,false).length);
    };
    for(const way of [1,-1])for(const share of [.03,.5,.97])for(const z of [top,(top+storey.top)/2])if(!covered(share,z,way))return null;
    // Sight has to clear the edge of the leaf at both of its faces.
    const from=r[along]-SLACK,to=r[along+2]+SLACK,low=storey.base-SLACK;
    return closed.faces.map(at=>[[from,closed.along[0]+SLACK,low,top],[closed.along[1]-SLACK,to,low,top],[from,to,low,closed.up[0]+SLACK],[from,to,closed.up[1]-SLACK,top]]
      .map(([a0,a1,z0,z1])=>{const min=[0,0,z0],max=[0,0,z1];min[axis]=max[axis]=at;min[along]=a0;max[along]=a1;return {axis,at,min,max,leaf:true};}));
  }
  // The slits of a shut doorway, or nothing if it lets sight through.
  function slitsNow(cell){
    const leaf=cell.leaves.find(d=>d.target===0&&d.progress<1e-4&&d.object.visible&&solid(d.object));
    if(!leaf)return null;
    let shape=leaf.object.id;leaf.object.traverse(o=>{if(o.isMesh)shape=(shape*31+o.geometry.id*2+(o.visible?1:0))%1e9;});
    if(cell.measured!==shape){cell.measured=shape;cell.slits=slitsAround(cell,leaf);}
    return cell.slits;
  }
  const doorways=cells.filter(c=>c.leaves?.length),lookAtDoors=()=>{for(const cell of doorways)cell.shut=slitsNow(cell);};
  // Measured now, so that nothing has to wait for it later.
  standing=solids();lookAtDoors();standing=null;

  // Where the real faces of the walls lie: everything solid, fixed, parallel and close to a line of the plan. Small triangles are left out, and
  // that is on the safe side: where no face is found, the wall counts as open to a camera that touches it.
  const faces=measureFaces();
  function measureFaces(){
    const lines=[0,1].map(axis=>[...new Set(plan.storeys.flatMap(s=>axis?s.ys:s.xs))]),found=new Map(),moving=new Set(),box=new THREE.Box3();
    for(const d of doors)d.object?.traverse(o=>moving.add(o));
    scene.traverseVisible(o=>{
      if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||moving.has(o)||!solid(o))return;
      if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
      box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
      const here=[lines[0].filter(at=>box.max.x>at-REACH&&box.min.x<at+REACH),lines[1].filter(at=>-box.min.z>at-REACH&&-box.max.z<at+REACH)];
      if(!here[0].length&&!here[1].length)return;
      const walls=wallsOf(recordOf(o));
      for(let axis=0;axis<2;axis++)for(const at of here[axis])for(const [i,part] of walls.near(axis,at).entries())if(part){
        const key=axis+" "+at+" "+(i?-1:1);if(!found.has(key))found.set(key,[]);
        found.get(key).push(part);
      }
    });
    return found;
  }
  // The least depth of the real face behind the plan's in a rectangle of it, on a 2 cm grid; negative if it stands in front.
  function depthOf(axis,at,way,a0,a1,z0,z1){
    const STEP=.02,list=[];
    for(const {rows,box:b,at:P,turn,depth} of faces.get(axis+" "+at+" "+way)||[])if(b[2]>=a0&&b[0]<=a1&&b[3]>=z0&&b[1]<=z1)for(const i of rows){
      const t=P.subarray(i*6,i*6+6);
      if(Math.max(t[0],t[2],t[4])>=a0&&Math.min(t[0],t[2],t[4])<=a1&&Math.max(t[1],t[3],t[5])>=z0&&Math.min(t[1],t[3],t[5])<=z1)list.push([...t,turn[i],way>0?depth[i*2]-at:at-depth[i*2+1]]);
    }
    const steps=(from,to)=>{const n=Math.max(1,Math.ceil((to-from)/STEP));return Array.from({length:n+1},(_,i)=>from+(to-from)*i/n);},heights=steps(z0,z1);let least=REACH;
    for(const a of steps(a0+.0005,Math.max(a0+.0005,a1-.0005)))for(const z of heights){
      let deep=-REACH;
      for(const t of list)if(t[7]>deep){
        let within=true;
        for(let k=0;k<3&&within;k++){
          const q=(k+1)%3,u=t[q*2]-t[k*2],v=t[q*2+1]-t[k*2+1];within=(u*(z-t[k*2+1])-(a-t[k*2])*v)*t[6]>=-1e-5*(Math.abs(u)+Math.abs(v));
        }
        if(within)deep=t[7];
      }
      least=Math.min(least,deep);
    }
    return least;
  }

  const world=new Float64Array(16),polygon=new Float64Array(24),FULL=[-1,-1,1,1],size=new Float64Array(5);
  // Bounds on the screen of four corners, cut off behind the eye. False if all of it is behind.
  function screenBounds(corners){
    let count=0;
    for(let i=0;i<4;i++){
      const p=corners[i],q=corners[(i+1)&3];
      if(p[2]>=NEAREST){polygon[count++]=p[0]/p[2];polygon[count++]=p[1]/p[2];}
      if(p[2]>=NEAREST!==q[2]>=NEAREST){
        const t=(NEAREST-p[2])/(q[2]-p[2]);
        polygon[count++]=(p[0]+(q[0]-p[0])*t)/NEAREST;polygon[count++]=(p[1]+(q[1]-p[1])*t)/NEAREST;
      }
    }
    if(!count)return false;
    size[0]=size[1]=Infinity;size[2]=size[3]=-Infinity;
    for(let i=0;i<count;i+=2){size[0]=Math.min(size[0],polygon[i]);size[1]=Math.min(size[1],polygon[i+1]);size[2]=Math.max(size[2],polygon[i]);size[3]=Math.max(size[3],polygon[i+1]);}
    return true;
  }
  const corner=[[0,0,0],[0,0,0],[0,0,0],[0,0,0]];
  // Plan x,y,z to clip space; three.js has x, z, -y.
  function project(out,x,y,z){
    const e=world;out[0]=e[0]*x+e[4]*z-e[8]*y+e[12];out[1]=e[1]*x+e[5]*z-e[9]*y+e[13];out[2]=e[3]*x+e[7]*z-e[11]*y+e[15];
  }
  function gapBounds({axis,min,max}){
    if(axis===2){project(corner[0],min[0],min[1],min[2]);project(corner[1],max[0],min[1],min[2]);project(corner[2],max[0],max[1],min[2]);project(corner[3],min[0],max[1],min[2]);}
    else{project(corner[0],min[0],min[1],min[2]);project(corner[1],max[0],max[1],min[2]);project(corner[2],max[0],max[1],max[2]);project(corner[3],min[0],min[1],max[2]);}
    return screenBounds(corner);
  }
  // The same for a gap in line with the eye: as thick as the real wall can differ from the plan.
  function thickBounds({axis,at,min,max}){
    const total=[Infinity,Infinity,-Infinity,-Infinity];let any=false;
    const lo=min.slice(),hi=max.slice();lo[axis]=at-RECESS;hi[axis]=at+RECESS;
    for(let k=0;k<3;k++)for(const flat of [lo[k],hi[k]]){
      const [u,v]=OTHERS[k];
      [[lo[u],lo[v]],[hi[u],lo[v]],[hi[u],hi[v]],[lo[u],hi[v]]].forEach(([a,b],i)=>{const p=[0,0,0];p[k]=flat;p[u]=a;p[v]=b;project(corner[i],...p);});
      if(!screenBounds(corner))continue;
      any=true;for(let i=0;i<2;i++){total[i]=Math.min(total[i],size[i]);total[i+2]=Math.max(total[i+2],size[i+2]);}
    }
    for(let i=0;i<4;i++)size[i]=total[i];
    return any;
  }
  // The part of a screen window that a gap leaves, or null. A gap right at the eye leaves all of it.
  function narrow(window,gap,eye){
    if(Math.abs(gap.at-eye[gap.axis])<.03&&[0,1,2].every(k=>k===gap.axis||eye[k]>gap.min[k]-.03&&eye[k]<gap.max[k]+.03))return window;
    if(Math.abs(gap.at-eye[gap.axis])<RECESS){if(!thickBounds(gap,eye))return null;}
    else if(!gapBounds(gap))return null;
    const next=[Math.max(window[0],size[0]),Math.max(window[1],size[1]),Math.min(window[2],size[2]),Math.min(window[3],size[3])];
    return next[0]<next[2]&&next[1]<next[3]?next:null;
  }
  // A line of sight so far: the part of the screen it can be in, how far it has come along each axis and which way it goes,
  // and for each axis how steeply it can run along the other two. It can't turn round, and it stays that steep.
  const OTHERS=[[1,2],[0,2],[0,1]],ANYWHERE=[-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity];
  function pass(sight,gap,forward,eye){
    const {axis,at}=gap,{reach,way}=sight;
    // The eye itself can be a little behind the plan's face of a wall, where the real one lies deeper.
    if(way[axis]===-forward||!gap.leaf&&forward*(at-reach[axis])<(reach[axis]===eye[axis]?-RECESS:-1e-6))return null;
    for(let k=0;k<3;k++)if(k!==axis&&(way[k]>0&&gap.max[k]<reach[k]||way[k]<0&&gap.min[k]>reach[k]))return null;
    let {slopes}=sight;const away=Math.abs(at-eye[axis]);
    if(away>RECESS){
      const four=[0,0,0,0];
      for(let n=0;n<2;n++){
        const k=OTHERS[axis][n],i=axis*4+n*2;
        four[n*2]=Math.max(slopes[i],(gap.min[k]-eye[k])/away);four[n*2+1]=Math.min(slopes[i+1],(gap.max[k]-eye[k])/away);
        if(four[n*2]>four[n*2+1])return null;
      }
      slopes=slopes.slice();for(let n=0;n<4;n++)slopes[axis*4+n]=four[n];
    }
    const window=narrow(sight.window,gap,eye);if(!window)return null;
    const far=reach.slice(),turn=way.slice();turn[axis]=forward;if(!gap.leaf)far[axis]=at;
    return {window,reach:far,way:turn,slopes,through:-1};
  }
  const covers=(v,s)=>{
    if(v.through!==s.through)return false;
    for(let k=0;k<2;k++)if(v.window[k]>s.window[k]||v.window[k+2]<s.window[k+2])return false;
    for(let k=0;k<3;k++)if(v.way[k]&&(v.way[k]!==s.way[k]||v.way[k]*(s.reach[k]-v.reach[k])<-1e-6))return false;
    for(let i=0;i<12;i+=2)if(v.slopes[i]>s.slopes[i]||v.slopes[i+1]<s.slopes[i+1])return false;
    return true;
  };
  // Follows every straight line of sight through the gaps, with the part of the screen each gap leaves.
  function look(starts,eye){
    for(const cell of cells){cell.windows=null;cell.visits=null;}
    let steps=0,ok=true;
    const enter=(id,sight)=>{
      if(!ok||++steps>MAX_STEPS){ok=false;return;}
      const cell=cells[id];
      for(const v of cell.visits||=[])if(covers(v,sight))return;
      cell.visits.push(sight);(cell.windows||=[]).push(sight.window);
      for(const [gap,to,forward] of cell.gaps){
        const next=pass(sight,gap,forward,eye);if(!next)continue;
        const into=cells[to].shut?gap.axis:-1;
        if(sight.through!==gap.axis){next.through=into;enter(to,next);}
        else for(const first of cell.shut[0]){
          const part=pass(next,first,forward,eye);if(!part)continue;
          for(const second of cell.shut[1]){const rest=pass(part,second,forward,eye);if(rest){rest.through=into;enter(to,rest);}}
        }
      }
    };
    for(const [id,window] of starts)enter(id,{window,reach:eye,way:[0,0,0],slopes:ANYWHERE,through:-1});
    stats.steps=steps;
    return ok;
  }

  const box=new THREE.Box3(),point=new THREE.Vector3(),copy=new THREE.Matrix4(),min=[0,0,0],max=[0,0,0];
  const reachOf=(found,b,margin)=>{
    min[0]=b.min.x;min[1]=-b.max.z;min[2]=b.min.y;max[0]=b.max.x;max[1]=-b.min.z;max[2]=b.max.y;
    return plan.reached(min,max,margin,found);
  };
  function makePiece(object){
    const piece={parts:[],box:new THREE.Box3(),cells:null,never:false,look:-1,fresh:false,still:0,todo:null,blocks:null,last:0};
    object.traverse(o=>{
      if(o.isMesh||o.isLine||o.isPoints)piece.parts.push({object:o,geometry:null,matrix:new Float64Array(16).fill(NaN),instances:-1,vertices:-1,box:new THREE.Box3()});
      if(o.isSkinnedMesh||o.isBatchedMesh||o.isSprite||o.isLight||o.isReflector||o.userData.alwaysDraw||!o.frustumCulled||o.morphTargetInfluences?.length)piece.never=true;
      if(o.isReflector)mirrors.add(o);
    });
    piece.grow=piece.parts.some(p=>[].concat(p.object.material).some(m=>m.isShaderMaterial))?SHADER_REACH:TOUCH;
    return piece;
  }
  // A number for everything about a material that can call for another shader. Its version alone says too little: three.js raises it whenever
  // it draws glass in two passes, and doors of two rooms with one material change their reflections back and forth in every picture.
  const looks=new WeakMap(),PICTURES=["map","normalMap","roughnessMap","metalnessMap","aoMap","emissiveMap","alphaMap","bumpMap","displacementMap","lightMap","transmissionMap","thicknessMap","clearcoatNormalMap","gradientMap","matcap"];
  let lookCount=0;
  function lookOf(m){
    let own=looks.get(m);
    if(own?.version===m.version)return own.number;
    const {envMap}=m,shader=[m.customProgramCacheKey(),envMap?envMap.mapping+" "+envMap.image?.height:"",m.transparent,m.side,m.alphaTest>0,m.transmission>0,m.vertexColors,...PICTURES.map(name=>m[name]?m[name].channel+1:0)].join("|");
    if(!own)looks.set(m,own={});
    own.version=m.version;if(own.shader!==shader){own.shader=shader;own.number=++lookCount;}
    return own.number;
  }
  // Keeps the bounds true for anything that moves; false if three.js itself never culls it.
  function follow(piece){
    let moved=false,look=0;
    for(const p of piece.parts){
      const {object}=p,{geometry}=object,e=object.matrixWorld.elements,position=geometry.attributes.position;
      if(!object.frustumCulled||!position)return false;
      for(const m of Array.isArray(object.material)?object.material:[object.material])look=(look*31+lookOf(m))%1e12;
      let same=p.geometry===geometry&&(!object.isInstancedMesh||p.instances===object.instanceMatrix.version+object.count);
      for(let i=0;same&&i<16;i++)same=e[i]===p.matrix[i];
      const vertices=position.version??position.data.version;
      if(p.geometry===geometry&&p.vertices!==vertices){p.vertices=vertices;geometry.computeBoundingBox();same=false;}
      if(same)continue;
      moved=true;p.geometry=geometry;p.vertices=vertices;p.matrix.set(e);
      if(object.isInstancedMesh){p.instances=object.instanceMatrix.version+object.count;object.computeBoundingBox();p.box.copy(object.boundingBox);}
      else{if(!geometry.boundingBox)geometry.computeBoundingBox();p.box.copy(geometry.boundingBox);}
      p.box.applyMatrix4(object.matrixWorld);
    }
    if(look!==piece.look){piece.look=look;piece.fresh=true;}
    if(moved){
      piece.box.makeEmpty();for(const p of piece.parts)piece.box.union(p.box);
      piece.cells=piece.box.isEmpty()?new Set():reachOf(new Set(),piece.box,piece.grow);piece.still=0;piece.todo=piece.blocks=null;
    }else if(piece.still<30&&++piece.still===30&&!piece.box.isEmpty()){
      const {x,y,z}=piece.box.getSize(point);let step=BLOCK;
      while(Math.ceil(x/step)*Math.ceil(y/step)*Math.ceil(z/step)>MOST_BLOCKS)step*=1.2;
      if(piece.cells.size>2||Math.max(x,y,z)>BLOCK)piece.todo={part:0,at:0,blocks:new Map(),step,fine:piece.cells.size>2};
    }
    return true;
  }
  // One box says too little about a large mesh, like the shell, copies of one chair or everything of one colour in a room. So it is looked at in
  // blocks: each has the box round its own triangles or copies, and the cells these reach into. Done once, a few thousand triangles a picture.
  function sift(piece){
    const {todo}=piece,{blocks,step,fine}=todo,cost=fine?1:.25,[ox,oy,oz]=piece.box.min.toArray(shift);
    const add=b=>{
      const long=b.max.x-b.min.x>2*step||b.max.y-b.min.y>2*step||b.max.z-b.min.z>2*step?1:0;
      const key=((Math.floor(((b.min.x+b.max.x)/2-ox)/step)*128+Math.floor(((b.min.y+b.max.y)/2-oy)/step))*128+Math.floor(((b.min.z+b.max.z)/2-oz)/step))*2+long;
      let block=blocks.get(key);if(!block)blocks.set(key,block={box:new THREE.Box3(),cells:new Set()});
      block.box.union(b);if(fine)reachOf(block.cells,b,piece.grow);
    };
    for(;todo.part<piece.parts.length;todo.part++,todo.at=0){
      const {object,box:whole}=piece.parts[todo.part],{geometry}=object;
      if(!object.isMesh){add(whole);continue;}
      if(object.isInstancedMesh){
        for(;todo.at<object.count&&budget>0;todo.at++,budget--){object.getMatrixAt(todo.at,copy);add(box.copy(geometry.boundingBox).applyMatrix4(copy.premultiply(object.matrixWorld)));}
        if(todo.at<object.count)return;
        continue;
      }
      const {index,attributes:{position}}=geometry,count=(index||position).count;
      for(;todo.at<count&&budget>0;todo.at+=3,budget-=cost){
        box.makeEmpty();
        for(let k=0;k<3&&todo.at+k<count;k++){const n=todo.at+k;box.expandByPoint(point.fromBufferAttribute(position,index?index.getX(n):n).applyMatrix4(object.matrixWorld));}
        add(box);
      }
      if(todo.at<count)return;
    }
    piece.todo=null;
    const found=new Set();
    for(const block of blocks.values()){
      if(!fine)reachOf(block.cells,block.box,piece.grow);
      for(const id of block.cells)found.add(id);
      block.cells=[...block.cells];if(piece.grow>TOUCH)block.box.expandByScalar(piece.grow);
    }
    if(found.size)piece.cells=found;
    piece.blocks=[...blocks.values()];piece.last=0;
  }
  const flatBox=new Float64Array(4),eight=new Float64Array(3),shift=[0,0,0],ends=new Float64Array(24);
  let ahead=0;
  // Where the box lies on the screen. False if all of it is behind the eye.
  function boxBounds(b){
    flatBox[0]=flatBox[1]=Infinity;flatBox[2]=flatBox[3]=-Infinity;ahead=0;
    for(let i=0;i<8;i++){
      project(eight,i&1?b.max.x:b.min.x,i&2?-b.min.z:-b.max.z,i&4?b.max.y:b.min.y);
      ends[i*3]=eight[0];ends[i*3+1]=eight[1];ends[i*3+2]=eight[2];
      if(eight[2]<NEAREST)continue;
      ahead++;const x=eight[0]/eight[2],y=eight[1]/eight[2];
      flatBox[0]=Math.min(flatBox[0],x);flatBox[1]=Math.min(flatBox[1],y);flatBox[2]=Math.max(flatBox[2],x);flatBox[3]=Math.max(flatBox[3],y);
    }
    return ahead>0;
  }
  // Does it reach into a part of the screen? A box that comes behind the eye has no bounds there; it is outside if it lies wholly beyond one side of the window.
  function over(w,edge){
    if(ahead===8)return flatBox[0]<=w[2]+edge&&flatBox[2]>=w[0]-edge&&flatBox[1]<=w[3]+edge&&flatBox[3]>=w[1]-edge;
    for(let side=0;side<4;side++){
      const k=side&1,sign=side<2?1:-1,at=w[side]-sign*edge;let any=false;
      for(let i=0;i<24&&!any;i+=3)any=sign*(ends[i+k]-at*ends[i+2])>=0;
      if(!any)return false;
    }
    return true;
  }
  const looksInto=ids=>{for(const id of ids)if(cells[id].windows)return true;return false;};
  function shows(ids,edge){
    for(const w of openTo)if(over(w,edge))return true;
    for(const id of ids){const {windows}=cells[id];if(windows)for(const w of windows)if(over(w,edge))return true;}
    return false;
  }
  function showsBlock(piece,edge){
    const {blocks}=piece;
    for(let i=0;i<blocks.length;i++){
      const n=(piece.last+i)%blocks.length,block=blocks[n];
      if((openTo.length||looksInto(block.cells))&&boxBounds(block.box)&&shows(block.cells,edge)){piece.last=n;return true;}
    }
    return false;
  }
  function canSee(piece){
    if(!follow(piece)||!piece.cells.size)return true;
    if(!piece.fresh&&!openTo.length&&!looksInto(piece.cells))return false;
    if(!boxBounds(piece.box))return true;
    const edge=.004+piece.grow*.02,fresh=piece.fresh&&over(FULL,0);
    let seen=shows(piece.cells,edge);
    if(seen&&piece.todo&&budget>0)sift(piece);
    if(seen&&piece.blocks)seen=showsBlock(piece,edge);
    if(seen){if(fresh)piece.fresh=false;return true;}
    // New materials are drawn once when they are in front of the camera, a few in each picture, so opening a door never waits for them.
    if(fresh&&early>0){early--;piece.fresh=false;return true;}
    return false;
  }
  // Parts of the screen that begin inside a wall the near plane cuts open: there everything is drawn.
  let openTo=[];
  let count=0,early=0,home=false;
  function visit(object){
    if(!object.visible||object.userData.alwaysDraw&&!(home&&object.name==="Shared core"))return;
    if(object.isMesh||object.isLine||object.isPoints){
      let piece=pieces.get(object);
      if(!piece||piece.children!==object.children.length){piece=makePiece(object);piece.children=object.children.length;pieces.set(object,piece);}
      count++;
      if(!piece.never&&!canSee(piece)){object.visible=false;hidden.push(object);}
      return;
    }
    for(const child of object.children)visit(child);
  }

  const eye=[0,0,0],matrix=new THREE.Matrix4(),middle=new THREE.Vector3(),normal=new THREE.Vector3(),from=new THREE.Vector3();
  // A mirror's own camera stands behind the glass, so its view starts in the room in front, through the frame.
  function mirrorStarts(view){
    const starts=[];
    for(const mirror of mirrors){
      mirror.geometry.computeBoundingBox();const {min:a,max:b}=mirror.geometry.boundingBox;
      normal.set(0,0,1).transformDirection(mirror.matrixWorld);middle.setFromMatrixPosition(mirror.matrixWorld);
      from.setFromMatrixPosition(camera.matrixWorld);from.addScaledVector(normal,-2*from.clone().sub(middle).dot(normal));
      // The bathrooms of all floors have their mirrors in one plane, so all of these match: three.js hides the one it is drawing.
      if(mirror.visible||from.distanceTo(point.setFromMatrixPosition(view.matrixWorld))>.002)continue;
      const corners=[[a.x,a.y],[b.x,a.y],[b.x,b.y],[a.x,b.y]].map(([x,y])=>new THREE.Vector3(x,y,0).applyMatrix4(mirror.matrixWorld));
      corners.forEach((p,i)=>project(corner[i],p.x,-p.z,p.y));
      if(!screenBounds(corner))return null;
      const window=[Math.max(-1,size[0]-.01),Math.max(-1,size[1]-.01),Math.min(1,size[2]+.01),Math.min(1,size[3]+.01)];
      for(const p of [middle,...corners]){
        // A corner can stand right behind something solid.
        const q=p.clone().lerp(middle,.05).addScaledVector(normal,.08),own=plan.at(q.x,-q.z,q.y);
        for(const id of own<0?plan.reached([q.x,-q.z,q.y],[q.x,-q.z,q.y],.08,new Set()):[own])if(!starts.some(s=>s[0]===id))starts.push([id,window]);
      }
    }
    return starts.length?starts:null;
  }
  // How far around the eye the near plane still cuts things open, along plan x, y and z, both ways.
  const near=[0,0,0,0,0,0],corners=[[0,0,0,-1,-1],[0,0,0,1,-1],[0,0,0,1,1],[0,0,0,-1,1]];
  function cutsOpen(view){
    const e=view.projectionMatrix.elements,m=view.matrixWorld.elements,d=view.near,x=d/e[0],y=d/e[5];
    near.fill(0);
    for(const q of corners){
      const i=x*q[3],j=y*q[4],p=[m[0]*i+m[4]*j-m[8]*d,-(m[2]*i+m[6]*j-m[10]*d),m[1]*i+m[5]*j-m[9]*d];
      for(let k=0;k<3;k++){near[k]=Math.min(near[k],p[k]);near[k+3]=Math.max(near[k+3],p[k]);q[k]=eye[k]+p[k];}
    }
    for(let k=0;k<3;k++){near[k]-=CLEAR;near[k+3]+=CLEAR;}
    return near;
  }
  const inShutDoor=()=>doorways.some(c=>{
    const a=c.opening.at;
    return c.shut&&Math.abs(eye[2]-c.height)<2&&eye[0]+near[3]>a[0]&&eye[0]+near[0]<a[2]&&eye[1]+near[4]>a[1]&&eye[1]+near[1]<a[3];
  });
  // Inside a home, but not where the building's core begins.
  function atHome([first,...others]){
    const rooms=(cells[first].kind==="room"?[first]:/^(door|opening)$/.test(cells[first].kind)?[first,...others].flatMap(id=>[id,...cells[id].gaps.map(([,to])=>to)]):[]).filter(id=>cells[id].kind==="room");
    return rooms.length>0&&!rooms.some(id=>/ (Core lobby|Lift|Building stair)$/.test(cells[id].name));
  }
  function hide(view){
    if(!view.isPerspectiveCamera||view!==camera&&!main)return;
    const began=performance.now();
    world.set(matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse).elements);
    const p=view.matrixWorld.elements;eye[0]=p[12];eye[1]=-p[14];eye[2]=p[13];
    lookAtDoors();openTo=[];let starts;
    if(view===camera){
      cutsOpen(view);const own=inShutDoor()?-1:plan.at(...eye,near);
      if(own>=0)starts=[[own,FULL]];
      else{const found=plan.begins(...eye,corners,depthOf);if(found)({starts,open:openTo}=found);}
    }else starts=mirrorStarts(view);
    if(!starts||!look(starts,eye.slice())){if(view===camera){stats.cell="unknown";stats.seen=[];stats.hidden=0;}return;}
    home=atHome(starts.map(([id])=>id));
    count=0;budget=view===camera?TRIANGLES_A_FRAME:0;early=view===camera?NEW_A_FRAME:0;
    for(const child of scene.children)visit(child);
    const result=view===camera?stats:stats.mirror={};
    result.cell=cells[starts[0][0]].name;result.seen=cells.filter(c=>c.windows).map(c=>c.name);result.pieces=count;result.hidden=hidden.length;result.ms=performance.now()-began;
  }
  const restore=()=>{for(const object of hidden)object.visible=true;hidden.length=0;};
  return {stats,plan,get enabled(){return enabled;},set enabled(on){enabled=on;},
    beforeRender(view){
      restore();if(view===camera)main=true;
      if(enabled)try{hide(view);}catch(error){enabled=false;restore();console.warn("Hidden rooms are drawn too:",error);}
    },
    afterRender(view){restore();if(view===camera)main=false;},
    dispose(){enabled=false;restore();},
    // For tests: what the last camera matrices would leave out.
    skipped(view=camera){restore();hide(view);const list=[...hidden];restore();return list;}};
}
