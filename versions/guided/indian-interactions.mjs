// Everything in the Indian furniture that opens, turns, glows or can be sat on. All places, sizes and movements come
// from assets/indian-parts.json, which make-parts.mjs writes from the pack's manifest, so nothing here names a piece.
import * as THREE from "three";
import {seatFrame} from "./seating.mjs";

const v=(x,y,z)=>new THREE.Vector3(x,z,-y);
const list=value=>Array.isArray(value)?value:[value];
const clamp=THREE.MathUtils.clamp,smooth=t=>t*t*(3-2*t);
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));

// Puts the new furniture's doors, drawers and colliders into the metadata. Run it before anything reads them.
// "floors" are the floors whose new furniture is in the site; the other floor keeps what it has.
export async function loadIndianParts(url,metadata,floors=["F4","F5"]){
  const response=await fetch(url);
  if(!response.ok)throw Error("Missing furniture controls: "+url);
  const all=await response.json(),floorOf=z=>z>=2.5?"F5":"F4",on=floor=>floors.includes(floor);
  const parts={...all,floors:all.floors.filter(on),items:all.items.filter(item=>on(item.floor)),lamps:all.lamps.filter(lamp=>on(lamp.floor)),
    seats:all.seats.filter(seat=>on(floorOf(seat.position[2]))),colliders:all.colliders.filter(box=>on(floorOf(box.z0)))};
  const old=new RegExp(parts.drop),items=new Map();
  for(const item of parts.items){item.pack=true;item.node=item.id;items.set(item.node,item);}
  // A door that the metadata already lists for the same moving part keeps its id there, and stays locked if it was.
  metadata.interactives=metadata.interactives.filter(listed=>{
    const item=items.get(listed.node);
    if(item){item.id=listed.id;item.locked=listed.locked||item.locked;}
    return !item;
  }).concat(parts.items);
  metadata.colliders=metadata.colliders
    .filter(c=>!old.test(c.name)||!parts.floors.includes(floorOf(c.z0))).concat(parts.colliders);
  for(const item of parts.items){
    if(item.kind==="door"&&!item.subtype&&!item.label)item.label=doorName(item,metadata);
    // How fast it goes at most, as a share of its whole way per second.
    item.top=item.subtype==="chair"?.55/Math.hypot(...item.delta):item.kind==="drawer"?2.2:item.kind==="tv"?9:1.7;
    if(item.kind!=="swing")continue;
    const [ax,ay]=item.axis,reach=Math.sin(item.angle)*(item.pivot[2]-item.z0),r=item.rect;
    item.sweep=[r[0]-Math.abs(ay)*reach,r[1]-Math.abs(ax)*reach,r[2]+Math.abs(ay)*reach,r[3]+Math.abs(ax)*reach];
  }
  return parts;
}

// A door is named after the more private of the two rooms it joins.
const PRIVATE=[/bath|wc|toilet/i,/bed/i,/closet/i,/utility/i,/theater/i,/balcony/i,/kitchen/i,/terrace/i];
function doorName(item,metadata){
  const x=(item.rect[0]+item.rect[2])/2,y=(item.rect[1]+item.rect[3])/2;
  const names=metadata.layout.levels.find(level=>level.id===item.floor).rooms
    .filter(({rect:r})=>x>r[0]-.2&&x<r[2]+.2&&y>r[1]-.2&&y<r[3]+.2).map(room=>room.name);
  for(const kind of PRIVATE){const name=names.find(name=>kind.test(name));if(name)return "the "+name.toLowerCase().replace(/\bwc\b/,"WC")+" door";}
  return "the door";
}

