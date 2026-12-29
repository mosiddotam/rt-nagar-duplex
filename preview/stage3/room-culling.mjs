// Leaves out what the camera can't see: whatever is behind walls, floors and closed solid doors.
// The rooms and the gaps between them are worked out from metadata.layout and the wall colliders, so they follow the plan.
// Meshes are hidden only while three.js draws; every other part of the app still finds them visible.
// userData.alwaysDraw=true on a mesh or group keeps it out of this.
import * as THREE from "three";

const TOUCH=.02,HAIR=.001,SHADER_REACH=.3,NEAREST=.001,MAX_STEPS=4000,TRIANGLES_A_FRAME=4000,GRID=.05,ROOF=.3,LOWEST_HEAD=1.8;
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
      wells:last?[]:[index?null:layout.terrace?.required_stair_opening_m,...(level.stairs||[]).map(s=>s?.rect)].filter(Boolean).map(r=>r.map(mm))};
  });
}
const plateOf=metadata=>metadata.layout.plate.map(mm);

// Where the model really has floors and ceilings, on a 5 cm grid. The plan doesn't say which rooms go without.
function measureSlabs(scene,metadata,solid){
  const storeys=storeysOf(metadata),hull=plateOf(metadata),columns=Math.ceil((hull[2]-hull[0])/GRID),rows=Math.ceil((hull[3]-hull[1])/GRID);
  const layers=Array.from({length:storeys.length+1},()=>new Uint8Array(columns*rows)),wanted=[];
  const ceilings=storeys.map(()=>new Float32Array(columns*rows).fill(Infinity));
  for(const [i,s] of storeys.entries()){
    const next=storeys[i+1];
    wanted.push([i,FLOOR,1,s.base-.05,s.base+.02],[i,FLOOR_BELOW,-1,i?storeys[i-1].top+.01:s.base-.3,s.base+.02],
      [i+1,CEILING,-1,s.top-.5,s.top+.01],[i+1,LINTEL,-1,s.base+LOWEST_HEAD,s.top+.01],[i+1,CEILING_ABOVE,1,s.top-.5,next?next.base-.01:s.top+ROOF]);
  }
  const box=new THREE.Box3(),a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3(),normal=new THREE.Vector3(),edge=new THREE.Vector3();
  scene.updateMatrixWorld(true);
  scene.traverseVisible(o=>{
    if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||!solid(o))return;
    if(!o.geometry.boundingBox)o.geometry.computeBoundingBox();
    box.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld);
    const low=box.min.y,high=box.max.y,flat=high-low<.02;
    const here=wanted.filter(([,bit,,z0,z1])=>high>=z0&&low<=z1&&(bit===CEILING||bit===LINTEL||flat||low<z1-.021));
    if(!here.length)return;
    const {index,attributes:{position}}=o.geometry,count=(index||position).count,flip=o.matrixWorld.determinant()<0?-1:1,side=[].concat(o.material)[0].side;
    for(let n=0;n+2<count;n+=3){
      for(const [k,p] of [a,b,c].entries())p.fromBufferAttribute(position,index?index.getX(n+k):n+k).applyMatrix4(o.matrixWorld);
      const z=(a.y+b.y+c.y)/3;
      if(!here.some(w=>z>=w[3]&&z<=w[4]))continue;
      normal.subVectors(b,a).cross(edge.subVectors(c,a));const length=normal.length();
      if(Math.abs(normal.y)<.95*length||!length)continue;
      const faces=side===THREE.DoubleSide?0:Math.sign(normal.y)*flip*(side===THREE.BackSide?-1:1);
      const hits=here.filter(w=>z>=w[3]&&z<=w[4]&&(!faces||faces===w[2]));
      if(!hits.length)continue;
      const x=[a.x,b.x,c.x],y=[-a.z,-b.z,-c.z],area=(x[1]-x[0])*(y[2]-y[0])-(x[2]-x[0])*(y[1]-y[0]);
      const range=(p,h,most)=>[Math.max(0,Math.ceil((Math.min(...p)-h)/GRID-.5)),Math.min(most-1,Math.floor((Math.max(...p)-h)/GRID-.5))];
      const [i0,i1]=range(x,hull[0],columns),[j0,j1]=range(y,hull[1],rows);
      for(let i=i0;i<=i1;i++)for(let j=j0;j<=j1;j++){
        const px=hull[0]+(i+.5)*GRID,py=hull[1]+(j+.5)*GRID;let within=true;
        for(let k=0;k<3&&within;k++){const q=(k+1)%3;within=((x[q]-x[k])*(py-y[k])-(px-x[k])*(y[q]-y[k]))*area>=-1e-9;}
        if(within)for(const w of hits){
          const n=i*rows+j,layer=layers[w[0]],height=ceilings[w[0]-1];
          if(w[1]===CEILING&&(!(layer[n]&CEILING)||z>height[n]))height[n]=z;
          layer[n]|=w[1];
        }
      }
    }
  });
  return {columns,rows,layers,ceilings};
}

