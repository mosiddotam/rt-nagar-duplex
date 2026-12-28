// Everything in the Indian furniture that opens, turns, glows or can be sat on. All places, sizes and movements come
// from assets/indian-parts.json, which make-parts.mjs writes from the pack's manifest, so nothing here names a piece.
import * as THREE from "three";
import {seatFrame} from "./seating.mjs";
import {createMotor,createRecliners} from "./recliner.mjs";
import {placeName} from "./navigation.mjs";
import {interactionCollision} from "./physics.mjs";
import {floorZ} from "./storeys.mjs";
import {createUtility} from "./utility.mjs";
import {createPrayerMats} from "./prayer.mjs";
import {createStove} from "./stove.mjs";

const v=(x,y,z)=>new THREE.Vector3(x,z,-y);
const list=value=>Array.isArray(value)?value:[value];
const clamp=THREE.MathUtils.clamp,smooth=t=>t*t*(3-2*t);
const WALK_RADIUS=.29; // as in the app
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));

// Puts the new furniture's doors, drawers and colliders into the metadata. Run it before anything reads them.
// "floors" are the floors whose new furniture is in the site; the other floor keeps what it has.
export async function loadIndianParts(url,metadata,floors=["F4","F5"]){
  const response=await fetch(url);
  if(!response.ok)throw Error("Missing furniture controls: "+url);
  const all=await response.json(),floorOf=z=>z>=2.5?"F5":"F4",on=floor=>floors.includes(floor);
  const parts={...all,floors:all.floors.filter(on),items:all.items.filter(item=>on(item.floor)),lamps:all.lamps.filter(lamp=>on(lamp.floor)),
    nodes:all.nodes.filter(entry=>on(entry.floor)),recliners:all.recliners.filter(chair=>on(floorOf(chair.at[2]))),
    seats:all.seats.filter(seat=>on(floorOf(seat.position[2]))),colliders:all.colliders.filter(box=>on(floorOf(box.z0))),
    burners:(all.burners||[]).filter(burner=>on(burner.floor))};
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
  for(const item of parts.items)prepareItem(item,metadata);
  // The walls he can't look through, for choosing a door: of the duplex and of the home he is in.
  let seen=null,last=null,walls=[];
  parts.walls=()=>{
    const {colliders}=metadata;
    if(colliders!==seen||colliders.at(-1)!==last){
      seen=colliders;last=colliders.at(-1);
      walls=colliders.filter(c=>/^F[1-5] wall\d/.test(c.name)).map(c=>new THREE.Box3(v(c.rect[0],c.rect[3],c.z0),v(c.rect[2],c.rect[1],c.z1)));
    }
    return walls;
  };
  return parts;
}

// What the app needs to know of a part besides its data. Its floor must be in the metadata's levels.
function prepareItem(item,metadata){
  if(item.kind==="door"&&!item.subtype&&!item.label)item.label=doorName(item,metadata);
  // How fast it goes at most, as a share of its whole way per second.
  item.top=item.subtype==="chair"?.55/Math.hypot(...item.delta):item.kind==="drawer"?2.2:item.kind==="tv"?9:item.kind==="blind"?.31:item.rack?.95:1.7;
  if(item.kind!=="swing")return;
  const [ax,ay]=item.axis,reach=Math.sin(item.angle)*(item.pivot[2]-item.z0),r=item.rect;
  item.sweep=[r[0]-Math.abs(ay)*reach,r[1]-Math.abs(ax)*reach,r[2]+Math.abs(ay)*reach,r[3]+Math.abs(ax)*reach];
}

// A door is named after the more private of the two rooms it joins.
const PRIVATE=[/bath|wc|toilet/i,/bed(?!room lobby)/i,/closet/i,/utility/i,/theater/i,/balcony/i,/kitchen/i,/terrace/i];
function doorName(item,metadata){
  const {layout}=metadata,x=(item.rect[0]+item.rect[2])/2,y=(item.rect[1]+item.rect[3])/2;
  const names=layout.levels.find(level=>level.id===item.floor).rooms
    .filter(({rect:r})=>x>r[0]-.2&&x<r[2]+.2&&y>r[1]-.2&&y<r[3]+.2).map(room=>room.name);
  // The utility and the balconies are not in the list of rooms; they are found a step beyond the door.
  for(const [dx,dy] of [[.4,0],[-.4,0],[0,.4],[0,-.4]])names.push(placeName(layout,[x+dx,y+dy,floorZ(item.floor)]));
  for(const kind of PRIVATE){
    const name=names.find(name=>kind.test(name))?.toLowerCase();
    if(name)return "the "+name.replace(/\bbed\b/,"bedroom").replace(/\bbath\b/,"bathroom").replace(/\bwc\b/,"WC")+" door";
  }
  return "the door";
}