export function createIndianInteractions({parts,scene,state,doorItems,packs,roomModels,motion,theater}){
  const nodes=new Map(),glows=new Map(),screens=new Map(),curtains=new Map();
  const itemOf=node=>doorItems.find(item=>item.node===node);
  const covers=floor=>parts.floors.includes(floor);

  // ---- The moving parts' own files -------------------------------------------------------------------------------
  // The one place that knows how they are named: "<piece>/<node>#<placement>", and the building's own doors by the id
  // they have in the metadata. GLTFLoader changes object.name and keeps the exported name in userData.name.
  function index(root){
    root.traverse(object=>{const {name}=object.userData;if(name&&!nodes.has(name))nodes.set(name,object);});
  }
  // The room whose light a part takes: the one its file names, or else the nearest one.
  function roomOf(item,named){
    const known=[named,item.floor+"-"+named].map(id=>String(id).replaceAll(" ","-")).find(id=>roomModels.has(id));
    if(known)return known;
    const x=(item.rect[0]+item.rect[2])/2,y=(item.rect[1]+item.rect[3])/2;
    const near=[...roomModels.values()].map(r=>r.definition)
      .filter(d=>d.floor===item.floor&&d.rect&&!d.id.endsWith("shell")&&d.id!=="terrace")
      .map(d=>({id:d.id,far:Math.hypot(x-clamp(x,d.rect[0],d.rect[2]),y-clamp(y,d.rect[1],d.rect[3]))}))
      .sort((a,b)=>a.far-b.far)[0];
    return near?.far<.4?near.id:item.floor==="F5"&&roomModels.has("terrace")?"terrace":near?.id;
  }
  // The files name their pictures "../textures/...", so they lie in a folder beside the pack's textures.
  async function load(loader,convert,folder="./indian-pack/models/"){
    const sets=parts.items.filter(item=>item.kind==="tv");
    const [pictures,...files]=await Promise.all([Promise.all(sets.map(item=>loadPictures(loader,item,folder))),
      ...parts.floors.map(floor=>loader.loadAsync(`${folder}${floor}-indian-moving.glb`))]);
    const loaded=files.map(({scene:root})=>{root.updateMatrixWorld(true);index(root);return root;});
    const missing=parts.items.filter(item=>!nodes.has(item.node)).map(item=>item.node);
    if(missing.length)throw Error("Missing furniture parts: "+missing.join(", "));
    for(const item of parts.items){
      const object=nodes.get(item.node);
      item.room=object.userData.room=roomOf(item,object.userData.room);
      if(item.kind==="tv")addScreen(item,pictures[sets.indexOf(item)]);
      if(item.kind==="curtain")addCurtain(item,object);
    }
    for(const root of loaded){convert(root);scene.add(root);}
  }
  const object=item=>nodes.get(item.node||item.id);

  // ---- Television --------------------------------------------------------------------------------------------------
  // A slow show of the paintings that hang in the house, each whole, on a dark ground of its own colour.
  const SHOWN=8,FADE=1.6;
  // Asks the furniture's own loader for the picture files by name, before any room that shows them is there. It keeps
  // one texture per file, so the television and the walls share them and each is downloaded once.
  async function loadPictures(loader,item,folder){
    const files=item.pictures.filter(picture=>picture.floors.some(covers)).map(picture=>picture.file),found=new Map();
    const request=JSON.stringify({asset:{version:"2.0"},images:files.map(file=>({uri:"../textures/"+file})),
      samplers:[{magFilter:9729,minFilter:9987,wrapS:10497,wrapT:10497}],textures:files.map((_,source)=>({source,sampler:0}))});
    for(let turn=0;turn<3&&found.size<files.length;turn++){
      const {parser}=await loader.parseAsync(request,folder);
      await Promise.all(files.map(async(file,i)=>{
        const texture=found.has(file)?null:await parser.getDependency("texture",i);
        if(texture){texture.colorSpace=THREE.SRGBColorSpace;found.set(file,texture);}
      }));
    }
    const lost=files.filter(file=>!found.has(file));
    if(lost.length)throw Error("Missing paintings for "+item.label+": "+lost.join(", "));
    return files.map(file=>found.get(file));
  }
  function addScreen(item,pictures){
    const uniforms={now:{value:pictures[0]},then:{value:pictures[0]},fit:{value:new THREE.Vector4(1,1,1,1)},fade:{value:0},on:{value:0}};
    const material=new THREE.ShaderMaterial({uniforms,toneMapped:false,
      vertexShader:"varying vec2 p;void main(){p=vec2(uv.x,1.-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:`varying vec2 p;uniform sampler2D now,then;uniform vec4 fit;uniform float fade,on;
      vec3 picture(sampler2D image,vec2 fit){
        vec2 q=(p-.5)/fit+.5,edge=fwidth(q),inside=smoothstep(vec2(0.),edge,q)*smoothstep(vec2(0.),edge,1.-q);
        return mix(textureLod(image,vec2(.5),20.).rgb*.1,texture2D(image,clamp(q,0.,1.)).rgb,inside.x*inside.y);
      }
      void main(){
        gl_FragColor=vec4(mix(picture(now,fit.xy),picture(then,fit.zw),fade)*on+vec3(.007,.011,.014)*(1.-on),1.);
        #include <colorspace_fragment>
      }`});
    const screen=new THREE.Mesh(new THREE.PlaneGeometry(...item.size),material);
    screen.name="Television picture";screen.position.copy(v(...item.pivot));screen.rotation.y=item.turn+Math.PI;
    screen.visible=false;scene.add(screen);screens.set(item.node,{screen,uniforms,pictures,clock:0});
  }
  function showPictures(item,dt){
    const show=screens.get(item.node),{screen,uniforms,pictures}=show;
    screen.visible=item.progress>0;if(!screen.visible)return;
    show.clock+=dt;
    const at=Math.floor(show.clock/SHOWN),two=[0,1].map(k=>pictures[(at+k)%pictures.length]);
    [uniforms.now.value,uniforms.then.value]=two;
    // The share of the screen each picture takes: as large as it can be, with a small margin.
    const share=two.flatMap(({image})=>{const wide=image.width/image.height/(item.size[0]/item.size[1]);return [.94*Math.min(1,wide),.94*Math.min(1,1/wide)];});
    uniforms.fit.value.set(...share);
    uniforms.fade.value=smooth(clamp((show.clock%SHOWN-SHOWN+FADE)/FADE,0,1));uniforms.on.value=item.progress;
  }

  // ---- Curtain -----------------------------------------------------------------------------------------------------
  // Each half gathers towards its outer edge, where its origin is.
  function addCurtain(item,object){
    const across=Math.abs(item.rect[2]-item.rect[0])>Math.abs(item.rect[3]-item.rect[1])?"x":"z";
    const size=new THREE.Box3().setFromObject(object,true).getSize(new THREE.Vector3())[across];
    const local=new THREE.Vector3(1,0,0).applyQuaternion(object.getWorldQuaternion(new THREE.Quaternion()))[across];
    const axis=Math.abs(local)>.5?"x":"z";
    curtains.set(item.node,{axis,scale:object.scale[axis]/size,before:null});
    object.scale[axis]*=item.widths[0]/size;
  }
  let film=false;
  function followFilm(){
    const on=Boolean(theater()?.status.power);
    if(on===film)return;
    film=on;
    for(const [node,curtain] of curtains){
      const item=itemOf(node);
      if(on){curtain.before=item.target;item.target=1;}
      else{item.target=curtain.before;curtain.before=null;}
    }
  }

  // ---- Choosing ----------------------------------------------------------------------------------------------------
  // A drawer, chair or cabinet door that is out can be named where it is and where it goes back to, so a second press
  // on the same spot puts it back.
  function aim(item,camera){
    if(!item.pack||item.kind!=="drawer"&&!(item.kind==="door"&&item.subtype))return null;
    const now=item.object.localToWorld(item.aimLocal.clone());
    if(!item.progress){item.home=now;return now;}
    const home=item.home||now;
    const ahead=camera.getWorldDirection(new THREE.Vector3());
    const [a,b]=[now,home].map(point=>ahead.dot(point.clone().sub(camera.position).normalize()));
    return b>a?home:now;
  }
  // Among the doors, drawers or chairs of one kind of furniture, the one he looks at counts, not the nearest. When two
  // are equally close to his line of sight, the one already named in the prompt stays.
  function pick(found,camera,named){
    const first=found[0],kind=entry=>entry.item?.pack&&entry.item.kind!=="fan"?entry.item.node.split("/")[0]:null;
    if(!first||!kind(first))return first;
    const ahead=camera.getWorldDirection(new THREE.Vector3());
    const miss=entry=>1-ahead.dot(entry.aim.clone().sub(camera.position).normalize())-(entry.item===named?.002:0);
    return found.filter(entry=>kind(entry)===kind(first)).sort((a,b)=>miss(a)-miss(b))[0];
  }

  // ---- Movement ----------------------------------------------------------------------------------------------------
  // Eased at both ends: it gathers speed, keeps to a top speed and settles.
  function next(item,dt){
    if(!item.pack)return THREE.MathUtils.damp(item.progress,item.target,6,dt);
    const gap=item.target-item.progress;
    if(Math.abs(gap)<.001&&Math.abs(item.v||0)<.05){item.v=0;return item.target;}
    const want=clamp(gap*(item.rate||6),-item.top,item.top),most=item.top/.18*dt;
    item.v=(item.v||0)+clamp(want-(item.v||0),-most,most);
    return clamp(item.progress+item.v*dt,0,1);
  }
  const spun=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);
  // Parts that neither turn on a hinge nor slide. Returns whether it has moved this one.
  function moves(item,dt){
    if(!item.pack)return false;
    if(item.kind==="fan"){
      item.speed=clamp((item.speed||0)+clamp(item.target-(item.speed||0),-dt/4,dt/2.5),0,1);item.progress=item.speed;
      if(item.speed){
        item.turned=((item.turned||0)-item.speed*item.rpm/60*Math.PI*2*dt)%(Math.PI*2);
        item.object.quaternion.copy(item.rest).premultiply(spun.setFromAxisAngle(up,item.turned));
      }
      return true;
    }
    if(item.kind==="tv"){
      item.progress=next(item,dt);showPictures(item,dt);
      return true;
    }
    if(item.kind==="curtain"){
      item.progress=next(item,dt);
      const {axis,scale}=curtains.get(item.node);
      item.object.scale[axis]=scale*THREE.MathUtils.lerp(...item.widths,item.progress);
      return true;
    }
    return false;
  }

  // ---- Lamps -------------------------------------------------------------------------------------------------------
  // The furniture's lamps glow with their room's lamps: off with its switch, low by day. Embers follow the fire.
  function lights(){
    const day=state.preset==="day";
    const set=(root,room)=>root.traverse(part=>{
      if(!part.isMesh)return;
      for(const material of list(part.material)){
        if(!/^IND .*(glow|backlight)/i.test(material.name))continue;
        if(!glows.has(material))glows.set(material,material.emissiveIntensity);
        const lit=/ember/i.test(material.name)?Number(state.fire):packs.find(p=>p.name===room)?.disabled?0:day?.35:1;
        material.emissiveIntensity=glows.get(material)*lit;
      }
    });
    for(const [id,{definition,model}] of roomModels)if(covers(definition.floor)||definition.indian)set(model,id);
    for(const item of parts.items)if(nodes.has(item.node))set(nodes.get(item.node),item.room);
  }

  // ---- Seats -------------------------------------------------------------------------------------------------------
  // A chair from under a table can be used only when it is all the way out.
  const frames=parts.seats.map((seat,i)=>{
    const [dx,dy]=seat.carrier?parts.items.find(item=>item.node===seat.carrier).delta:[0,0];
    const [x,y,z]=seat.position,r=seat.rect;
    return {...seatFrame({...seat,position:[x+dx,y+dy,z],rect:[r[0]+dx,r[1]+dy,r[2]+dx,r[3]+dy]}),id:seat.piece+":"+i};
  });
  const still=(node,at)=>{const item=itemOf(node);return Math.abs(item.target-at)<.005&&Math.abs(item.progress-at)<.005;};
  const seats=()=>frames.filter(seat=>!seat.carrier||still(seat.carrier,1));
  const free=seat=>!seat.swing||still(seat.swing,0);
  // While he sits or is about to, the chairs stay where they are.
  const offered=item=>!(item.pack&&item.subtype==="chair"&&(state.sitting||state.seatApproach));

  // A chair at a table: he sits down from its side, turns to the table and moves the chair in; and all of it the
  // other way round before he stands up.
  let turn=0,used=null;
  const feet=new Map();
  const aside=()=>state.sitting?.entry==="side"?state.sitting:null;
  const sitting=()=>{const m=motion();return m.name==="sit"&&m.elapsed<m.actions.get("sit").getClip().duration;};
  function settle(dt){
    followFilm();
    const seat=aside();
    if(!seat){
      // Taken to another place while seated: the chair goes back under its table.
      if(used&&used.target!==1)used.target=0;
      used=null;turn=0;feet.clear();return;
    }
    used=itemOf(seat.carrier);seat.home??={position:seat.position,front:seat.front};
    const {name,elapsed,actions}=motion();
    if(state.seatStandPending){
      used.target=1;if(used.progress>.995)turn=Math.max(0,turn-dt/.9);
    }else if(name==="seated"||name==="sit"&&elapsed>.85*actions.get("sit").getClip().duration){
      turn=Math.min(1,turn+dt/.9);if(turn>.65)used.target=used.seated;
    }
    const shift=used.progress-1,moved=p=>[p[0]+used.delta[0]*shift,p[1]+used.delta[1]*shift,p[2]];
    seat.position=moved(seat.home.position);seat.front=moved(seat.home.front);state.position=[...seat.position];
  }
  // He may stand up: the swing has stopped, or the chair is out and he has turned back to its side.
  function standsClear(){
    const seat=state.sitting;
    if(seat?.entry==="side")return turn===0&&used?.progress>.995&&[...feet.values()].every(f=>f.t>=1&&f.off<.03);
    const swing=seat?.swingAnchor&&doorItems.find(item=>item.kind==="swing");
    return !swing||swing.progress<.005&&swing.target<.005;
  }
  const facing=(seat,t)=>seat.approachYaw+wrap(seat.yaw-seat.approachYaw)*(seat.entry==="side"?smooth(turn):t);

  // Where the seat ends below his knees. On a chair he turns on, that depends on the way he faces.
  function footFrame(seat){
    if(seat?.entry!=="side")return seat;
    const yaw=state.sitting?state.avatarYaw:seat.approachYaw,forward=[Math.sin(yaw),Math.cos(yaw)];
    const reach=THREE.MathUtils.lerp(seat.half,seat.inset,smooth(state.sitting?turn:0));
    return {...seat,forward,front:[seat.position[0]+forward[0]*reach,seat.position[1]+forward[1]*reach,seat.position[2]]};
  }
  // While he turns and the chair moves, his feet take small steps instead of sliding. Changes target (the ankle) and
  // returns the way the foot points.
  function plant(leg,target,dt){
    const yaw=state.avatarYaw,seat=aside();
    if(!seat||sitting()&&!turn){feet.clear();return yaw;}
    if(!feet.has(leg))feet.set(leg,{at:target.clone(),from:target.clone(),yaw,start:yaw,t:1,off:0,due:false});
    const foot=feet.get(leg),other=[...feet].find(([key])=>key!==leg)?.[1];
    foot.off=Math.hypot(target.x-foot.at.x,target.z-foot.at.z);
    const twist=Math.abs(wrap(yaw-foot.yaw)),moving=turn>0&&turn<1||Math.abs(used.target-used.progress)>.002;
    foot.due=foot.t>=1&&(foot.off>(moving?.09:.012)||twist>(moving?.3:.03));
    // The foot on the side he turns to goes first.
    const hip=leg.hip.getWorldPosition(new THREE.Vector3()),way=wrap(seat.yaw-seat.approachYaw)*(state.seatStandPending?-1:1);
    foot.first=((hip.x-state.position[0])*Math.cos(yaw)+(hip.z+state.position[1])*Math.sin(yaw))*way>0;
    if(foot.due&&(!other||other.t>=1)&&(foot.first||!other?.due)){foot.from.copy(foot.at);foot.start=foot.yaw;foot.t=0;}
    let lift=0;
    if(foot.t<1){
      foot.t=Math.min(1,foot.t+dt/.24);const k=smooth(foot.t);
      foot.at.lerpVectors(foot.from,target,k);foot.yaw=foot.start+wrap(yaw-foot.start)*k;lift=.05*Math.sin(Math.PI*foot.t);
    }
    target.x=foot.at.x;target.z=foot.at.z;target.y+=lift;
    return foot.yaw;
  }

  return {load,object,covers,aim,pick,next,moves,lights,seats,free,offered,settle,standsClear,facing,footFrame,plant,
    room:item=>item.pack?roomModels.get(item.room):undefined,
    get status(){return {turn,film,nodes:nodes.size,feet:[...feet.values()].map(f=>({t:f.t,off:f.off}))};}};
}