// The part of a door leaf that is closed right across, and the depths between which its edge is solid all the way round.
// Handles, hinges and carving stand outside that. Null if there are holes through the leaf, or it is open from one side.
function measureLeaf(object,axis){
  const along=1-axis,bounds=new THREE.Box3().setFromObject(object),STEP=.005,INSET=.0005;
  const lo=[bounds.min.x,-bounds.max.z,bounds.min.y],hi=[bounds.max.x,-bounds.min.z,bounds.max.y];
  const [u,v]=[along,2].map(k=>{const length=hi[k]-lo[k]-2*INSET,count=Math.max(2,Math.ceil(length/STEP)+1);return {k,from:lo[k]+INSET,count,step:length/(count-1)};});
  const first=new Float32Array(u.count*v.count).fill(Infinity),last=new Float32Array(u.count*v.count).fill(-Infinity);
  const p=new THREE.Vector3(),U=[0,0,0],V=[0,0,0],D=[0,0,0];
  object.traverseVisible(o=>{
    if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh)return;
    const {index,attributes:{position}}=o.geometry,count=(index||position).count,side=[].concat(o.material)[0].side;
    const flip=(axis?-1:1)*(o.matrixWorld.determinant()<0?-1:1)*(side===THREE.BackSide?-1:1);
    for(let n=0;n+2<count;n+=3){
      for(let k=0;k<3;k++){
        p.fromBufferAttribute(position,index?index.getX(n+k):n+k).applyMatrix4(o.matrixWorld);
        U[k]=((axis?p.x:-p.z)-u.from)/u.step;V[k]=(p.y-v.from)/v.step;D[k]=axis?-p.z:p.x;
      }
      const area=(U[1]-U[0])*(V[2]-V[0])-(U[2]-U[0])*(V[1]-V[0]);if(Math.abs(area)<1e-9)continue;
      const i1=Math.min(u.count-1,Math.floor(Math.max(...U))),j0=Math.max(0,Math.ceil(Math.min(...V))),j1=Math.min(v.count-1,Math.floor(Math.max(...V)));
      for(let i=Math.max(0,Math.ceil(Math.min(...U)));i<=i1;i++)for(let j=j0;j<=j1;j++){
        const b=((i-U[0])*(V[2]-V[0])-(U[2]-U[0])*(j-V[0]))/area,c=((U[1]-U[0])*(j-V[0])-(i-U[0])*(V[1]-V[0]))/area;
        if(b<-1e-9||c<-1e-9||b+c>1+1e-9)continue;
        const depth=D[0]+b*(D[1]-D[0])+c*(D[2]-D[0]),at=i*v.count+j;
        if(side===THREE.DoubleSide||area*flip<0)first[at]=Math.min(first[at],depth);
        if(side===THREE.DoubleSide||area*flip>0)last[at]=Math.max(last[at],depth);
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
  const connect=(a,b,axis,at,min,max)=>{
    const gap={a,b,axis,at,min,max};gaps.push(gap);cells[a].gaps.push([gap,b,1]);cells[b].gaps.push([gap,a,-1]);
  };
  const flat=(a,b,z,r)=>connect(a,b,2,z,[r[0]-TOUCH,r[1]-TOUCH,z],[r[2]+TOUCH,r[3]+TOUCH,z]);
  const spot=(x,y)=>Math.min(slabs.columns-1,Math.max(0,Math.floor((x-hull[0])/GRID)))*slabs.rows+Math.min(slabs.rows-1,Math.max(0,Math.floor((y-hull[1])/GRID)));
  const bits=(layer,x,y)=>slabs.layers[layer][spot(x,y)];
  const inWell=(index,x,y)=>!!storeys[index]?.wells.some(w=>inside(x,y,w));
  const floorOpen=(index,x,y)=>{
    if(inWell(index-1,x,y))return true;
    if(!slabs)return false;
    const b=bits(index,x,y);return !(b&FLOOR)||index>0&&!(b&FLOOR_BELOW);
  };
  const ceilingOpen=(index,x,y,cell)=>{
    if(inWell(index,x,y))return true;
    const last=index===storeys.length-1;
    if(!slabs)return last&&cell?.kind==="open";
    const b=bits(index+1,x,y);return !(b&(cell?.opening?LINTEL:CEILING))||!last&&!(b&CEILING_ABOVE);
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
    const holes=new Map(),half=GRID/2,above=storeys[index+1]?.band??0;
    const grow=(key,x,y)=>{const r=holes.get(key);if(!r)holes.set(key,[x-half,y-half,x+half,y+half]);else{r[0]=Math.min(r[0],x-half);r[1]=Math.min(r[1],y-half);r[2]=Math.max(r[2],x+half);r[3]=Math.max(r[3],y+half);}};
    const blocks=[...s.walls,...s.sills];
    for(let i=0;i<s.xs.length-1;i++)for(let j=0;j<s.ys.length-1;j++){
      const id=s.grid[i*(s.ys.length-1)+j],cell=cells[id];
      for(let x=(Math.floor(s.xs[i]/GRID)+.5)*GRID;x<s.xs[i+1];x+=GRID)if(x>s.xs[i])for(let y=(Math.floor(s.ys[j]/GRID)+.5)*GRID;y<s.ys[j+1];y+=GRID)if(y>s.ys[j]){
        if(floorOpen(index,x,y)){
          if(!s.raised(id))grow(s.band+" "+id+" "+s.base,x,y);
          else if(s.slit>=0)for(const [n,w] of blocks.entries())if(inside(x,y,w))grow(s.band+" "+s.slit+" "+s.base+" "+n,x,y);
        }
        if(id>=0&&ceilingOpen(index,x,y,cell))grow(id+" "+above+" "+s.top,x,y);
      }
    }
    for(const [key,r] of holes){const [a,b,z]=key.split(" ").map(Number);flat(a,b,z,r);}
    for(const axis of [0,1])for(const side of [0,2]){
      const min=[hull[0],hull[1],s.low],max=[hull[2],hull[3],s.base];min[axis]=max[axis]=hull[axis+side];
      connect(side?s.band:0,side?0:s.band,axis,hull[axis+side],min,max);
    }
  }
  flat(0,storeys[0].band,storeys[0].low,hull);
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
        each(s,[x+r[0]-1e-6,y+r[1]-1e-6,x+r[3]+1e-6,y+r[4]+1e-6],id=>{
          const o=cells[id]?.opening;
          if(id<0||o?.sill!==undefined&&z0<s.base+o.sill||o&&z1>s.base+(o.head??LOWEST_HEAD))clear=false;
        });
        if(near&&!clear)return -1;
        if(!out)each(s,[x-1e-6,y-1e-6,x+1e-6,y+1e-6],id=>{found=Math.max(found,id);});
        if(near&&found>0&&(z0<s.base&&!floorOpen(index,x,y)||z1>Math.min(s.top,slabs?slabs.ceilings[index][spot(x,y)]:Infinity)&&!ceilingOpen(index,x,y,cells[found])))return -1;
        return found;
      }
      return near&&!out&&z>storeys[0].base&&z+near[2]<storeys.at(-1).top+ROOF?-1:0;
    },
    // Every cell a box reaches into, with some margin.
    reached(min,max,margin,found){
      const extra=margin-TOUCH,z0=min[2]-extra,z1=max[2]+extra,rect=[min[0]-margin,min[1]-margin,max[0]+margin,max[1]+margin];
      if(rect[0]<hull[0]||rect[1]<hull[1]||rect[2]>hull[2]||rect[3]>hull[3]||z1+TOUCH>storeys.at(-1).top||z0-TOUCH<storeys[0].low)found.add(0);
      for(const s of storeys){
        if(z1+TOUCH>s.base&&z0-TOUCH<s.top)each(s,rect,id=>{if(id>0)found.add(id);});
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
      d.rect[0]>r[0]-.05&&d.rect[1]>r[1]-.05&&d.rect[2]<r[2]+.05&&d.rect[3]<r[3]+.05&&
      d.rect[along]-r[along]<.05&&r[along+2]-d.rect[along+2]<.05);
  }
  const OVER=.05,SLACK=.003,ray=new THREE.Raycaster();
  function slitsAround(cell,leaf){
    const r=cell.opening.at,axis=r[2]-r[0]>r[3]-r[1]?1:0,along=1-axis,storey=plan.storeys.find(s=>s.level.id===cell.level),closed=measureLeaf(leaf.object,axis);
    if(!closed)return null;
    const top=closed.up[1]+OVER;
    const walls=[];
    scene.traverse(o=>{
      if(!o.isMesh||o.isSkinnedMesh||o.isInstancedMesh||o===leaf.object||!solid(o))return;
      const w=new THREE.Box3().setFromObject(o);
      if(w.max.y>=top&&w.min.y<=storey.top&&w.max.x>=r[0]-.05&&w.min.x<=r[2]+.05&&-w.min.z>=r[1]-.05&&-w.max.z<=r[3]+.05)walls.push([(o.geometry.index||o.geometry.attributes.position).count,o]);
    });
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
  lookAtDoors();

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
  // The part of a screen window that a gap leaves, or null. A gap right at the eye leaves all of it.
  function narrow(window,gap,eye){
    if(Math.abs(gap.at-eye[gap.axis])<.03&&[0,1,2].every(k=>k===gap.axis||eye[k]>gap.min[k]-.03&&eye[k]<gap.max[k]+.03))return window;
    if(!gapBounds(gap))return null;
    const next=[Math.max(window[0],size[0]),Math.max(window[1],size[1]),Math.min(window[2],size[2]),Math.min(window[3],size[3])];
    return next[0]<next[2]&&next[1]<next[3]?next:null;
  }
  // A line of sight so far: the part of the screen it can be in, how far it has come along each axis and which way it goes,
  // and for each axis how steeply it can run along the other two. It can't turn round, and it stays that steep.
  const OTHERS=[[1,2],[0,2],[0,1]],ANYWHERE=[-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity,-Infinity,Infinity];
  function pass(sight,gap,forward,eye){
    const {axis,at}=gap,{reach,way}=sight;
    if(way[axis]===-forward||!gap.leaf&&forward*(at-reach[axis])<-1e-6)return null;
    for(let k=0;k<3;k++)if(k!==axis&&(way[k]>0&&gap.max[k]<reach[k]||way[k]<0&&gap.min[k]>reach[k]))return null;
    let {slopes}=sight;const away=Math.abs(at-eye[axis]);
    if(away>.03){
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
    const piece={parts:[],box:new THREE.Box3(),cells:null,never:false,versions:-1,fresh:false,still:0,todo:null};
    object.traverse(o=>{
      if(o.isMesh||o.isLine||o.isPoints)piece.parts.push({object:o,geometry:null,matrix:new Float64Array(16).fill(NaN),instances:-1,vertices:-1,box:new THREE.Box3()});
      if(o.isSkinnedMesh||o.isBatchedMesh||o.isSprite||o.isLight||o.isReflector||o.userData.alwaysDraw||!o.frustumCulled||o.morphTargetInfluences?.length)piece.never=true;
      if(o.isReflector)mirrors.add(o);
    });
    piece.grow=piece.parts.some(p=>[].concat(p.object.material).some(m=>m.isShaderMaterial))?SHADER_REACH:TOUCH;
    return piece;
  }
  // Keeps the bounds true for anything that moves; false if three.js itself never culls it.
  function follow(piece){
    let moved=false,versions=0;
    for(const p of piece.parts){
      const {object}=p,{geometry}=object,e=object.matrixWorld.elements,position=geometry.attributes.position;
      if(!object.frustumCulled||!position)return false;
      for(const m of Array.isArray(object.material)?object.material:[object.material])versions+=m.version+m.id*1e-6;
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
    if(versions!==piece.versions){piece.versions=versions;piece.fresh=true;}
    if(moved){
      piece.box.makeEmpty();for(const p of piece.parts)piece.box.union(p.box);
      piece.cells=piece.box.isEmpty()?new Set():reachOf(new Set(),piece.box,piece.grow);piece.still=0;piece.todo=null;
    }else if(piece.still<30&&++piece.still===30&&piece.cells.size>2)piece.todo={part:0,at:0,found:new Set()};
    return true;
  }
  // A mesh that spans many rooms, like the shell or copies of one chair, belongs only where it has triangles or copies. Done once, a few thousand a frame.
  function sift(piece){
    const {todo}=piece;
    for(;todo.part<piece.parts.length;todo.part++,todo.at=0){
      const {object}=piece.parts[todo.part],{geometry}=object;
      if(!object.isMesh){reachOf(todo.found,piece.parts[todo.part].box,piece.grow);continue;}
      if(object.isInstancedMesh){
        for(;todo.at<object.count&&budget>0;todo.at++,budget--){object.getMatrixAt(todo.at,copy);reachOf(todo.found,box.copy(geometry.boundingBox).applyMatrix4(copy.premultiply(object.matrixWorld)),piece.grow);}
        if(todo.found.size===piece.cells.size)break;
        if(todo.at<object.count)return;
        continue;
      }
      const {index,attributes:{position}}=geometry,count=(index||position).count;
      for(;todo.at<count&&budget>0;todo.at+=3,budget--){
        box.makeEmpty();
        for(let k=0;k<3;k++){const n=todo.at+k;box.expandByPoint(point.fromBufferAttribute(position,index?index.getX(n):n).applyMatrix4(object.matrixWorld));}
        reachOf(todo.found,box,piece.grow);
      }
      if(todo.found.size===piece.cells.size)break;
      if(todo.at<count)return;
    }
    if(todo.found.size)piece.cells=todo.found;
    piece.todo=null;
  }
  const flatBox=new Float64Array(4),eight=new Float64Array(3);
  // Where the box lies on the screen, or everywhere if it comes behind the eye.
  function boxBounds(b){
    flatBox[0]=flatBox[1]=Infinity;flatBox[2]=flatBox[3]=-Infinity;let ahead=0;
    for(let i=0;i<8;i++){
      project(eight,i&1?b.max.x:b.min.x,i&2?-b.min.z:-b.max.z,i&4?b.max.y:b.min.y);
      if(eight[2]<NEAREST)continue;
      ahead++;const x=eight[0]/eight[2],y=eight[1]/eight[2];
      flatBox[0]=Math.min(flatBox[0],x);flatBox[1]=Math.min(flatBox[1],y);flatBox[2]=Math.max(flatBox[2],x);flatBox[3]=Math.max(flatBox[3],y);
    }
    if(ahead<8){flatBox[0]=flatBox[1]=-Infinity;flatBox[2]=flatBox[3]=Infinity;}
    return ahead>0;
  }
  const over=(w,edge)=>flatBox[0]<=w[2]+edge&&flatBox[2]>=w[0]-edge&&flatBox[1]<=w[3]+edge&&flatBox[3]>=w[1]-edge;
  function canSee(piece){
    if(!follow(piece)||!piece.cells.size)return true;
    if(piece.todo&&budget>0)sift(piece);
    if(!piece.fresh){let any=false;for(const id of piece.cells)if(cells[id].windows){any=true;break;}if(!any)return false;}
    if(!boxBounds(piece.box))return true;
    // New materials are drawn once as soon as they are in front of the camera, so opening a door never waits for them.
    if(piece.fresh&&over(FULL,0)){piece.fresh=false;return true;}
    const edge=.004+piece.grow*.02;
    for(const id of piece.cells)for(const w of cells[id].windows||[])if(over(w,edge))return true;
    return false;
  }
  let count=0;
  function visit(object){
    if(!object.visible||object.userData.alwaysDraw)return;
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
      if(from.distanceTo(point.setFromMatrixPosition(view.matrixWorld))>.002)continue;
      const corners=[[a.x,a.y],[b.x,a.y],[b.x,b.y],[a.x,b.y]].map(([x,y])=>new THREE.Vector3(x,y,0).applyMatrix4(mirror.matrixWorld));
      corners.forEach((p,i)=>project(corner[i],p.x,-p.z,p.y));
      if(!screenBounds(corner))return null;
      const window=[Math.max(-1,size[0]-.01),Math.max(-1,size[1]-.01),Math.min(1,size[2]+.01),Math.min(1,size[3]+.01)];
      for(const p of [middle,...corners]){
        const id=plan.at(...[p.clone().lerp(middle,.05).addScaledVector(normal,.08)].flatMap(q=>[q.x,-q.z,q.y]));
        if(id<0)return null;
        if(!starts.some(s=>s[0]===id))starts.push([id,window]);
      }
    }
    return starts.length?starts:null;
  }
  // How far around the eye the near plane still cuts things open, along plan x, y and z, both ways.
  const near=[0,0,0,0,0,0],CLEAR=.005;
  function cutsOpen(view){
    const e=view.projectionMatrix.elements,m=view.matrixWorld.elements,d=view.near,x=d/e[0],y=d/e[5];
    near.fill(0);
    for(const [i,j] of [[-x,-y],[x,-y],[x,y],[-x,y]]){
      const p=[m[0]*i+m[4]*j-m[8]*d,-(m[2]*i+m[6]*j-m[10]*d),m[1]*i+m[5]*j-m[9]*d];
      for(let k=0;k<3;k++){near[k]=Math.min(near[k],p[k]);near[k+3]=Math.max(near[k+3],p[k]);}
    }
    for(let k=0;k<3;k++){near[k]-=CLEAR;near[k+3]+=CLEAR;}
    return near;
  }
  const inShutDoor=()=>doorways.some(c=>{
    const a=c.opening.at;
    return c.shut&&Math.abs(eye[2]-c.height)<2&&eye[0]+near[3]>a[0]&&eye[0]+near[0]<a[2]&&eye[1]+near[4]>a[1]&&eye[1]+near[1]<a[3];
  });
  function hide(view){
    if(!view.isPerspectiveCamera||view!==camera&&!main)return;
    const began=performance.now();
    world.set(matrix.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse).elements);
    const p=view.matrixWorld.elements;eye[0]=p[12];eye[1]=-p[14];eye[2]=p[13];
    lookAtDoors();let starts;
    if(view===camera){cutsOpen(view);const id=inShutDoor()?-1:plan.at(...eye,near);starts=id<0?null:[[id,FULL]];}else starts=mirrorStarts(view);
    if(!starts||!look(starts,eye.slice())){if(view===camera){stats.cell="unknown";stats.seen=[];stats.hidden=0;}return;}
    count=0;budget=view===camera?TRIANGLES_A_FRAME:0;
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