export function createIndianInteractions({parts,scene,state,doorItems,packs,roomModels,motion,theater,audio,notify}){
  const nodes=new Map(),glows=new Map(),screens=new Map(),blinds=new Map();
  const itemOf=node=>doorItems.find(item=>item.node===node);
  // The home on floors 1 to 3 that is in use, or null: {floor,items,nodes,frames,root}.
  let here=null;
  const covers=floor=>parts.floors.includes(floor)||here?.floor===floor;
  const recliners=createRecliners({list:parts.recliners,nodeOf:node=>nodes.get(node),state,motion}),motor=createMotor({audio,state});
  const utility=createUtility({doorItems,nodeOf:node=>nodes.get(node),state,audio,notify,radius:WALK_RADIUS});
  const prayer=createPrayerMats({nodeOf:node=>nodes.get(node),state,audio,notify,radius:WALK_RADIUS});
  const stove=createStove({burners:parts.burners,doorItems,packs,scene,state,audio});

  // ---- The moving parts' own files -------------------------------------------------------------------------------
  // The one place that knows how they are named: "<piece>/<node>#<placement>", and the building's own doors by the id
  // they have in the metadata. GLTFLoader changes object.name and keeps the exported name in userData.name.
  function index(root,floor=""){
    root.traverse(object=>{const {name}=object.userData;if(name&&!nodes.has(floor+name))nodes.set(floor+name,object);});
  }
  // The room whose light a part takes: the one its file names, or else the nearest one.
  function roomOf(item,named){
    const known=[named,item.floor+"-"+named,item.floor+"-"+String(named).replace(/^(T|F\d)-/,"")].filter(id=>!here||item.floor!==here.floor||String(id).startsWith(here.floor)).map(id=>String(id).replaceAll(" ","-")).find(id=>roomModels.has(id));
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
    const missing=[...parts.items,...parts.nodes].map(entry=>entry.node).filter(node=>!nodes.has(node));
    if(missing.length)throw Error("Missing furniture parts: "+missing.join(", "));
    for(const item of parts.items){
      const object=nodes.get(item.node);
      item.room=object.userData.room=roomOf(item,object.userData.room);
      if(item.kind==="tv"&&pictures[sets.indexOf(item)].length)addScreen(item,pictures[sets.indexOf(item)]);
      if(item.kind==="blind")addBlind(item);
    }
    for(const entry of parts.nodes){const {userData}=nodes.get(entry.node);userData.room=roomOf(entry,userData.room);}
    recliners.load();
    for(const root of loaded){convert(root);scene.add(root);}
  }
  const addBlind=item=>blinds.set(item.node,{bar:nodes.get(item.bar),low:nodes.get(item.bar).position.y,before:null});
  // Takes the moving parts of a home on floors 1 to 3 into use, next to the duplex's own: "home" as typical-homes.mjs
  // places it, "root" the file they came in. hide() gives everything back as it was.
  function show(home,root,convert){
    if(here)hide(here.floor);
    const {items,nodes:rest,seats}=home.parts,rooms=new Map();
    index(root,home.floor+" ");
    here={floor:home.floor,items,nodes:rest,root,rooms,frames:framesOf(home.parts)};
    const missing=[...items,...rest].map(entry=>entry.node).filter(node=>!nodes.has(node));
    if(missing.length){hide(home.floor);throw Error("Missing furniture parts: "+missing.join(", "));}
    for(const entry of [...items,...rest]){
      const object=nodes.get(entry.node);rooms.set(object,object.userData.room);
      object.userData.room=roomOf(entry,object.userData.room);
    }
    for(const item of items){item.room=nodes.get(item.node).userData.room;if(item.kind==="blind")addBlind(item);}
    convert?.(root);frames.push(...here.frames);lights();
  }
  function hide(floor){
    if(here?.floor!==floor)return;
    const {root,rooms,frames:own}=here,gone=new Set(own);
    for(const [object,room] of rooms)object.userData.room=room;
    root.traverse(part=>{for(const material of list(part.material||[]))if(glows.has(material)){material.emissiveIntensity=glows.get(material);glows.delete(material);}});
    for(const map of [nodes,blinds])for(const node of [...map.keys()])if(node.startsWith(floor+" "))map.delete(node);
    for(let i=frames.length-1;i>=0;i--)if(gone.has(frames[i]))frames.splice(i,1);
    here=null;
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
    const show=screens.get(item.node);if(!show)return;
    const {screen,uniforms,pictures}=show;
    screen.visible=item.progress>0;if(!screen.visible)return;
    show.clock+=dt;
    const at=Math.floor(show.clock/SHOWN),two=[0,1].map(k=>pictures[(at+k)%pictures.length]);
    [uniforms.now.value,uniforms.then.value]=two;
    // The share of the screen each picture takes: as large as it can be, with a small margin.
    const share=two.flatMap(({image})=>{const wide=image.width/image.height/(item.size[0]/item.size[1]);return [.94*Math.min(1,wide),.94*Math.min(1,1/wide)];});
    uniforms.fit.value.set(...share);
    uniforms.fade.value=smooth(clamp((show.clock%SHOWN-SHOWN+FADE)/FADE,0,1));uniforms.on.value=item.progress;
  }

  // ---- Blinds ------------------------------------------------------------------------------------------------------
  // The cloth unrolls from the box at the head of the window (0 is open, 1 closed) with its bar at the lower edge.
  function setBlind(item){
    const {bar,low}=blinds.get(item.node);
    item.object.scale.y=THREE.MathUtils.lerp(item.open,item.closed,item.progress);
    bar.position.y=low+item.lift*(1-item.progress);
  }
  // The theater's blind closes with the screen and goes back afterwards, unless he has opened it himself meanwhile.
  let film=false;
  function followFilm(){
    const on=Boolean(theater()?.status.power);
    if(on===film)return;
    film=on;
    for(const [node,blind] of blinds){
      const item=itemOf(node);if(!/theater/i.test(item.room+item.place))continue;
      if(on){blind.before=item.target;item.target=1;}
      else{if(item.target===1)item.target=blind.before;blind.before=null;}
    }
  }
  // How far a room's blinds are closed, 0 to 1, each window counting by its size. "room" is the room's name in the plan
  // or in the metadata, or the id of its model. The kitchen and the dining room are one room.
  const plain=name=>String(name||"").replace(/^F[1-5]-/,"").replaceAll("-"," ").toLowerCase().replace(/ (nook|niche)$/,"");
  const joined=name=>/^(kitchen|dining)$/.test(name)?"kitchen and dining":name;
  // The homes on floors 1 to 3 have rooms of the same names, so there the floor counts too.
  const low=floor=>/^F[123]$/.test(floor);
  function shade(room,floor=/^F[1-5](?=-)/.exec(room)?.[0]){
    let glass=0,closed=0;
    for(const node of blinds.keys()){
      const item=itemOf(node);if((low(item.floor)||low(floor))&&item.floor!==floor)continue;
      const names=[item.place,item.room,roomModels.get(item.room)?.definition.name];
      if(!names.some(name=>name===room||joined(plain(name))===joined(plain(room))))continue;
      glass+=item.area;closed+=item.area*item.progress;
    }
    return glass?closed/glass:0;
  }

  // ---- Choosing ----------------------------------------------------------------------------------------------------
  // A drawer, chair or cabinet door that is out can be named where it is and where it goes back to, so a second press
  // on the same spot puts it back.
  function aim(item,camera){
    const set=utility.aim(item,camera)||prayer.aim(item,camera)||stove?.aim(item,camera);if(set)return set;
    // At a window the nearest part of the glass counts, since the cloth itself is out of sight while it is up.
    if(item.kind==="blind"){
      const [a,b,c,d]=item.rect,near=(low,high,at)=>{const in_=Math.min(.25,(high-low)/2);return clamp(at,low+in_,high-in_);};
      return v(near(a,c,state.position[0]),near(b,d,state.position[1]),(item.z0+item.z1)/2);
    }
    if(roomDoor(item))return doorAim(item,camera);
    if(!item.pack||item.kind!=="drawer"&&!(item.kind==="door"&&item.subtype))return null;
    const now=item.object.localToWorld(item.aimLocal.clone());
    if(!item.progress){item.home=now;return now;}
    const home=item.home||now;
    const ahead=camera.getWorldDirection(new THREE.Vector3());
    const [a,b]=[now,home].map(point=>ahead.dot(point.clone().sub(camera.position).normalize()));
    return b>a?home:now;
  }
  // An open room door can be named at its leaf or at the doorway it closes. For somebody on the other side the leaf is
  // behind the wall, so there the doorway counts. It has to be before him and in reach: somebody who stands in it, or
  // walks away from it, isn't asked to close the door.
  const beam=new THREE.Ray(),struck=new THREE.Vector3();
  function visible(point){
    const eye=v(state.position[0],state.position[1],state.position[2]+1.45),far=eye.distanceTo(point);
    beam.set(eye,point.clone().sub(eye).normalize());
    return !(parts.walls?.()||[]).some(wall=>!wall.containsPoint(point)&&beam.intersectBox(wall,struck)&&struck.distanceTo(eye)<far-.04);
  }
  function doorAim(item,camera){
    const now=item.object.localToWorld(item.aimLocal.clone()),before=item.doorway;item.doorway=false;
    if(!item.progress)return now;
    const closed=item.aimLocal.clone().multiply(item.object.scale).applyQuaternion(item.rest).add(item.origin);
    const home=item.object.parent?item.object.parent.localToWorld(closed):closed;
    const plain=item.kind==="door",reach=state.sitting?item.seated_reach||(plain||state.sitting.recliner?.9:1.55):plain?2:1.55;
    const [x,y,z]=state.position,away=point=>Math.hypot(point.x-x,point.z+y,z-floorZ(item.floor));
    if(away(home)>=reach)return now;
    const ahead=camera.getWorldDirection(new THREE.Vector3()),wide=Math.hypot(ahead.x,ahead.z)||1;
    const front=((home.x-x)*ahead.x+(home.z+y)*ahead.z)/wide;
    if(front<(before?.3:.35)||front<away(home)/2||!visible(home))return now;
    // The doorway counts only where it is the better aim in both ways, straighter ahead and shorter overall, so the door
    // never comes out worse than by its leaf alone.
    const facing=point=>ahead.dot(point.clone().sub(camera.position).normalize()),better=facing(home)-facing(now);
    if(away(now)<reach&&(better<=0||away(home)-away(now)>=32*better)&&visible(now))return now;
    item.doorway=true;return home;
  }
  // Among the doors, drawers or chairs of one kind of furniture, the one he looks at counts, not the nearest. When two
  // are equally close to his line of sight, the one already named in the prompt stays.
  function pick(found,camera,named){
    // An open doorway is only air: a switch, a tap or a person he looks at more directly goes first.
    const off=entry=>entry.score-entry.distance,door=found[0]?.item?.doorway&&found[0].item;
    if(door){
      const most=Math.min(...found.filter(({item})=>item===door||item?.doorway&&item.pair&&item.pair===door.pair).map(off));
      // What the prompt names already stays until the other is better by 3 degrees: walking past, the names don't flash.
      const angle=miss=>Math.acos(1-Math.max(0,miss)/32),turn=entry=>angle(off(entry)),aside=angle(most),same=named===door||named?.pair&&named.pair===door.pair;
      const kept=entry=>entry.item===named&&(turn(entry)<aside+.05||entry.score<found[0].score+.15);
      const first=entry=>!entry.item?.doorway&&(turn(entry)<aside-(same?.05:0)||kept(entry));
      found=[...found.filter(first),...found.filter(entry=>!first(entry))];
    }
    found=utility.facing(found,named);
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
    if(utility.holds(item)){item.v=0;return item.progress;}
    const gap=item.target-item.progress;
    if(Math.abs(gap)<.001&&Math.abs(item.v||0)<.05){item.v=0;return item.target;}
    const want=clamp(gap*(item.rate||6),-item.top,item.top),most=item.top/.18*dt;
    item.v=(item.v||0)+clamp(want-(item.v||0),-most,most);
    return clamp(item.progress+item.v*dt,0,1);
  }
  const spun=new THREE.Quaternion(),up=new THREE.Vector3(0,1,0);
  // A room's door never closes on somebody in its doorway. Where there is no room to step aside, it waits.
  const roomDoor=item=>(item.kind==="door"||item.kind==="slider")&&!item.subtype&&!item.machine;
  const leaves=item=>item.pair?doorItems.filter(({pair})=>pair===item.pair):[item];
  const inDoorway=(item,family)=>family?.others?.().some(({position,sitting})=>!sitting&&leaves(item).some(leaf=>interactionCollision(position,leaf,0,.24)));
  // Parts that neither turn on a hinge nor slide. Returns whether it has moved this one. "family" are the others at home.
  function moves(item,dt,family){
    if(item.target<item.progress&&roomDoor(item)&&inDoorway(item,family)){family.holds(item);item.v=0;return true;}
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
    if(item.kind==="blind"){
      item.progress=next(item,dt);setBlind(item);
      return true;
    }
    return prayer.moves(item,dt,family)||Boolean(stove?.moves(item,dt))||utility.moves(item,dt);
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
    for(const {node,display} of [...parts.items,...parts.nodes,...here?.items||[],...here?.nodes||[]])if(nodes.has(node)&&!display)set(nodes.get(node),nodes.get(node).userData.room);
  }

  // ---- Seats -------------------------------------------------------------------------------------------------------
  // A chair from under a table can be used only when it is all the way out.
  const framesOf=({seats,items})=>seats.map((seat,i)=>{
    const [dx,dy]=seat.carrier?items.find(item=>item.node===seat.carrier).delta:[0,0];
    const [x,y,z]=seat.position,r=seat.rect;
    return {...seatFrame({...seat,position:[x+dx,y+dy,z],rect:[r[0]+dx,r[1]+dy,r[2]+dx,r[3]+dy]}),id:seat.piece+":"+i};
  });
  const frames=framesOf(parts);
  // The ids of the seats other people of the family sit on, and which of all seats those leave for him.
  const taken=new Set(),apart=(a,b)=>Math.abs(a.position[2]-b.position[2])>1||Math.hypot(a.position[0]-b.position[0],a.position[1]-b.position[1])>=.5;
  const occupied=()=>frames.filter(seat=>taken.has(seat.id));
  const sat=item=>Boolean(item.node)&&item.subtype==="chair"&&occupied().some(seat=>seat.carrier===item.node);
  const still=(node,at)=>{const item=itemOf(node);return Math.abs(item.target-at)<.005&&Math.abs(item.progress-at)<.005;};
  const seats=()=>{
    const others=occupied();
    return frames.filter(seat=>(!seat.carrier||still(seat.carrier,1))&&others.every(other=>other!==seat&&apart(other,seat)));
  };
  const free=seat=>!seat.swing||still(seat.swing,0);
  // While he sits or is about to, the chairs stay where they are. So does one with somebody on it.
  const offered=item=>!(item.pack&&item.subtype==="chair"&&(state.sitting||state.seatApproach))&&!sat(item)&&utility.offered(item)&&prayer.offered(item);

  // A chair at a table: he sits down from its side, turns to the table and moves the chair in; and all of it the
  // other way round before he stands up.
  let turn=0,used=null;
  const feet=new Map(),RING_HEEL=.035;
  const aside=()=>state.sitting?.entry==="side"?state.sitting:null;
  const sitting=()=>{const m=motion();return m.name==="sit"&&m.elapsed<m.actions.get("sit").getClip().duration;};
  function settle(dt){
    followFilm();
    const rolling=[...blinds.keys()].map(node=>itemOf(node)).map(item=>Math.abs(item.v||0)/item.top*.75);
    motor(Math.max(0,recliners.update(dt),utility.update(dt)*.8,...rolling));
    const seat=aside();
    if(!seat){
      // Taken to another place while seated: the chair goes back under its table.
      if(used&&used.target!==1)used.target=0;
      used=null;turn=0;feet.clear();return;
    }
    used=itemOf(seat.carrier);seat.home??={position:seat.position,front:seat.front};
    const {name,elapsed,actions}=motion();
    if(state.seatStandPending){
      if([...feet.values()].every(foot=>foot.t>=1&&!foot.up))used.target=1;
      if(used.progress>.995)turn=Math.max(0,turn-dt/.9);
    }else if(name==="seated"||name==="sit"&&elapsed>.85*actions.get("sit").getClip().duration){
      turn=Math.min(1,turn+dt/.9);if(turn>.65)used.target=used.seated;
    }
    const shift=used.progress-1,moved=p=>[p[0]+used.delta[0]*shift,p[1]+used.delta[1]*shift,p[2]];
    seat.position=moved(seat.home.position);seat.front=moved(seat.home.front);state.position=[...seat.position];
  }
  // He may stand up: the swing has stopped, the recliner is upright, or the chair is out and he has turned back to its side.
  function standsClear(){
    if(!recliners.upright)return false;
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
  const onRing=seat=>Boolean(seat.ring)&&!state.seatStandPending&&turn===1&&Math.abs(used.target-used.progress)<.002;
  // While he turns and the chair moves, his feet take small steps instead of sliding. Changes target (the ankle) and
  // returns the way the foot points.
  function plant(leg,target,dt){
    const yaw=state.avatarYaw,seat=aside();
    if(!seat||sitting()&&!turn){feet.clear();return yaw;}
    if(!feet.has(leg))feet.set(leg,{at:target.clone(),from:target.clone(),yaw,start:yaw,t:1,off:0,due:false});
    const foot=feet.get(leg),other=[...feet].find(([key])=>key!==leg)?.[1],ring=onRing(seat);
    if(ring){
      // Heels on the bar stool's ring, as far apart as they were on the floor.
      const [fx,fy]=seat.forward,apart=clamp((target.x-seat.position[0])*fy+(target.z+seat.position[1])*fx,-.1,.1),along=seat.inset-seat.ring[1]+RING_HEEL;
      target.set(seat.position[0]+fx*along+fy*apart,target.y+seat.ring[0],-(seat.position[1]+fy*along-fx*apart));
    }
    foot.off=target.distanceTo(foot.at);
    const twist=Math.abs(wrap(yaw-foot.yaw)),moving=turn>0&&turn<1||Math.abs(used.target-used.progress)>.002;
    foot.due=foot.t>=1&&(foot.off>(moving?.09:.012)||twist>(moving?.3:.03));
    // The foot on the side he turns to goes first.
    const hip=leg.hip.getWorldPosition(new THREE.Vector3()),way=wrap(seat.yaw-seat.approachYaw)*(state.seatStandPending?-1:1);
    foot.first=((hip.x-state.position[0])*Math.cos(yaw)+(hip.z+state.position[1])*Math.sin(yaw))*way>0;
    if(foot.due&&(!other||other.t>=1)&&(foot.first||!other?.due)){
      foot.from.copy(foot.at);foot.start=foot.yaw;foot.t=0;foot.time=ring||foot.up?.42:.24;foot.up=ring;
    }
    let lift=0;
    if(foot.t<1){
      foot.t=Math.min(1,foot.t+dt/foot.time);const k=smooth(foot.t);
      foot.at.lerpVectors(foot.from,target,k);foot.yaw=foot.start+wrap(yaw-foot.start)*k;lift=(foot.time>.3?.07:.05)*Math.sin(Math.PI*foot.t);
    }
    target.copy(foot.at);target.y+=lift;
    return foot.yaw;
  }

  // Lets a part answer E in its own way; true when it did.
  const use=item=>Boolean(stove?.use(item));

  return {
    // What the chair under him and his feet on its way are doing. Each person has his own: give it back before
    // state.sitting changes, or settle() pushes the last one's chair in.
    get hold(){return {turn,used,feet:new Map(feet)};},
    set hold(own){turn=own?.turn??0;used=own?.used??null;feet.clear();for(const [leg,foot] of own?.feet??[])feet.set(leg,foot);},
    // The family lives in the duplex: its seats only.
    taken,places:()=>here?frames.filter(seat=>!here.frames.includes(seat)):frames,stove,
    prepareItem,show,hide,lit(room){const pack=packs.find(p=>p.name===room);return pack&&!pack.disabled;},
    load,object,covers,aim,pick,next,use,moves,lights,shade,recliners,seats,free,offered,settle,standsClear,facing,footFrame,plant,
    room:item=>item.pack?roomModels.get(item.room):undefined,
    get status(){return {turn,film,utility:utility.status,prayer:prayer.status,stove:stove?.status,nodes:nodes.size,feet:[...feet.values()].map(f=>({t:f.t,off:f.off}))};}};
}
