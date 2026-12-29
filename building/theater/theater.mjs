// Home theater add-on: motorised screen, projector, remotes and movie. See INTEGRATION.md.
// Plan coordinates are metres (x east, y north); heights are above the theater floor.
import * as THREE from "three";
import {RoundedBoxGeometry} from "three/addons/geometries/RoundedBoxGeometry.js";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";

const roomFor=(name,axis,bottom=.75)=>({name,room:"Home theater",elevation:3,ceiling:2.76,
  screen:{x:axis,y:.62,width:3,height:1.6875,bottom},
  housing:{x:axis,y:.63,depth:.16,bottom:2.62,width:3.24},
  projector:{x:axis,y:4.42,width:.40,depth:.32,bottom:2.36,height:.115},
  lens:[axis,4.235,2.42]});
const layoutFor=({name,axis,west,east,sofa,cushion=.545})=>({...roomFor(name,axis),
  table:{x:axis,y:3.32,width:.28,depth:.36,height:.65},
  // Where he stands to take the remote from the table.
  stand:[axis-.17,2.85],
  docks:{
    table:{position:[axis,3.20],height:.65,face:[-1,0]},
    sofa:{position:[(sofa[0]+sofa[2])/2,4.70],height:cushion,face:[1,0],weighted:true},
  },
  // Seats from which he can start the film, and the remote he reaches for. The free hand is the one beside it.
  seats:[
    {name:"west armchair",rect:west,dock:"table"},
    {name:"east armchair",rect:east,dock:"table"},
    {name:"sofa",rect:sofa,dock:"sofa"},
  ],
});
// Seven recliners: the main remote on the furniture's own small table at the west end of the front row, and one more on
// each console between the two seats that share it. He takes the one beside him.
const reclinersFor=(name,axis,{table,console:top=.66})=>{
  const seat=(row,x,y,dock)=>({name:`${row} recliner`,rect:[x,y,x+.9,y+.95],dock});
  const holder=(x,y,height,base)=>({position:[x,y],height,face:[-1,0],base});
  // "rows" are the closed rows as one block each, for the light of the picture. "joint" is where the two blackout blinds meet.
  // The picture hangs 9 cm higher here, so that the headrests in front of him leave all of it free from the back row.
  return {...roomFor(name,axis,.84),table:null,joint:[16.539,2,.27,2.66],rows:[[12.35,2.60,15.05,3.55],[12.00,4.55,15.60,5.50]],stand:[table[0]-.13,2.55],
    docks:{table:holder(...table,[.085,.10]),front:holder(14.15,2.85,top,[.066,.10]),
      west:holder(12.90,4.80,top,[.066,.10]),east:holder(14.70,4.80,top,[.066,.10])},
    seats:[seat("front",12.35,2.60,"table"),seat("front",13.25,2.60,"front"),seat("front",14.15,2.60,"front"),
      seat("back",12.00,4.55,"west"),seat("back",12.90,4.55,"west"),seat("back",13.80,4.55,"east"),seat("back",14.70,4.55,"east")]};
};
export const LAYOUTS={
  recliners:reclinersFor("recliners",13.70,{table:[12.15,2.985,.58]}),
  enlarged:layoutFor({name:"enlarged",axis:13.70,west:[12.70,3.15,13.50,3.95],east:[13.90,3.15,14.70,3.95],
    sofa:[12.60,4.50,14.80,5.40]}),
  // The same places with the lower Indian sofa.
  indian:layoutFor({name:"indian",axis:13.70,west:[12.70,3.15,13.50,3.95],east:[13.90,3.15,14.70,3.95],
    sofa:[12.60,4.50,14.80,5.40],cushion:.459}),
  original:layoutFor({name:"original",axis:14.64,west:[13.70,3.15,14.50,3.95],east:[14.90,3.15,15.70,3.95],
    sofa:[13.67,4.50,15.87,5.40]}),
};

const TRAVEL=1.93,BORDER=.05,REMOTE_LENGTH=.165,DOCK_LIFT=.006+REMOTE_LENGTH/2;
const clamp=THREE.MathUtils.clamp,damp=THREE.MathUtils.damp;
const ease=t=>{t=clamp(t,0,1);return t*t*t*(t*(6*t-15)+10);};
const at=(x,y,z)=>new THREE.Vector3(x,z,-y);
const list=value=>Array.isArray(value)?value:[value];
const turn=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));

// ---------------------------------------------------------------- hardware

// Screen case and projector are matt midnight blue, so that they disappear in the dark room.
const MIDNIGHT=[.0045,.0075,.021],EDGE=[.0075,.011,.026],SCREW=[.055,.057,.065],BLACK=[.018,.018,.02],DARK=[.006,.006,.007],
  LEATHER=[.20,.095,.045],RUBBER=[.055,.056,.06],INK=[.72,.72,.72],AMBER=[.85,.32,.03];

function paint(geometry,colour,roughness,metalness=0){
  const g=geometry.index?geometry.toNonIndexed():geometry;
  for(const name of Object.keys(g.attributes))if(!["position","normal"].includes(name))g.deleteAttribute(name);
  g.morphAttributes={};
  const count=g.attributes.position.count,colours=new Float32Array(count*3),finish=new Float32Array(count*2);
  for(let i=0;i<count;i++){colours.set(colour,i*3);finish.set([roughness,metalness],i*2);}
  g.setAttribute("color",new THREE.BufferAttribute(colours,3));
  g.setAttribute("finish",new THREE.BufferAttribute(finish,2));
  return g;
}
const block=(w,d,h,x,y,z,colour,roughness,metalness=0,radius=0)=>paint(
  (radius?new RoundedBoxGeometry(w,h,d,3,Math.min(radius,w/2.01,h/2.01,d/2.01)):new THREE.BoxGeometry(w,h,d))
    .translate(x,z,-y),colour,roughness,metalness);
const rod=(radius,length,x,y,z,axis,colour,roughness,metalness=0,segments=20,end=radius)=>{
  const g=new THREE.CylinderGeometry(end,radius,length,segments);
  if(axis==="x")g.rotateZ(-Math.PI/2);
  if(axis==="y")g.rotateX(-Math.PI/2);
  return paint(g.translate(x,z,-y),colour,roughness,metalness);
};

function housingParts({screen,housing,ceiling}){
  const {x,y,depth,bottom,width}=housing,top=ceiling-.004,half=depth/2,r=.028,parts=[];
  // Cross-section: square to the ceiling, softly rounded underneath.
  const profile=grow=>{
    const s=new THREE.Shape(),a=half+grow,b=bottom-grow,t=top;
    s.moveTo(-a,t);s.lineTo(-a,b+r);s.quadraticCurveTo(-a,b,-a+r,b);
    s.lineTo(a-r,b);s.quadraticCurveTo(a,b,a,b+r);s.lineTo(a,t);s.closePath();
    return s;
  };
  const extrude=(grow,length,centre,colour,roughness)=>{
    const g=new THREE.ExtrudeGeometry(profile(grow),{depth:length,bevelEnabled:false,curveSegments:8});
    return paint(g.translate(0,0,-length/2).rotateY(Math.PI/2).translate(centre,0,-y),colour,roughness);
  };
  parts.push(extrude(0,width-.024,x,MIDNIGHT,.86));
  for(const side of [-1,1]){
    const cap=x+side*(width/2-.006);
    parts.push(extrude(.003,.012,cap,EDGE,.8));
    for(const offset of [-.045,.045])
      parts.push(rod(.0045,.002,cap+side*.0065,y+offset,(top+bottom)/2+.01,"x",SCREW,.5,.8,10));
  }
  parts.push(block(width-.03,depth-.02,.006,x,y,ceiling-.003,DARK,.9));
  parts.push(block(width-.05,.036,.003,x,screen.y,bottom-.0005,DARK,.95));
  parts.push(block(.034,.003,.016,x+width/2-.20,y+half+.001,bottom+.055,[.03,.004,.006],.12,0,.001));
  for(const offset of [-.9,0,.9])parts.push(block(.0015,.0012,.10,x+offset,y+half,bottom+.075,DARK,.9));
  return parts;
}

function barParts({screen}){
  const w=screen.width+BORDER*2+.03,parts=[block(w,.026,.034,0,0,0,[.035,.035,.038],.42,.55,.011)];
  for(const side of [-1,1])parts.push(block(.014,.030,.038,side*(w/2+.004),0,0,BLACK,.6,0,.006));
  parts.push(block(w-.03,.004,.003,0,.0125,.004,[.16,.16,.17],.3,.9));
  return parts;
}

function projectorParts({projector:p,lens,ceiling}){
  const {x,y,width:w,depth:d,bottom,height:h}=p,top=bottom+h,mid=bottom+h/2,front=y-d/2,parts=[];
  parts.push(block(w,d,h,x,y,mid,MIDNIGHT,.86,0,.022));
  parts.push(block(w+.0008,d+.0008,.0022,x,y,mid+.012,DARK,.9,0,.001));
  parts.push(block(w-.05,.006,h-.036,x,front-.0005,mid,BLACK,.28,0,.003));
  // Lens barrel, rings and focus knurl.
  parts.push(rod(.047,.020,x,front-.004,lens[2],"y",[.05,.05,.055],.38,.5,40));
  parts.push(rod(.041,.022,x,front-.012,lens[2],"y",BLACK,.5,.2,40));
  for(let i=0;i<36;i++){
    const a=i/36*Math.PI*2;
    parts.push(block(.0022,.008,.0022,x+Math.cos(a)*.0413,front-.014,lens[2]+Math.sin(a)*.0413,[.07,.07,.075],.6));
  }
  parts.push(paint(new THREE.TorusGeometry(.036,.0035,10,44).translate(x,lens[2],-(front-.023)),[.10,.10,.105],.3,.7));
  parts.push(rod(.034,.004,x,front-.019,lens[2],"y",[.004,.006,.012],.05,0,40));
  // Receiver window and status strip on the front.
  parts.push(block(.030,.003,.012,x-.125,front-.004,mid-.022,[.035,.004,.007],.1,0,.001));
  // Vent slots: both sides and the back.
  for(let i=0;i<11;i++)for(const side of [-1,1])
    parts.push(block(.003,.0075,.060,x+side*(w/2),y-.105+i*.021,mid-.002,DARK,.95));
  for(let i=0;i<9;i++)parts.push(block(.011,.003,.046,x-.15+i*.0225,y+d/2,mid,DARK,.95));
  parts.push(block(.09,.003,.030,x+.115,y+d/2,mid,[.05,.05,.055],.6,0,.001));
  for(const [i,colour] of [[0,SCREW],[1,SCREW],[2,DARK]])
    parts.push(block(.014,.004,.007,x+.09+i*.026,y+d/2+.001,mid,colour,.35,i<2?.8:0));
  // Underside. Ceiling mounting turns the projector over, so its key panel faces down.
  parts.push(block(.12,.075,.0016,x-.09,y+.075,bottom-.0002,EDGE,.7,0,.0007));
  for(const [i,j] of [[0,1],[0,-1],[-1,0],[1,0],[0,0]])
    parts.push(rod(i||j?.0052:.0065,.003,x-.108+i*.019,y+.075+j*.019,bottom-.0014,"z",i||j?[.030,.032,.040]:SCREW,.6,0,18));
  parts.push(rod(.0068,.003,x-.054,y+.075,bottom-.0014,"z",[.26,.10,.012],.6,0,20));
  parts.push(block(.085,.018,.0012,x+.10,y+.105,bottom-.0004,[.022,.024,.032],.6,.2,.0005));
  parts.push(block(.17,.0016,.0012,x+.06,y-.03,bottom-.0002,DARK,.9));
  // Mount: plate, four arms, pole, tilt joint and ceiling canopy.
  parts.push(block(.11,.11,.007,x,y+.03,top+.016,BLACK,.45,.6,.003));
  for(const [i,j] of [[-1,-1],[-1,1],[1,-1],[1,1]]){
    const angle=Math.atan2(i,j),arm=new THREE.BoxGeometry(.018,.005,.135).translate(0,0,.0675).rotateY(angle)
      .translate(x+i*.03,top+.015,-(y+.03)+j*.03);
    parts.push(paint(arm,BLACK,.45,.6));
    parts.push(rod(.007,.017,x+i*.03+Math.sin(angle)*.125,y+.03-(j*.03+Math.cos(angle)*.125),top+.008,"z",SCREW,.5,.8,12));
  }
  parts.push(rod(.026,.036,x,y+.03,top+.034,"x",BLACK,.4,.6,24));
  parts.push(rod(.019,ceiling-top-.045,x,y+.03,(ceiling+top+.045)/2,"z",MIDNIGHT,.86,0,24));
  parts.push(rod(.068,.016,x,y+.03,ceiling-.008,"z",MIDNIGHT,.86,0,40));
  const cable=new THREE.CatmullRomCurve3([at(x+.142,y+d/2+.002,mid),at(x+.150,y+d/2+.05,mid+.005),
    at(x+.120,y+d/2+.065,top+.05),at(x+.055,y+.10,ceiling-.075),at(x+.035,y+.05,ceiling-.012)]);
  parts.push(paint(new THREE.TubeGeometry(cable,28,.0036,8),BLACK,.6));
  return parts;
}

// Remote: +Z is the nose that points at the screen, +Y the button face.
const REMOTE_BUTTON=new THREE.Vector3(0,.0098,.015);
function remoteParts(){
  const b=(w,h,l,x,y,z,colour,roughness,metalness=0,radius=0)=>
    paint((radius?new RoundedBoxGeometry(w,h,l,3,Math.min(radius,w/2.01,h/2.01,l/2.01)):new THREE.BoxGeometry(w,h,l))
      .translate(x,y,z),colour,roughness,metalness);
  const key=(r,h,x,z,colour,roughness=.5,metalness=0)=>
    paint(new THREE.CylinderGeometry(r*.94,r,h,26).translate(x,.0078+h/2,z),colour,roughness,metalness);
  const L=REMOTE_LENGTH,parts=[b(.042,.0155,L,0,0,0,[.030,.031,.035],.44,.1,.0065)];
  parts.push(b(.0424,.0014,L-.012,0,-.0012,0,[.24,.24,.25],.35,.8,.0006));
  parts.push(b(.026,.0075,.004,0,.0005,L/2-.0012,[.05,.005,.009],.08,0,.0015));
  parts.push(b(.0372,.0012,L-.012,0,.0074,0,[.018,.019,.022],.32,0,.0005));
  // Main power and play key with its amber ring and symbol.
  const z=REMOTE_BUTTON.z;
  parts.push(paint(new THREE.TorusGeometry(.0088,.0009,8,40).rotateX(Math.PI/2).translate(0,.0084,z),AMBER,.4));
  parts.push(key(.0078,.0016,0,z,[.085,.086,.092],.45));
  parts.push(paint(new THREE.TorusGeometry(.0030,.00042,6,22,Math.PI*1.62).rotateZ(Math.PI*.69).rotateX(Math.PI/2)
    .translate(0,.0096,z),INK,.5));
  parts.push(b(.0008,.0006,.0032,0,.0096,z+.0026,INK,.5));
  // Direction ring ahead of it, then source and mute.
  parts.push(paint(new THREE.TorusGeometry(.0100,.0020,8,36).rotateX(Math.PI/2).scale(1,.6,1).translate(0,.0084,z+.028),RUBBER,.5));
  parts.push(key(.0046,.0014,0,z+.028,RUBBER));
  for(const x of [-.0108,.0108])parts.push(key(.0038,.0013,x,z+.047,x<0?[.36,.05,.035]:RUBBER));
  // Behind it: volume and chapter rockers, then a numeric block.
  for(const x of [-.0105,.0105]){
    parts.push(b(.0088,.0022,.0230,x,.0084,z-.026,RUBBER,.5,0,.001));
    parts.push(b(.0036,.0005,.0007,x,.0097,z-.019,INK,.5));parts.push(b(.0036,.0005,.0007,x,.0097,z-.033,INK,.5));
  }
  parts.push(b(.0007,.0005,.0036,.0105,.0097,z-.019,INK,.5));
  for(let row=0;row<3;row++)for(let column=-1;column<2;column++)
    parts.push(b(.0082,.0016,.0056,column*.0112,.0084,z-.0475-row*.0092,RUBBER,.55,0,.0007));
  return parts;
}

// A holder that only stands on something has a heavier base under it.
const baseOf=dock=>dock.base||(dock.weighted?[.115,.10]:null),standOf=dock=>baseOf(dock)?.004:0;
function dockParts(dock){
  // Built around the remote's centre line: open leather sleeve, a little larger than the remote.
  const [x,y]=dock.position,z=dock.height+standOf(dock),inner=[.0195,.0475],wall=.0032,h=.052,parts=[];
  const [ix,iy]=inner;
  parts.push(block(ix+wall*2,iy+wall*2,.004,x,y,z+.002,LEATHER,.66,0,.0015));
  for(const side of [-1,1]){
    parts.push(block(wall,iy+wall*2,h,x+side*(ix/2+wall/2),y,z+h/2,LEATHER,.62,0,.0015));
    parts.push(block(ix+wall,wall,h,x,y+side*(iy/2+wall/2),z+h/2,LEATHER,.62,0,.0015));
    parts.push(block(.0008,iy-.004,.0008,x+side*(ix/2+wall+.0002),y,z+h-.005,[.55,.42,.28],.7));
  }
  const base=baseOf(dock);if(base)parts.push(block(...base,.007,x,y,dock.height+.002,LEATHER,.7,0,.003));
  return parts;
}

function tableParts({table:t}){
  const parts=[rod(.0125,t.height-.03,t.x,t.y+.03,(t.height-.02)/2+.004,"z",BLACK,.4,.7,24)];
  parts.push(block(.22,.28,.010,t.x,t.y+.01,.005,BLACK,.42,.7,.004));
  parts.push(rod(.030,.006,t.x,t.y+.03,.013,"z",BLACK,.4,.7,28));
  parts.push(block(.12,.18,.005,t.x,t.y,t.height-.0245,BLACK,.45,.7,.002));
  return parts;
}

function buildHardware(layout,propMaterial,woodMaterial){
  const group=new THREE.Group();group.name="Home theater add-on";group.position.y=layout.elevation;
  const solid=(name,parts,material=propMaterial)=>{
    const mesh=new THREE.Mesh(mergeGeometries(parts),material);
    for(const part of parts)part.dispose();
    mesh.name=name;return mesh;
  };
  const {screen,housing,projector,table,lens,ceiling}=layout;
  const add=(mesh,parent=group)=>{parent.add(mesh);return mesh;};
  add(solid("Theater screen housing",housingParts(layout)));
  add(solid("Theater projector",projectorParts(layout)));
  // A slim strip behind the joint of the two blinds: without it the sky shows as a white line during the film.
  if(layout.joint){
    const [x,y,bottom,top]=layout.joint;
    add(solid("Theater blind joint",[block(.008,.036,top-bottom,x,y,(bottom+top)/2,DARK,.9)]));
  }
  for(const [name,dock] of Object.entries(layout.docks))add(solid("Theater remote holder "+name,dockParts(dock)));
  if(table){
    add(solid("Theater remote table frame",tableParts(layout)));
    const top=new RoundedBoxGeometry(table.width,.022,table.depth,4,.007);
    // Wood maps repeat in metres, so give the top metre-sized coordinates.
    const uv=top.attributes.uv,position=top.attributes.position;
    for(let i=0;i<uv.count;i++)uv.setXY(i,position.getX(i)+.31,position.getZ(i)+.17+position.getY(i));
    const wood=add(new THREE.Mesh(top,woodMaterial));
    wood.name="Theater remote table top";wood.position.copy(at(table.x,table.y,table.height-.011));
  }

  const lift=add(new THREE.Group());
  const bar=add(solid("Theater screen bar",barParts(layout)),lift);
  bar.position.copy(at(screen.x,screen.y,screen.bottom-BORDER-.031));
  const fabricHeight=housing.bottom+.04-(screen.bottom-BORDER),
    fabricGeometry=new THREE.PlaneGeometry(screen.width+BORDER*2,fabricHeight,1,30).rotateY(Math.PI);
  const fabric=add(new THREE.Mesh(fabricGeometry),lift);
  fabric.name="Theater screen fabric";
  fabric.position.copy(at(screen.x,screen.y,screen.bottom-BORDER+fabricHeight/2));

  const remotes={},light=(radius,colour)=>new THREE.Mesh(new THREE.SphereGeometry(radius,10,8),
    new THREE.MeshBasicMaterial({color:colour}));
  const remoteMesh=solid("Theater remote",remoteParts());
  for(const name of Object.keys(layout.docks)){
    const remote=new THREE.Group();remote.name="Theater remote "+name;
    remote.add(new THREE.Mesh(remoteMesh.geometry,propMaterial));
    const led=light(.0011,"#3a0a06");led.position.set(0,.0082,.071);remote.add(led);
    remote.userData.led=led;add(remote);remotes[name]=remote;
  }
  const screenLed=light(.0022,"#061a08"),projectorLed=light(.0024,"#3a0a06");
  screenLed.position.copy(at(housing.x+housing.width/2-.165,housing.y+housing.depth/2+.0015,housing.bottom+.055));
  projectorLed.position.copy(at(projector.x+.135,projector.y-projector.depth/2-.004,projector.bottom+projector.height/2-.022));
  add(screenLed);add(projectorLed);

  // Soft contact shadows under the table and the holders that stand on something.
  const canvas=document.createElement("canvas");canvas.width=canvas.height=64;
  const pen=canvas.getContext("2d"),gradient=pen.createRadialGradient(32,32,2,32,32,32);
  gradient.addColorStop(0,"rgba(0,0,0,.62)");gradient.addColorStop(.55,"rgba(0,0,0,.30)");gradient.addColorStop(1,"rgba(0,0,0,0)");
  pen.fillStyle=gradient;pen.fillRect(0,0,64,64);
  const shadowMaterial=new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(canvas),transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  const shadow=(w,d,x,y,z)=>{
    const mesh=add(new THREE.Mesh(new THREE.PlaneGeometry(w,d).rotateX(-Math.PI/2),shadowMaterial));
    mesh.position.copy(at(x,y,z));mesh.name="Theater contact shadow";
  };
  if(table)shadow(.42,.48,table.x,table.y+.01,.004);
  for(const dock of Object.values(layout.docks))if(baseOf(dock)){const [w,d]=baseOf(dock);shadow(w+.085,d+.08,...dock.position,dock.height+.002);}

  // Invisible stand-ins keep the camera and jumps out of the new parts.
  const proxyMaterial=new THREE.MeshBasicMaterial({side:THREE.DoubleSide});
  const proxy=(w,d,h,x,y,z,parent=group)=>{
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),proxyMaterial);
    mesh.position.copy(at(x,y,z));mesh.visible=false;mesh.name="Theater camera guard";parent.add(mesh);return mesh;
  };
  const proxies=[proxy(housing.width,housing.depth,ceiling-housing.bottom,housing.x,housing.y,(ceiling+housing.bottom)/2),
    proxy(projector.width,projector.depth,projector.height,projector.x,projector.y,projector.bottom+projector.height/2),
    proxy(screen.width+BORDER*2,.03,fabricHeight,screen.x,screen.y,screen.bottom-BORDER+fabricHeight/2,lift)];
  return {group,lift,bar,fabric,fabricHeight,remotes,screenLed,projectorLed,proxies,lens:at(...lens).add(group.position)};
}

// ---------------------------------------------------------------- picture, beam and room light

const PICTURE=`
uniform sampler2D tMovie,tCard;uniform float cardMix;
vec3 screenLinear(vec3 c){return mix(pow((c+.055)/1.055,vec3(2.4)),c/12.92,vec3(lessThanEqual(c,vec3(.04045))));}
vec3 picture(vec2 p){return screenLinear(mix(texture2D(tMovie,p).rgb,texture2D(tCard,p).rgb,cardMix));}
`;
const QUAD="varying vec2 p;void main(){p=uv;gl_Position=vec4(position.xy,0.,1.);}";
const LIGHT_KEY="|theater-light-v2-";

function createLight({layout,hardware,renderer,scene,rect}){
  const {screen,elevation}=layout,W=screen.width,H=screen.height,seats=(layout.rows||layout.seats.map(s=>s.rect)).map(r=>new THREE.Vector4(...r));
  const pixel=(...rgba)=>{const t=new THREE.DataTexture(new Uint8Array(rgba),1,1);t.needsUpdate=true;return t;};
  const black=pixel(0,0,0,255),target=(w,h)=>new THREE.WebGLRenderTarget(w,h,{type:THREE.HalfFloatType,depthBuffer:false});
  const blur=target(32,18),zones=target(2,2);
  const mask=new THREE.WebGLRenderTarget(720,405,{type:THREE.HalfFloatType,depthBuffer:true,samples:4});
  const U={
    lamp:{value:0},view:{value:1},tMovie:{value:black},tCard:{value:black},cardMix:{value:1},paused:{value:0},
    tBlur:{value:blur.texture},tZones:{value:zones.texture},tMask:{value:mask.texture},ambient:{value:new THREE.Color()},
    lens:{value:hardware.lens.clone()},room:{value:new THREE.Vector4(...rect)},levels:{value:new THREE.Vector2(elevation-.1,elevation+layout.ceiling+.05)},
    screen:{value:new THREE.Vector4(screen.x,screen.bottom+elevation,-screen.y,0)},size:{value:new THREE.Vector2(W,H)},
    seats:{value:seats},slot:{value:elevation+layout.housing.bottom+.002},dimmed:{value:1},sway:{value:0},clock:{value:0},
    fabric:{value:new THREE.Vector2(W+BORDER*2,hardware.fabricHeight)},border:{value:BORDER},
  };
  const pick=(...names)=>Object.fromEntries(names.map(name=>[name,U[name]]));

  hardware.fabric.material=new THREE.ShaderMaterial({side:THREE.DoubleSide,
    uniforms:pick("lamp","view","tMovie","tCard","cardMix","paused","tMask","ambient","size","fabric","border","slot","sway"),
    vertexShader:`varying vec2 p;varying float height;uniform float sway;uniform vec2 fabric;
      void main(){p=uv;vec3 q=position;float down=1.-uv.y;
        q.z-=sway*down*down*(1.+.25*sin(uv.x*3.1));
        vec4 world=modelMatrix*vec4(q,1.);height=world.y;gl_Position=projectionMatrix*viewMatrix*world;}`,
    fragmentShader:`varying vec2 p;varying float height;
      uniform float lamp,view,paused,border,slot;uniform vec2 size,fabric;uniform vec3 ambient;uniform sampler2D tMask;
      ${PICTURE}
      float box(vec2 q,vec2 half2,float r){vec2 d=abs(q)-half2+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
      void main(){
        if(height>slot)discard;
        vec2 metres=p*fabric-border,image=metres/size,soft=fwidth(image)*.75;
        vec2 inside=smoothstep(-soft,soft,image)*(1.-smoothstep(1.-soft,1.+soft,image));
        float white=inside.x*inside.y;
        float weave=.985+.015*sin(metres.x*2400.)*sin(metres.y*2400.)*(1.-smoothstep(.0004,.0011,fwidth(metres.x)));
        float shade=1.-.45*exp(-max(0.,slot-height)*14.);
        float lit=lamp*white*view;
        vec3 cloth=ambient*mix(.012,.82,white)*weave*shade*mix(1.,.28,lit);
        if(!gl_FrontFacing){cloth=ambient*.012;lit=0.;}
        gl_FragColor=vec4(cloth,1.);
        #ifdef TONE_MAPPING
          gl_FragColor.rgb=toneMapping(gl_FragColor.rgb);
        #endif
        if(lit>0.){
          vec2 q=clamp(image,0.,1.);
          vec3 light=picture(q)*mix(1.,.45,paused);
          vec2 c=(q-.5)*size;float r=length(c),aa=fwidth(r);
          float disc=(1.-smoothstep(.17-aa,.17+aa,r))*paused;
          float bars=1.-smoothstep(-aa,aa,box(vec2(abs(c.x)-.042,c.y),vec2(.021,.075),.008));
          light=mix(light,vec3(.02),disc*.55);light=mix(light,vec3(.85),bars*paused);
          gl_FragColor.rgb+=light*lit*(1.-texture2D(tMask,q).r);
        }
        #include <colorspace_fragment>
      }`});

  // Beam: a pyramid from the lens to the picture's four corners, integrated along each view ray.
  const base=-screen.y-.012,L=hardware.lens,depth=base-L.z,full=-screen.y-L.z;
  const corner=(x,y)=>{const k=depth/full;return [L.x+(x-L.x)*k,L.y+(y-L.y)*k,base];};
  const low=screen.bottom+elevation,west=screen.x-W/2,east=screen.x+W/2;
  const points=[L.toArray(),corner(west,low),corner(east,low),corner(east,low+H),corner(west,low+H)].flat();
  const beamGeometry=new THREE.BufferGeometry();
  beamGeometry.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  beamGeometry.setIndex([0,2,1, 0,3,2, 0,4,3, 0,1,4, 1,3,4, 1,2,3]);
  const effect=(uniforms,vertexShader,fragmentShader,side=THREE.FrontSide)=>new THREE.ShaderMaterial({uniforms,vertexShader,fragmentShader,
    side,transparent:true,depthWrite:false,toneMapped:false,blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,
    blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor});
  // The mesh draws the far faces, so whatever stands in the beam hides them. SOLID repeats the sum on his own surface and stops there.
  const beamUniforms=pick("lamp","view","tZones","tMask","lens","screen","size","clock","paused"),haze=`varying vec3 world;
      uniform float lamp,view,clock,paused;uniform sampler2D tZones,tMask;
      uniform vec3 lens;uniform vec4 screen;uniform vec2 size;
      void clipTo(float a,float b,inout float t0,inout float t1){
        if(b>1e-5)t0=max(t0,-a/b);else if(b<-1e-5)t1=min(t1,-a/b);else if(a<0.)t1=-1.;}
      void main(){
        if(lamp*view<=0.)discard;
        vec3 c=cameraPosition,d=normalize(world-c),o=c-lens;
        float surface=length(world-c),t0=0.,t1=1e3,throwLength=screen.z-lens.z;
        float s0=o.z/throwLength,sd=d.z/throwLength,half1=size.x*.5,down=screen.y-lens.y,up=screen.y+size.y-lens.y;
        clipTo(half1*s0-o.x,half1*sd-d.x,t0,t1);clipTo(half1*s0+o.x,half1*sd+d.x,t0,t1);
        clipTo(o.y-down*s0,d.y-down*sd,t0,t1);clipTo(up*s0-o.y,up*sd-d.y,t0,t1);
        clipTo(.996-s0,-sd,t0,t1);
        if(t1<=t0)discard;
        // Even haze along the whole throw. Both haze and beam fade where the view ends on the picture, so its colours stay true.
        float onPicture=smoothstep(.8,.985,(o.z+d.z*t1)/throwLength),haze=6.*(1.-onPicture);
        float share=1.;
        #ifdef SOLID
          // Where the far face passes through him, each layer takes its own share of the pixel.
          if(surface<=t0)discard;
          share=clamp(.5+(t1-surface)/max(1e-6,length(vec2(dFdx(t1-surface),dFdy(t1-surface)))),0.,1.);
          if(share<=0.)discard;
          t1=min(t1,surface);
        #endif
        float b=-dot(o,d),h=max(.06,length(o+b*d)),a0=atan((t0-b)/h),a1=atan((t1-b)/h);
        float jitter=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
        float sum=0.;
        const int N=7;
        for(int i=0;i<N;i++){
          float t=b+h*tan(mix(a0,a1,(float(i)+jitter)/float(N)));
          vec3 q=o+d*t;float s=q.z/throwLength;
          vec2 uv=vec2(.5-q.x/(s*size.x),(q.y/s-down)/size.y);
          vec2 edge=smoothstep(vec2(0.),vec2(.035),uv)*smoothstep(vec2(0.),vec2(.035),1.-uv);
          float clear=step(s,texture2D(tMask,uv).g+.01);
          float forward=.5-.5*dot(normalize(q),d);
          float phase=.30+1.15*forward*forward;
          vec3 g=lens+q;float dust=.86+.14*sin(g.x*9.+clock*.21+sin(g.y*7.-clock*.17)*1.7)*sin(g.y*11.+g.z*6.-clock*.13);
          sum+=edge.x*edge.y*clear*phase*dust*(1.+haze*s*s);
        }
        // One pale colour for the whole beam, following the film's brightness: the picture itself belongs on the screen only.
        vec3 mean=sqrt(texture2D(tZones,vec2(.5)).rgb);
        vec3 light=(mix(vec3(dot(mean,vec3(.2126,.7152,.0722))),mean,.25)+.045)*sum/float(N)*(a1-a0)/h*throwLength*throwLength*.014*(1.-.8*onPicture);
        light=light/(1.+max(light.r,max(light.g,light.b))/.13);
        gl_FragColor=vec4(light*share*lamp*mix(1.,.6,paused),1.);
      }`;
  const beam=new THREE.Mesh(beamGeometry,effect(beamUniforms,
    `varying vec3 world;void main(){world=position;gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);}`,haze,THREE.BackSide));
  beam.name="Theater projector beam";beam.frustumCulled=false;beam.renderOrder=5;
  const veilMaterial=effect(beamUniforms,`varying vec3 world;
      #include <common>
      #include <skinning_pars_vertex>
      void main(){
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        world=(modelMatrix*vec4(transformed,1.)).xyz;
        #include <project_vertex>
      }`,haze,THREE.DoubleSide);
  Object.assign(veilMaterial,{defines:{SOLID:""},forceSinglePass:true,polygonOffset:true,polygonOffsetFactor:0,polygonOffsetUnits:-16});
  const veils=[];
  // "owner" is the person it belongs to: any object with inBeam, the body's place, set by reach().
  function veil(source,shown,owner,geometry=source.geometry){
    const mesh=source.isSkinnedMesh?twin(source,veilMaterial,geometry):new THREE.Mesh(geometry,veilMaterial);
    mesh.matrixWorld=source.matrixWorld;mesh.matrixAutoUpdate=mesh.matrixWorldAutoUpdate=mesh.frustumCulled=mesh.visible=false;
    mesh.name="Theater beam in front of "+(source.name||"him");mesh.renderOrder=5;effects.add(mesh);veils.push({mesh,shown,owner});
  }
  // Only while somebody can reach into the beam: x and z of the body, y of the top of the head.
  function reach(places){
    for(const [owner,p] of places)owner.inBeam=reaches(p);
    for(const {mesh,shown,owner} of veils)mesh.visible=owner.inBeam&&shown();
  }
  function reaches(p){
    const s=(p.z-L.z+.7)/full;
    return p.z>L.z-.7&&p.z<base+.7&&Math.abs(p.x-L.x)<W/2*clamp(s,0,1)+.8&&p.y>L.y+(low-L.y)*clamp(s,0,1)-.1;
  }
  const haloMaterial=effect(pick("lamp","view","tZones","lens"),
    `varying vec2 p;varying float toward;uniform vec3 lens;void main(){
      p=position.xy;vec3 e=normalize(cameraPosition-lens);toward=clamp(e.z*1.25,0.,1.);
      vec4 m=viewMatrix*vec4(lens+e*.03,1.);m.xy+=position.xy*(.05+.11*toward);gl_Position=projectionMatrix*m;}`,
    `varying vec2 p;varying float toward;uniform float lamp,view;uniform sampler2D tZones;void main(){
      float r=length(p);if(r>1.||lamp*view<=0.)discard;
      vec3 c=sqrt(texture2D(tZones,vec2(.5)).rgb)+.12;
      float glow=pow(1.-r,3.)*.55+exp(-r*r*90.)*.9;
      gl_FragColor=vec4(c*glow*toward*lamp*view*1.15,1.);}`);
  const halo=new THREE.Mesh(new THREE.PlaneGeometry(2,2),haloMaterial);
  halo.name="Theater lens glow";halo.frustumCulled=false;halo.renderOrder=6;
  const hot=new THREE.Mesh(new THREE.CircleGeometry(.031,40),effect(pick("lamp","view","tZones"),
    `varying vec2 p;void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    `varying vec2 p;uniform float lamp,view;uniform sampler2D tZones;void main(){
      float r=length(p);vec3 c=sqrt(texture2D(tZones,vec2(.5)).rgb)*.8+.25;
      gl_FragColor=vec4(c*(.35+1.1*exp(-r*r*3.))*lamp*view,1.);}`));
  hot.name="Theater lens light";
  hot.position.copy(L).add(new THREE.Vector3(0,0,.0035));
  const effects=new THREE.Group();effects.name="Theater projection light";effects.add(beam,halo,hot);effects.visible=false;

  // His outline as the lens sees him: r = blocked, g = how far along the throw he stands.
  const maskScene=new THREE.Scene(),lensCamera=new THREE.PerspectiveCamera();
  lensCamera.position.copy(L);lensCamera.rotation.y=Math.PI;lensCamera.updateMatrixWorld(true);
  const near=.25,scale=near/full;
  lensCamera.projectionMatrix.makePerspective(-W/2*scale,W/2*scale,(low+H-L.y)*scale,(low-L.y)*scale,near,full);
  lensCamera.projectionMatrixInverse.copy(lensCamera.projectionMatrix).invert();
  const maskMaterial=new THREE.ShaderMaterial({side:THREE.DoubleSide,uniforms:{full:{value:full}},
    vertexShader:`varying float s;uniform float full;
      #include <common>
      #include <skinning_pars_vertex>
      void main(){
        #include <skinbase_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vec4 m=modelViewMatrix*vec4(transformed,1.);s=-m.z/full;gl_Position=projectionMatrix*m;}`,
    fragmentShader:"varying float s;void main(){gl_FragColor=vec4(1.,s,0.,1.);}"});
  const ghosts=[];
  function castFrom(meshes,owner){
    for(const source of meshes){
      const ghost=twin(source,maskMaterial);ghosts.push({ghost,owner});maskScene.add(ghost);
    }
  }
  const quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2)),quadScene=new THREE.Scene(),quadCamera=new THREE.OrthographicCamera(-1,1,1,-1,0,1);
  quadScene.add(quad);
  function draw(world,view,output,clear){
    const previous=renderer.getRenderTarget(),auto=renderer.autoClear;
    renderer.autoClear=clear;renderer.setRenderTarget(output);renderer.render(world,view);
    renderer.setRenderTarget(previous);renderer.autoClear=auto;
  }
  const pass=(material,output,clear=true)=>{quad.material=material;draw(quadScene,quadCamera,output,clear);};
  const blurMaterial=new THREE.ShaderMaterial({uniforms:{...pick("tMovie","tCard","cardMix"),keep:{value:0}},vertexShader:QUAD,
    fragmentShader:`varying vec2 p;uniform float keep;${PICTURE}void main(){gl_FragColor=vec4(picture(p),1.-keep);}`,
    transparent:true,depthTest:false,depthWrite:false,toneMapped:false});
  const zoneMaterial=new THREE.ShaderMaterial({uniforms:pick("tBlur"),vertexShader:QUAD,depthTest:false,depthWrite:false,toneMapped:false,
    fragmentShader:`varying vec2 p;uniform sampler2D tBlur;void main(){vec3 c=vec3(0.);
      for(int i=0;i<4;i++)for(int j=0;j<4;j++)c+=texture2D(tBlur,p+(vec2(float(i),float(j))-1.5)*.125).rgb;
      gl_FragColor=vec4(c/16.,1.);}`});
  const clearColour=new THREE.Color();
  let shadowed=true;
  // "casting": the people who stand in the room now.
  function shadow(casting){
    const on=casting.length>0;if(!on&&!shadowed)return;
    renderer.getClearColor(clearColour);const alpha=renderer.getClearAlpha();
    renderer.setClearColor(0x00ff00,1);
    for(const {ghost,owner} of ghosts)ghost.visible=casting.includes(owner);
    draw(maskScene,lensCamera,mask,true);
    renderer.setClearColor(clearColour,alpha);shadowed=on;
  }

  const GLOW=`
varying vec3 vTheater;
uniform sampler2D tZones,tBlur;uniform float lamp,view;uniform vec4 room,screen;uniform vec2 levels,size;uniform vec4 seats[${seats.length}];
float theaterBlocked(vec3 p,vec3 aim){
  float open=1.;vec3 d=aim-p;
  for(int i=0;i<${seats.length};i++){
    vec4 s=seats[i];
    if(p.x>s.x-.03&&p.x<s.z+.03&&-p.z>s.y-.03&&-p.z<s.w+.03)continue;
    vec3 a=(vec3(s.x+.08,levels.x+.1,-s.w+.08)-p)/d,b=(vec3(s.z-.08,levels.x+.72,-s.y-.08)-p)/d,n=min(a,b),f=max(a,b);
    float t0=max(max(n.x,n.y),max(n.z,0.)),t1=min(min(f.x,f.y),min(f.z,1.));
    open*=1.-.7*smoothstep(0.,.9,(t1-t0)*length(d));
  }
  return open;
}
void theaterLight(vec3 n,vec3 toEye,float rough,inout vec3 diffuse,inout vec3 shine){
  vec3 p=vTheater;
  if(lamp*view<=0.||p.x<room.x-.06||p.x>room.z+.06||-p.z<room.y-.06||-p.z>room.w+.06||p.y<levels.x||p.y>levels.y)return;
  vec3 mean=vec3(0.),sum=vec3(0.);float area=size.x*size.y*.25;
  for(int i=0;i<4;i++){
    vec2 q=vec2(i==0||i==2?.25:.75,i<2?.25:.75);vec3 c=texture2D(tZones,q).rgb;mean+=c*.25;
    vec3 d=vec3(screen.x+size.x*(.5-q.x),screen.y+size.y*q.y,screen.z)-p;float r2=dot(d,d);vec3 l=d/sqrt(r2);
    sum+=c*max(dot(n,l)*.85+.15,0.)*max(l.z,0.)*area/(3.14159*r2+area);
  }
  vec3 centre=vec3(screen.x,screen.y+size.y*.5,screen.z);
  // The ceiling stays dark: no picture in its gloss and hardly any light. Low at the front, light from carpet and seats fills in.
  // Bright scenes count for less, as they do for the eye, so that the room always stays darker than with its lamps on.
  float under=smoothstep(.4,.8,-n.y),calm=1./(1.+4.*dot(mean,vec3(.2126,.7152,.0722))),
    fill=.035+2.1*calm*exp(-.5*length(p-vec3(screen.x,levels.x+.5,screen.z-.8)))*(.8+.2*n.y);
  diffuse+=(sum*theaterBlocked(p+n*.02,centre)*14.*calm+mean*fill)*3.14159*lamp*view*(1.-.9*under);
  vec3 r=reflect(-toEye,n);
  if(r.z>.02&&p.z<screen.z-.01&&under<1.){
    float t=(screen.z-p.z)/r.z;vec3 q=p+r*t;
    vec2 uv=vec2(.5-(q.x-screen.x)/size.x,(q.y-screen.y)/size.y);
    vec2 w=max(vec2(.015),rough*rough*t*1.1/size);
    vec2 e=smoothstep(-w,w,uv)*smoothstep(-w,w,1.-uv)/max(vec2(1.),w*1.6);
    shine+=texture2D(tBlur,clamp(uv,.02,.98)).rgb*e.x*e.y*lamp*view*(1.-under);
  }
}
`;
  const BODY=`
uniform sampler2D tMask;uniform vec3 lens;${PICTURE}
vec3 theaterBeam(vec3 n){
  vec3 ray=vTheater-lens;float s=ray.z/(screen.z-lens.z);
  if(lamp*view<=0.||s<.03||s>.99)return vec3(0.);
  vec3 q=ray/s;vec2 uv=vec2(.5-q.x/size.x,(q.y+lens.y-screen.y)/size.y);
  vec2 edge=smoothstep(vec2(0.),vec2(.05),uv)*smoothstep(vec2(0.),vec2(.05),1.-uv);
  if(edge.x*edge.y<=0.)return vec3(0.);
  return picture(uv)*edge.x*edge.y*step(s,texture2D(tMask,uv).g+.03)*max(dot(n,-normalize(ray)),0.)*lamp*view*min(2.4,1.1/(s*s));
}
`;
  // Surfaces of a neighbouring model that face into the room (the wall under the window) dim with it.
  const EDGE=`
uniform float dimmed;
float theaterEdge(vec3 n){
  vec3 p=vTheater;vec2 q=vec2(p.x,-p.z),d=vec2(n.x,-n.z);
  if(any(lessThan(q,room.xy-.02))||any(greaterThan(q,room.zw+.02))||p.y<levels.x||p.y>levels.y)return 1.;
  vec2 low=step(q,room.xy+.02),high=step(room.zw-.02,q);
  if(dot(low,step(d,vec2(-.5)))+dot(high,step(vec2(.5),d))>0.)return 1.;
  return dimmed;
}
`;
  const patched=[];
  function light(material,body=false,edge=false){
    if(!material.isMeshStandardMaterial||patched.some(p=>p.material===material))return;
    const compile=material.onBeforeCompile,key=material.customProgramCacheKey,suffix=LIGHT_KEY+Number(body)+Number(edge);
    const own=Object.hasOwn(material,"customProgramCacheKey")?()=>key.call(material):()=>compile.toString();
    const names=["tZones","tBlur","lamp","view","room","screen","levels","size","seats",
      ...(body?["tMask","lens","tMovie","tCard","cardMix"]:[]),...(edge?["dimmed"]:[])];
    material.onBeforeCompile=function(shader,gl){
      compile.call(this,shader,gl);
      for(const name of names)shader.uniforms[name]=U[name];
      for(const [text,mark] of [[shader.vertexShader,"#include <project_vertex>"],[shader.fragmentShader,"#include <lights_fragment_end>"]])
        if(!text.includes(mark))throw Error("Theater light is incompatible with this shader");
      shader.vertexShader="varying vec3 vTheater;\n"+shader.vertexShader.replace("#include <project_vertex>",
        "#include <project_vertex>\nvTheater=(modelMatrix*vec4(transformed,1.)).xyz;");
      shader.fragmentShader=shader.fragmentShader.replace("void main() {",GLOW+(body?BODY:"")+(edge?EDGE:"")+"void main() {")
        .replace("#include <lights_fragment_end>",`{
          vec3 theaterNormal=inverseTransformDirection(geometryNormal,viewMatrix),theaterDiffuse=vec3(0.),theaterShine=vec3(0.);
          theaterLight(theaterNormal,inverseTransformDirection(geometryViewDir,viewMatrix),material.roughness,theaterDiffuse,theaterShine);
          ${edge?"float theaterDim=theaterEdge(theaterNormal);irradiance*=theaterDim;radiance*=theaterDim;":""}
          irradiance+=theaterDiffuse;radiance+=theaterShine;
          ${body?"reflectedLight.directDiffuse+=diffuseColor.rgb*theaterBeam(theaterNormal);":""}
        }
        #include <lights_fragment_end>`);
      if(!shader.fragmentShader.includes("theaterLight(theaterNormal"))throw Error("Theater light could not be added");
    };
    material.customProgramCacheKey=()=>own()+suffix;
    material.needsUpdate=true;
    patched.push({material,compile,key:Object.hasOwn(material,"customProgramCacheKey")?key:null});
  }

  // Room reflections are captured with a CubeCamera and kept; the moving picture must stay out of them.
  const before=scene.onBeforeRender;
  scene.onBeforeRender=function(gl,world,view,...rest){
    before.call(this,gl,world,view,...rest);U.view.value=view.parent?.type==="CubeCamera"?0:1;
  };
  const chained=scene.onBeforeRender;
  return {uniforms:U,effects,light,castFrom,veil,reach,shadow,pass,black,
    glow(keep){blurMaterial.uniforms.keep.value=keep;pass(blurMaterial,blur,false);pass(zoneMaterial,zones);},
    dispose(){
      if(scene.onBeforeRender===chained)scene.onBeforeRender=before;
      for(const {material,compile,key} of patched){
        material.onBeforeCompile=compile;if(key)material.customProgramCacheKey=key;else delete material.customProgramCacheKey;
        material.needsUpdate=true;
      }
      for(const item of [blur,zones,mask,black,beamGeometry,beam.material,veilMaterial,halo.geometry,haloMaterial,hot.geometry,hot.material,
        hardware.fabric.material,maskMaterial,blurMaterial,zoneMaterial,quad.geometry])item.dispose();
    }};
}

// A second mesh that shares another skinned mesh's shape and bones, for a different material or index.
function twin(source,material,geometry=source.geometry){
  const mesh=new THREE.SkinnedMesh(geometry,material);
  mesh.skeleton=source.skeleton;mesh.bindMatrix=source.bindMatrix;mesh.bindMatrixInverse=source.bindMatrixInverse;
  mesh.matrixWorld=source.matrixWorld;mesh.matrixAutoUpdate=false;mesh.matrixWorldAutoUpdate=false;mesh.frustumCulled=false;
  return mesh;
}

// ---------------------------------------------------------------- dimming

// Fades the theater's own baked lamp layers. The app's light settings stay untouched and return exactly.
function createDimmer({renderer,packs,roomModels,definition,pass,furnish}){
  const GROUPS=["day","lower","upper","fire"],LEVELS=[.42,.13,.13,1],mean=new THREE.Color(),full=new THREE.Color();
  const reflections=new Map(),fixtures=new Map();
  let pack=null,base=null,written=null,shown=0,wait=0,share=1;
  const weights=p=>GROUPS.map((_,i)=>p.blend.uniforms["c"+i].value);
  // The site limits strong daylight; the furniture has to keep that limit when the film changes the lights.
  const ceiling=()=>packs.find(p=>p.name===definition.id)?.blend.uniforms.dayCeiling?.value||0;
  const measure=(output,values)=>{
    output.setRGB(0,0,0);
    GROUPS.forEach((group,i)=>{
      const rgb=definition.irradiance?.[group];if(!rgb)return;
      const [r,g,b]=[rgb[0]*values[i].r,rgb[1]*values[i].g,rgb[2]*values[i].b],limit=i?0:ceiling(),
        share=limit?1/(1+(r*.2126+g*.7152+b*.0722)/limit):1;
      output.r+=r*share;output.g+=g*share;output.b+=b*share;
    });
    return output;
  };
  function write(level){
    weights(pack).forEach((value,i)=>value.copy(base[i]).multiplyScalar(THREE.MathUtils.lerp(1,LEVELS[i],level)));
    for(const [material,intensity] of fixtures)material.emissiveIntensity=intensity*THREE.MathUtils.lerp(1,.08,level);
    pass(pack.blend,pack.target);furnish?.(definition.id,weights(pack),ceiling());
    written=level>0?weights(pack).map(value=>value.clone()):null;shown=level;wait=1/30;
  }
  return {mean,get share(){return share;},
    update(dt,level,extra){
      const current=packs.find(p=>p.name===definition.id);
      share=1;if(!current)return;
      if(level===0&&!written&&!reflections.size){pack=null;measure(mean,weights(current));return;}
      wait-=dt;
      if(current!==pack||!written||weights(current).some((value,i)=>!value.equals(written[i]))){
        pack=current;base=weights(pack).map(value=>value.clone());fixtures.clear();
        roomModels.get(definition.id)?.model.traverse(obj=>{if(obj.isMesh)for(const material of list(obj.material))
          if(material.userData.fixtureGlow||/^IND .*(glow|backlight)/i.test(material.name))fixtures.set(material,material.emissiveIntensity);});
        if(level>0)write(level);
      }else if(level!==shown&&(wait<=0||level===0||level===1))write(level);
      measure(mean,weights(pack));measure(full,base);
      const ratio=clamp((mean.r+mean.g+mean.b)/Math.max(1e-5,full.r+full.g+full.b),0,1),kept=new Set();share=ratio;
      const reflect=root=>root?.traverse(obj=>{if(obj.isMesh)for(const material of list(obj.material)){
        if(!material.isMeshStandardMaterial)continue;
        if(!reflections.has(material))reflections.set(material,material.envMapIntensity);
        material.envMapIntensity=reflections.get(material)*ratio;kept.add(material);
      }});
      if(level>0){reflect(roomModels.get(definition.id)?.model);for(const root of extra)reflect(root);}
      for(const [material,intensity] of reflections)if(!kept.has(material)){
        material.envMapIntensity=intensity;reflections.delete(material);
      }
    },
    dispose(){
      if(written&&pack&&packs.includes(pack))write(0);
      for(const [material,intensity] of reflections)material.envMapIntensity=intensity;
      reflections.clear();
    }};
}

// ---------------------------------------------------------------- movie

const MOVIES=[
  {url:new URL("../../versions/guided/theater/big-buck-bunny-720p.mp4",import.meta.url).href,type:'video/mp4; codecs="avc1.64001f, mp4a.40.2"'},
  {url:new URL("../../versions/guided/theater/big-buck-bunny-720p.webm",import.meta.url).href,type:'video/webm; codecs="vp9, opus"'},
];
const CREDIT="(c) copyright 2008, Blender Foundation / www.bigbuckbunny.org";
const STALL_LIMIT=25;

function cardTexture(){
  const canvas=document.createElement("canvas");canvas.width=1280;canvas.height=720;
  const pen=canvas.getContext("2d"),texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.NoColorSpace;texture.anisotropy=8;
  let shown=null;
  return {texture,show(title,line,credit=""){
    const key=title+line+credit;if(key===shown)return;shown=key;
    const shade=pen.createLinearGradient(0,0,0,720);shade.addColorStop(0,"#1c2a33");shade.addColorStop(1,"#0b1216");
    pen.fillStyle=shade;pen.fillRect(0,0,1280,720);pen.textAlign="center";
    pen.fillStyle="#e7bf7f";pen.fillRect(600,392,80,3);
    pen.fillStyle="#f4efe6";pen.font="600 82px Georgia, serif";pen.fillText(title,640,340);
    pen.font="34px system-ui, sans-serif";pen.fillStyle="#c9d2d6";pen.fillText(line,640,462);
    pen.font="24px system-ui, sans-serif";pen.fillStyle="#8fa0a8";pen.fillText(credit,640,660);
    texture.needsUpdate=true;
  }};
}

// One film at a time. Nothing is requested before prime(), which runs inside the key press.
function createMovie({movies,uniforms:U,black,state,anisotropy,notify,failed}){
  const card=cardTexture();U.tCard.value=card.texture;
  let video=null,texture=null,sources=[],source=0,frames=0,drawn=0,mix=1,want=false,ended=false,retry=0,
    resumeAt=0,waiting=0,good=0,pending=false,silenced=false;
  const count=()=>{frames++;good+=1/24;video?.requestVideoFrameCallback(count);};
  function open(index,time=0){
    source=index;resumeAt=time;waiting=0;good=0;
    video.src=sources[index].url;video.load();
    play();
  }
  function play(){
    const element=video;pending=true;
    element.play().then(()=>{if(element===video)pending=false;},error=>{
      if(element!==video)return;
      pending=false;
      // Loading problems arrive through the error event; an interrupted play is retried by update().
      if(error.name!=="NotAllowedError")return;
      if(silenced||element.muted)broken("Your browser did not allow the movie to play.");
      else{silenced=element.muted=true;notify("Your browser blocked the movie's sound. Press P to pause, then P again.");}
    });
  }
  function broken(message){
    if(!video)return;
    const time=video.currentTime||resumeAt;
    if(time>1&&retry<1){retry++;open(source,time);return;}
    if(time<=1&&source+1<sources.length){open(source+1);return;}
    failed(message);
  }
  function onError(){
    const code=video?.error?.code;
    broken(code===2?"The movie stopped loading. Check the connection and try again.":
      code===3?"This browser could not play the movie.":"The movie could not be loaded.");
  }
  return {
    get time(){return video?.currentTime||0;},get duration(){return video?.duration||0;},
    get playing(){return Boolean(video)&&!video.paused&&!video.ended;},get ended(){return ended;},
    get ready(){return frames>0;},get frames(){return frames;},get element(){return video;},get source(){return video?.currentSrc||null;},
    prime(){
      this.stop();
      const probe=document.createElement("video");
      sources=movies.filter(movie=>probe.canPlayType(movie.type));
      if(!sources.length){failed("This browser cannot play the movie.");return;}
      video=probe;video.playsInline=true;video.preload="auto";video.volume=0;video.muted=!state.sound;
      if(!video.requestVideoFrameCallback){failed("This browser is too old to show the movie.");video=null;return;}
      video.addEventListener("error",onError);
      video.addEventListener("ended",()=>{ended=true;});
      video.addEventListener("loadedmetadata",()=>{if(resumeAt)video.currentTime=resumeAt;});
      card.show("Big Buck Bunny","Loading the movie\u2026",CREDIT);
      texture=new THREE.VideoTexture(video);
      texture.colorSpace=THREE.NoColorSpace;texture.generateMipmaps=true;
      texture.minFilter=THREE.LinearMipmapLinearFilter;texture.anisotropy=anisotropy;
      video.requestVideoFrameCallback(count);open(0);
    },
    // Call from a key press: browsers that refused sound before accept it now.
    allowSound(){silenced=false;},
    replay(){if(video){ended=false;video.currentTime=0;}},
    // Returns true when the room's glow should follow a new picture.
    update(dt,wanted,volume){
      if(!video)return false;
      if(wanted&&!want&&!ended&&frames&&video.currentTime<.5&&!resumeAt)video.currentTime=0;
      want=wanted&&!ended;
      video.muted=!state.sound||silenced;video.volume=clamp(volume,0,1);
      if(want&&video.paused&&!pending&&!video.error)play();
      if(!want&&!video.paused&&!pending)video.pause();
      waiting=want&&video.readyState<3?waiting+dt:0;
      if(waiting>STALL_LIMIT){waiting=0;broken("The movie took too long to load.");if(!video)return false;}
      if(good>30)retry=0;
      if(frames&&U.tMovie.value!==texture)U.tMovie.value=texture;
      if(ended)card.show("The End","Press P to play it again, or E to turn the theater off",CREDIT);
      const goal=ended||!frames||video.readyState<2&&!video.seeking?1:0,previous=mix;
      mix=clamp(mix+Math.sign(goal-mix)*dt/.5,0,1);if(goal===0&&mix<.001)mix=0;
      U.cardMix.value=mix;
      const fresh=frames!==drawn||mix!==previous;drawn=frames;
      return fresh;
    },
    // Ends the download at once; release() frees the picture after the lamp has faded.
    stop(){
      if(!video)return;
      const old=video;video=null;old.removeEventListener("error",onError);
      old.pause();old.removeAttribute("src");old.load();
      this.release();
      frames=drawn=0;mix=1;ended=want=pending=silenced=false;retry=0;resumeAt=0;
    },
    release(){U.tMovie.value=black;U.cardMix.value=1;texture?.dispose();texture=null;},
    dispose(){this.stop();card.texture.dispose();},
  };
}

// ---------------------------------------------------------------- sounds

// Quiet motor, projector fan and button click, only when the site's sound is on.
function createSounds({audio,state}){
  let context=null,motor=null,fan=null,tones=[],sources=[];
  function build(){
    context=audio();
    const buffer=context.createBuffer(1,context.sampleRate*2,context.sampleRate),data=buffer.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    const noise=(frequency,q,gain,output)=>{
      const source=context.createBufferSource(),filter=context.createBiquadFilter(),level=context.createGain();
      source.buffer=buffer;source.loop=true;filter.type="bandpass";filter.frequency.value=frequency;filter.Q.value=q;
      level.gain.value=gain;source.connect(filter);filter.connect(level);level.connect(output);source.start();sources.push(source);
    };
    const bus=()=>{const gain=context.createGain();gain.gain.value=0;gain.connect(context.destination);return gain;};
    motor=bus();fan=bus();
    const soft=context.createBiquadFilter();soft.type="lowpass";soft.frequency.value=520;soft.connect(motor);
    for(const [type,frequency,gain] of [["sawtooth",92,.35],["triangle",184,.30],["sine",368,.10]]){
      const oscillator=context.createOscillator(),level=context.createGain();
      oscillator.type=type;oscillator.frequency.value=frequency;level.gain.value=gain;
      oscillator.connect(level);level.connect(soft);oscillator.start();tones.push([oscillator,frequency]);sources.push(oscillator);
    }
    noise(1300,.8,.16,motor);noise(420,.5,.7,fan);noise(2400,.7,.10,fan);
  }
  return {
    update(speed,lamp){
      const on=state.sound;
      if(!context){if(!on||(!speed&&!lamp))return;build();}
      const now=context.currentTime;
      motor.gain.setTargetAtTime(on?speed*.045:0,now,.06);fan.gain.setTargetAtTime(on?lamp*.010:0,now,.25);
      for(const [oscillator,frequency] of tones)oscillator.frequency.setTargetAtTime(frequency*(.72+.28*speed),now,.08);
    },
    click(){
      if(!state.sound)return;
      if(!context)build();
      const now=context.currentTime;
      for(const [delay,pitch] of [[0,2100],[.055,1500]]){
        const oscillator=context.createOscillator(),level=context.createGain();
        oscillator.type="square";oscillator.frequency.value=pitch;level.gain.setValueAtTime(.018,now+delay);
        level.gain.exponentialRampToValueAtTime(.0001,now+delay+.014);
        oscillator.connect(level);level.connect(context.destination);oscillator.start(now+delay);oscillator.stop(now+delay+.02);
        oscillator.onended=()=>{oscillator.disconnect();level.disconnect();};
      }
    },
    dispose(){for(const source of sources){source.stop();source.disconnect();}motor?.disconnect();fan?.disconnect();context=null;},
  };
}

// ---------------------------------------------------------------- the man's arm

const UP=new THREE.Vector3(0,1,0),CM=.00987;
// How the remote lies in the hand, in hand axes (X to the fingers, Y out of the palm, Z to the thumb).
// The length of the arm the poses were made for. Everybody else's hands keep the same share of their own.
const ARM=.531;
const GRIP={angle:47,tilt:24,centre:[8.0,2.55,.9],clearance:.0085};

// "size" is the size of the hand against his: a child holds the same remote in a smaller one.
function createRig({state,avatar:own,bones,size=1}){
  const V=()=>new THREE.Vector3(),Q=()=>new THREE.Quaternion();
  const entry=name=>{
    const found=bones.find(b=>b.obj.name.replaceAll("_"," ")==="Bip01 "+name);
    if(!found)throw Error("The theater needs the visitor's bone: "+name);
    return found;
  };
  const position=bone=>bone.getWorldPosition(V()),rotation=bone=>bone.getWorldQuaternion(Q());
  const basis=(x,y,z)=>Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
  const avatar=()=>own;
  const setWorld=(bone,q)=>{bone.quaternion.copy(rotation(bone.parent).invert().multiply(q));};
  const turnWorld=(bone,q)=>{setWorld(bone,q.clone().multiply(rotation(bone)));bone.updateMatrixWorld(true);};

  // Measure the arms and the head in the rest pose; the site poses every bone again next frame.
  const saved=bones.map(b=>b.obj.quaternion.clone());
  for(const b of bones)b.obj.quaternion.copy(b.rest);
  avatar().updateMatrixWorld(true);
  const head=entry("Head").obj,spine=[entry("Spine").obj,entry("Spine1").obj,entry("Spine2").obj],pelvis=entry("Pelvis").obj;
  const ahead=new THREE.Vector3(0,0,1).applyQuaternion(rotation(avatar())),headForward=ahead.clone().applyQuaternion(rotation(head).invert());
  const legs=["L","R"].map(side=>["Thigh","Foot","Calf"].map(part=>entry(side+" "+part).obj)),
    hips=position(pelvis).y-position(avatar()).y,LEAN=[.44,.30,.26],MOST=58,DIP=.28*hips,ASIDE=.15;
  const arms={};
  for(const side of ["R","L"]){
    const k=side==="R"?1:-1,part=name=>entry(side+" "+name).obj;
    const arm={side,k,upper:part("UpperArm"),fore:part("Forearm"),hand:part("Hand"),thigh:part("Thigh"),calf:part("Calf"),
      move:null,weight:0,twist:null,pose:null,solved:null};
    arm.a=position(arm.upper).distanceTo(position(arm.fore));arm.b=position(arm.fore).distanceTo(position(arm.hand));
    arm.length=arm.a+arm.b;arm.size=arm.length/ARM;
    const c=Math.cos(GRIP.angle*Math.PI/180),s=Math.sin(GRIP.angle*Math.PI/180),t=GRIP.tilt*Math.PI/180;
    const along=new THREE.Vector3(c,0,k*s),across=V().crossVectors(along,new THREE.Vector3(0,1,0)).multiplyScalar(k),
      face=new THREE.Vector3(0,Math.cos(t),0).addScaledVector(across,Math.sin(t)).normalize();
    arm.grip=basis(V().crossVectors(face,along),face,along);
    arm.centre=new THREE.Vector3(GRIP.centre[0],GRIP.centre[1],k*GRIP.centre[2]).multiplyScalar(CM*size);
    arm.fingers=closeFingers(arm);
    arms[side]=arm;
  }
  bones.forEach((b,i)=>b.obj.quaternion.copy(saved[i]));
  avatar().updateMatrixWorld(true);

  // Curl each finger until it touches the remote, joint by joint, and bring the thumb to the button.
  function closeFingers(arm){
    const {k}=arm,result=[],inverse=arm.grip.clone().invert();
    const toRemote=p=>p.clone().sub(arm.centre).applyQuaternion(inverse);
    const half=new THREE.Vector3(.021,.0078,REMOTE_LENGTH/2);
    const gap=p=>{const q=toRemote(p),d=new THREE.Vector3(Math.abs(q.x)-half.x,Math.abs(q.y)-half.y,Math.abs(q.z)-half.z);
      return new THREE.Vector3(Math.max(d.x,0),Math.max(d.y,0),Math.max(d.z,0)).length()+Math.min(0,Math.max(d.x,d.y,d.z));};
    const bend=(rest,angle)=>rest.clone().multiply(Q().setFromAxisAngle(new THREE.Vector3(0,0,1),angle*Math.PI/180));
    const chain=(joints,tip,quats)=>{
      // Joint positions in hand space, in metres.
      const points=[],p=V(),q=Q();
      joints.forEach((joint,i)=>{p.add(joint.obj.position.clone().multiplyScalar(CM).applyQuaternion(q));q.multiply(quats[i]);
        points.push({p:p.clone(),q:q.clone()});});
      points.push({p:p.clone().add(new THREE.Vector3(tip*CM*size,0,0).applyQuaternion(q)),q:q.clone()});
      return points;
    };
    for(let f=0;f<5;f++){
      const joints=["","1","2"].map(n=>entry(arm.side+" Finger"+f+n)),rest=joints.map(j=>j.rest.clone());
      if(f===0){
        const reach=(target,seed)=>{
          const quats=seed.map(q=>q.clone());
          for(let round=0;round<60;round++)for(let j=2;j>=0;j--){
            const points=chain(joints,2.75,quats),end=points[3].p,origin=points[j].p;
            const local=points[j].q.clone().invert(),from=end.clone().sub(origin).applyQuaternion(local).normalize(),
              to=target.clone().sub(origin).applyQuaternion(local).normalize();
            quats[j].multiply(Q().slerp(Q().setFromUnitVectors(from,to),.35));
          }
          return quats;
        };
        const above=height=>REMOTE_BUTTON.clone().add(new THREE.Vector3(0,height,0)).applyQuaternion(arm.grip).add(arm.centre);
        const hold=reach(above(.019),rest);
        result.push({joints,open:rest.map((q,i)=>bend(q,i?6:0)),closed:hold,press:reach(above(.0085),hold)});
        continue;
      }
      const tip=[0,2.3,2.5,2.3,1.9][f],angles=[-4,2,2],limit=[78,95,62];
      const touches=()=>{
        const points=chain(joints,tip,rest.map((q,i)=>bend(q,angles[i])));
        return first=>{
          for(let i=first;i<3;i++)for(let s=i===first?.25:0;s<=1;s+=.125)
            if(gap(points[i].p.clone().lerp(points[i+1].p,s))<GRIP.clearance-(f===4?.0015:0))return true;
          return false;
        };
      };
      for(let j=0;j<3;j++)while(angles[j]<limit[j]){angles[j]+=1.5;if(touches()(j)){angles[j]-=1.5;break;}}
      result.push({joints,angles,open:rest.map((q,i)=>bend(q,[8,14,8][i])),closed:rest.map((q,i)=>bend(q,angles[i]))});
      result.at(-1).press=result.at(-1).closed;
    }
    return result;
  }

  const inverse=()=>avatar().matrixWorld.clone().invert();
  const toLocal=p=>p.clone().applyMatrix4(inverse()),toWorld=p=>p.clone().applyMatrix4(avatar().matrixWorld);
  const localTurn=q=>rotation(avatar()).invert().multiply(q);
  // The pose his recorded motion gives the arm right now, in the man's own space.
  function sample(arm){
    const s=position(arm.upper),w=position(arm.hand),dir=w.clone().sub(s).normalize();
    const flex=new THREE.Vector3(0,0,-1).applyQuaternion(rotation(arm.upper)),pole=V().crossVectors(dir,flex).normalize();
    return {p:toLocal(w),q:localTurn(rotation(arm.hand)),pole:pole.applyQuaternion(rotation(avatar()).invert()),
      lean:V(),shift:V(),grip:0,closed:0,press:0};
  }
  const copy=pose=>({...pose,p:pose.p.clone(),q:pose.q.clone(),pole:pose.pole.clone(),lean:pose.lean.clone()});
  function between(a,b,t,arc=0){
    const lerp=THREE.MathUtils.lerp;
    const p=a.p.clone().lerp(b.p,t);p.y+=arc*4*t*(1-t);
    return {p,q:a.q.clone().slerp(b.q,t),pole:a.pole.clone().lerp(b.pole,t).normalize(),lean:a.lean.clone().lerp(b.lean,t),
      shift:a.shift.clone().lerp(b.shift,t),grip:lerp(a.grip,b.grip,t),closed:lerp(a.closed,b.closed,t),press:lerp(a.press,b.press,t)};
  }
  // The smallest bend at the hips and waist that brings the shoulder close enough to a hand target. Whoever stands also
  // gives at the knees, more so the deeper the bend, and brings that shoulder forward. Whoever sits and still cannot
  // reach moves over on the seat.
  function bendFor(arm,target,reach,standing){
    const flat=target.clone().sub(arm.shoulder).setY(0),axis=V();if(flat.lengthSq()<1e-6)return {lean:axis,shift:V()};
    axis.crossVectors(UP,flat.normalize());if(standing)axis.y+=arm.k*.35;axis.normalize();
    const pivots=spine.map(bone=>toLocal(position(bone)));
    for(let degrees=0;;degrees++){
      const angle=degrees*Math.PI/180,moved=arm.shoulder.clone(),
        shift=standing?V().setY(-DIP*(degrees/MOST)**1.5):flat.clone().multiplyScalar(ASIDE*Math.max(0,degrees-25)/(MOST-25));
      for(let i=2;i>=0;i--)moved.sub(pivots[i]).applyAxisAngle(axis,angle*LEAN[i]).add(pivots[i]);
      if(moved.add(shift).distanceTo(target)<=reach||degrees===MOST)return {lean:axis.multiplyScalar(angle),shift};
    }
  }
  const lean=V(),shift=V();
  function applyLean(target,aside,dt){
    const step=1-Math.exp(-9*dt);lean.lerp(target,step);shift.lerp(aside,step);
    const angle=lean.length();if(angle<.0005){shift.set(0,0,0);return 0;}
    const around=rotation(avatar()),axis=lean.clone().divideScalar(angle).applyQuaternion(around),ahead=new THREE.Vector3(0,0,1).applyQuaternion(around);
    const planted=legs.map(bones=>bones.map(bone=>[rotation(bone),position(bone)]));
    // The clips do not write what stays the same from one frame to the next, so his own posture is put back once the
    // frame is drawn. Otherwise he would sink a little deeper every time.
    const turned=[...spine,...legs.flat()].map(bone=>[bone,bone.quaternion.clone()]),stood=pelvis.position.clone();
    queueMicrotask(()=>{for(const [bone,rest] of turned)bone.quaternion.copy(rest);pelvis.position.copy(stood);});
    const shifted=shift.length()>.0005;
    if(shifted)pelvis.position.copy(pelvis.parent.worldToLocal(position(pelvis).add(shift.clone().applyQuaternion(around))));
    spine.forEach((bone,i)=>turnWorld(bone,Q().setFromAxisAngle(axis,angle*LEAN[i])));
    // The hips move back a little as he bends, down as his knees give and aside on the seat; the feet stay where they were.
    legs.forEach(([thigh,foot,calf],i)=>{
      const [[turned,hip],[flat,at],[,joint]]=planted[i];setWorld(thigh,turned);thigh.updateMatrixWorld(true);
      const from=position(thigh),old=position(foot).sub(from).normalize(),now=at.clone().sub(from);
      if(shifted){
        const a=hip.distanceTo(joint),b=joint.distanceTo(at),line=clamp(now.length(),Math.abs(a-b)+.02,a+b-.0005),way=now.clone().normalize(),was=at.clone().sub(hip).normalize();
        const front=joint.clone().sub(hip);front.addScaledVector(was,-front.dot(was)).addScaledVector(ahead,.02);front.addScaledVector(way,-front.dot(way)).normalize();
        const cos=clamp((a*a+line*line-b*b)/(2*a*line),-1,1),knee=from.clone().addScaledVector(way,a*cos).addScaledVector(front,a*Math.sqrt(1-cos*cos));
        turnWorld(thigh,Q().setFromUnitVectors(position(calf).sub(from).normalize(),knee.clone().sub(from).normalize()));
        const bend=position(calf);turnWorld(calf,Q().setFromUnitVectors(position(foot).sub(bend).normalize(),at.clone().sub(bend).normalize()));
      }else turnWorld(thigh,Q().setFromUnitVectors(old,now.normalize()));
      setWorld(foot,flat);foot.updateMatrixWorld(true);
    });
    return angle;
  }
  // The direction is turned, not the point: between the remote beside him and the screen the point passes his face.
  let gazeWeight=0;const gazeAt=V(),gazeNext=V();
  function applyGaze(target,dt){
    if(target){
      const to=target.clone().sub(position(head)).normalize(),step=1-Math.exp(-9*dt);
      if(!gazeWeight){gazeAt.copy(to);gazeNext.copy(to);}
      gazeNext.lerp(to,step).normalize();gazeAt.lerp(gazeNext,step).normalize();
    }
    gazeWeight=damp(gazeWeight,target?1:0,4,dt);if(gazeWeight<.002){gazeWeight=0;return;}
    const forward=headForward.clone().applyQuaternion(rotation(head)),body=new THREE.Vector3(0,0,1).applyQuaternion(rotation(avatar()));
    const wanted=gazeAt.clone(),angle=body.angleTo(wanted),limit=58*Math.PI/180;
    if(angle>limit)wanted.copy(body.lerp(wanted,limit/angle).normalize());
    turnWorld(head,Q().slerp(Q().setFromUnitVectors(forward,wanted),gazeWeight*ease(1.4-forward.angleTo(wanted)*.35)));
  }
  function solve(arm,pose,weight){
    const s=position(arm.upper),target=toWorld(pose.p),around=rotation(avatar());
    const handTurn=around.clone().multiply(pose.q),pole=pose.pole.clone().applyQuaternion(around);
    const line=target.clone().sub(s),distance=clamp(line.length(),Math.abs(arm.a-arm.b)+.03,arm.a+arm.b-.004),dir=line.normalize();
    const wrist=s.clone().addScaledVector(dir,distance);
    const side=pole.addScaledVector(dir,-pole.dot(dir)).normalize();
    const cos=(arm.a*arm.a+distance*distance-arm.b*arm.b)/(2*arm.a*distance),sin=Math.sqrt(Math.max(0,1-cos*cos));
    const elbow=s.clone().addScaledVector(dir,arm.a*cos).addScaledVector(side,arm.a*sin);
    const z=V().crossVectors(side,dir).normalize().negate(),frame=x=>basis(x,V().crossVectors(z,x),z);
    const upper=frame(elbow.clone().sub(s).normalize()),fore=frame(wrist.clone().sub(elbow).normalize());
    // Share the hand's extra roll with the forearm, as forearm bones do.
    const relative=fore.clone().invert().multiply(handTurn);
    let twist=2*Math.atan2(relative.x,relative.w)-arm.k*91*Math.PI/180;
    const near=arm.twist??0;twist+=Math.round((near-twist)/(Math.PI*2))*Math.PI*2;arm.twist=twist;
    fore.multiply(Q().setFromAxisAngle(new THREE.Vector3(1,0,0),clamp(twist*.78,-1.2,1.2)));
    const local=[[arm.upper,rotation(arm.upper.parent).invert().multiply(upper)],[arm.fore,upper.clone().invert().multiply(fore)],
      [arm.hand,fore.clone().invert().multiply(handTurn)]];
    for(const [bone,q] of local)bone.quaternion.slerp(q,weight);
    for(const finger of arm.fingers)finger.joints.forEach((joint,i)=>{
      const q=finger.open[i].clone().slerp(finger.closed[i],pose.closed).slerp(finger.press[i],pose.press);
      joint.obj.quaternion.slerp(q,weight*pose.grip);
    });
    arm.upper.updateMatrixWorld(true);
    arm.solved={wrist,elbow,twist,stretch:distance/(arm.a+arm.b)};
  }
  const held=(arm,output)=>{
    const q=rotation(arm.hand);
    output.position.copy(arm.centre).applyQuaternion(q).add(position(arm.hand));
    output.quaternion.copy(q).multiply(arm.grip);
    return output;
  };
  return {arms,head,pelvis,hips,spine,position,rotation,basis,sample,copy,between,bendFor,applyLean,applyGaze,solve,held,toLocal,toWorld,localTurn,
    // Hand pose that puts a remote (world position and rotation) into the grip.
    wristFor(arm,centre,turnTo){
      const q=turnTo.clone().multiply(arm.grip.clone().invert());
      return {p:toLocal(centre.clone().sub(arm.centre.clone().applyQuaternion(q))),q:localTurn(q)};
    },
    move(arm,pose,time,arc=0){
      arm.move={from:arm.pose?copy(arm.pose):sample(arm),pose,t:0,time,arc};
    },
  };
}

// ---------------------------------------------------------------- walking to the remote

function findPath(rect,start,goal,free){
  const step=.1,columns=Math.floor((rect[2]-rect[0])/step),rows=Math.floor((rect[3]-rect[1])/step),memo=new Map();
  const point=i=>[rect[0]+(i%columns+.5)*step,rect[1]+(Math.floor(i/columns)+.5)*step];
  const open=i=>{if(!memo.has(i))memo.set(i,free(...point(i)));return memo.get(i);};
  const nearest=p=>{
    let best=-1,distance=.32;
    for(let i=0;i<columns*rows;i++){const q=point(i),d=Math.hypot(q[0]-p[0],q[1]-p[1]);if(d<distance&&open(i)){best=i;distance=d;}}
    return best;
  };
  const clearLine=(a,b)=>{
    const n=Math.ceil(Math.hypot(b[0]-a[0],b[1]-a[1])/.05);
    for(let i=1;i<n;i++)if(!free(a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n))return false;
    return true;
  };
  if(!free(...goal))return null;
  if(clearLine(start,goal))return [goal];
  const from=nearest(start),to=nearest(goal);if(from<0||to<0)return null;
  const cost=new Map([[from,0]]),parent=new Map(),queue=new Set([from]),end=point(to);
  const guess=i=>{const p=point(i);return cost.get(i)+Math.hypot(p[0]-end[0],p[1]-end[1]);};
  while(queue.size){
    let current=-1,best=Infinity;
    for(const i of queue){const g=guess(i);if(g<best){best=g;current=i;}}
    if(current===to)break;
    queue.delete(current);
    const x=current%columns,y=Math.floor(current/columns);
    for(let dx=-1;dx<=1;dx++)for(let dy=-1;dy<=1;dy++){
      if(!dx&&!dy||x+dx<0||y+dy<0||x+dx>=columns||y+dy>=rows)continue;
      const next=(y+dy)*columns+x+dx;if(!open(next)||dx&&dy&&(!open(y*columns+x+dx)||!open((y+dy)*columns+x)))continue;
      const length=cost.get(current)+Math.hypot(dx,dy)*step;
      if(length<(cost.get(next)??Infinity)-1e-9){cost.set(next,length);parent.set(next,current);queue.add(next);}
    }
  }
  if(!cost.has(to))return null;
  const cells=[goal];for(let i=to;i!==undefined;i=parent.get(i))cells.unshift(point(i));
  const path=[];let at0=start,i=0;
  while(i<cells.length){
    let far=i;for(let j=cells.length-1;j>i;j--)if(clearLine(at0,cells[j])){far=j;break;}
    path.push(cells[far]);at0=cells[far];i=far+1;
  }
  return path;
}

// ---------------------------------------------------------------- the theater

export function createTheater({layout=LAYOUTS.enlarged,scene,camera,renderer,state,keys,metadata,packs,roomModels,solidMeshes,
  bones,doors,surfaces,clear,audio,notify,furnish,movies=MOVIES,others=()=>[]}){
  const level=metadata.layout.levels.find(l=>l.elevation===layout.elevation),
    room=level?.rooms.find(r=>r.name===layout.room),definition=metadata.pack_manifest.find(p=>p.room===layout.room);
  if(!room||!definition)throw Error("The Home theater room is missing from the scene metadata");
  const rect=room.rect,{screen}=layout;

  // Props take the room's baked average light, like the site's own movable objects.
  const ambient={value:new THREE.Color()};
  function roomLit(material,finish){
    material.onBeforeCompile=shader=>{
      shader.uniforms.theaterAmbient=ambient;
      const put=(text,mark,code)=>{if(!text.includes(mark))throw Error("Theater material is incompatible with this shader");
        return text.replace(mark,mark+"\n"+code);};
      if(finish)shader.vertexShader="attribute vec2 finish;varying vec2 vFinish;\n"+
        put(shader.vertexShader,"#include <begin_vertex>","vFinish=finish;");
      let code="uniform vec3 theaterAmbient;"+(finish?"varying vec2 vFinish;":"")+"\n"+shader.fragmentShader;
      if(finish){
        code=put(code,"#include <roughnessmap_fragment>","roughnessFactor=vFinish.x;");
        code=put(code,"#include <metalnessmap_fragment>","metalnessFactor=vFinish.y;");
      }
      const chunk=THREE.ShaderChunk.lights_fragment_maps,diffuse="iblIrradiance += getIBLIrradiance( geometryNormal );";
      if(!chunk.includes(diffuse))throw Error("Theater material is incompatible with this shader");
      shader.fragmentShader=code.replace("#include <lights_fragment_maps>",chunk.replace(diffuse,"")+
        "\nirradiance+=theaterAmbient*PI*mix(.6,1.25,inverseTransformDirection(geometryNormal,viewMatrix).y*.5+.5);\n");
    };
    material.customProgramCacheKey=()=>"theater-prop-v1-"+Number(finish);
    return material;
  }
  const propMaterial=roomLit(new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,metalness:1,envMapIntensity:.7}),true);
  const [woodMap,woodNormal,woodRoughness]=surfaces.wood;
  const woodMaterial=roomLit(new THREE.MeshStandardMaterial({map:woodMap,normalMap:woodNormal,roughnessMap:woodRoughness,
    color:new THREE.Color(.62,.44,.32),roughness:.62,envMapIntensity:.7}),false);
  const hardware=buildHardware(layout,propMaterial,woodMaterial),{group,remotes}=hardware;
  scene.add(group);solidMeshes.push(...hardware.proxies);

  const theater=roomModels.get(definition.id).model;
  
  const light=createLight({layout,hardware,renderer,scene,rect}),U=light.uniforms;
  scene.add(light.effects);
  const materials=(root,use)=>root.traverse(obj=>{if(obj.isMesh)for(const material of list(obj.material))use(material);});
  materials(group,material=>light.light(material));
  // Recliners, blinds and lids stand outside the room's model. The other furniture arrives later, in the model.
  const pieces=[],matt=new Map();let arrived=0;
  for(const root of scene.children)if(root!==theater)root.traverse(obj=>{if(obj.userData.room===definition.id)pieces.push(obj);});
  for(const piece of pieces)materials(piece,material=>light.light(material));
  function furniture(){
    if(theater.children.length===arrived)return;
    const later=arrived>0;arrived=theater.children.length;
    materials(theater,material=>{
      // The black lacquer under the recliners lies behind their backs and must not mirror the film.
      if(material.name==="IND paint lacquer wood"&&!matt.has(material)){matt.set(material,material.roughness);material.roughness=1;}
      light.light(material);
    });
    // Their shaders are prepared now, while he is still elsewhere, and not at the first look into the room.
    if(later)renderer.compileAsync(theater,camera,scene).catch(error=>console.warn("Theater shaders",error));
  }
  furniture();
  for(const {floor,rect:r,object} of doors)
    if(floor===level.id&&r[2]>rect[0]-.3&&r[0]<rect[2]+.3&&r[3]>rect[1]-.3&&r[1]<rect[3]+.3)materials(object,material=>light.light(material));
  const inside=new THREE.Box3(at(rect[0]-.01,rect[3]+.01,layout.elevation+.05),at(rect[2]+.01,rect[1]-.01,layout.elevation+layout.ceiling-.05)),
    face=new THREE.Triangle();
  for(const [id,{model}] of roomModels)if(id!==definition.id)model.traverse(obj=>{
    const position=obj.geometry?.attributes.position,index=obj.geometry?.index;
    if(!obj.isMesh||!index||!new THREE.Box3().setFromObject(obj).intersectsBox(inside))return;
    for(let i=0;i<index.count;i+=3){
      [face.a,face.b,face.c].forEach((p,j)=>p.fromBufferAttribute(position,index.getX(i+j)).applyMatrix4(obj.matrixWorld));
      if(!inside.intersectsTriangle(face))continue;
      const group=obj.geometry.groups.find(g=>i>=g.start&&i<g.start+g.count);
      light.light(list(obj.material)[group?.materialIndex||0],false,true);if(!group)break;
    }
  });
  // Everybody who can stand in the light and use the remotes. "me" is the one who does now; the others are given by
  // others(): their avatar, position and seat.
  const people=new Map();let me,rig;
  function join(avatar,bones,size){
    const person={avatar,skins:[],firstArms:{},inBeam:false};
    materials(avatar,material=>light.light(material,true));
    avatar.traverse(obj=>{if(obj.isSkinnedMesh)person.skins.push(obj);});
    light.castFrom(person.skins,person);
    for(const skin of person.skins)light.veil(skin,()=>avatar.visible,person);
    person.rig=createRig({state,avatar,bones,size});people.set(avatar,person);
    return person;
  }
  // Another person takes over. A remote in the last one's hand or pocket goes back to its holder.
  function wear(avatar){
    const next=people.get(avatar);if(!next||next===me)return;
    if(me){finish();carried=null;for(const first of Object.values(me.firstArms))first.visible=false;for(const arm of Object.values(rig.arms))Object.assign(arm,{move:null,weight:0,twist:null,pose:null,mode:"free"});}
    me=next;rig=me.rig;
  }
  light.glow(0);
  const held={inBeam:false};
  for(const [name,remote] of Object.entries(remotes))
    light.veil(remote.children[0],()=>carried?.name===name&&remote.visible,held);
  renderer.compile(light.effects,camera,scene);
  const dimmer=createDimmer({renderer,packs,roomModels,definition,pass:light.pass,furnish});
  const movie=createMovie({movies,uniforms:U,black:light.black,state,notify,failed,anisotropy:Math.min(8,renderer.capabilities.getMaxAnisotropy())});
  const sounds=createSounds({audio,state});
  me=join(state.avatar,bones);rig=me.rig;light.shadow([]);

  // ---- sequence state
  let power=false,paused=false,error=null,dim=0,drop=0,speed=0,settled=0,lamp=0,inRoom=false,ledFlash=0,sway=0,swayRate=0,
    glowWait=0,pausedMix=0,clock=0,warned=false;
  const aim=at(screen.x,screen.y,1.65).add(new THREE.Vector3(0,layout.elevation,0));
  const screenCentre=at(screen.x,screen.y,screen.bottom+screen.height/2+layout.elevation);

  // ---- the remotes
  const world=new THREE.Object3D(),FLIP=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI);
  // A remote he is about to sit on slides to his right, and is back in place when he returns.
  let nudge=0;
  function docked(name){
    const {position:[x0,y],height,face,weighted}=layout.docks[name],x=x0-(weighted?nudge:0),toward=at(...face,0),down=new THREE.Vector3(0,-1,0);
    return {p:at(x,y,height+standOf(layout.docks[name])+DOCK_LIFT+layout.elevation),
      q:rig.basis(new THREE.Vector3().crossVectors(toward,down),toward,down),toward};
  }
  let carried=null; // {name,arm,place:"hand"|"pocket",slip}
  function placeRemotes(dt){
    for(const [name,remote] of Object.entries(remotes)){
      const mine=carried?.name===name;
      if(!mine){
        const {p,q}=docked(name);remote.position.copy(p);remote.position.y-=layout.elevation;remote.quaternion.copy(q);remote.visible=true;
      }else if(carried.place==="hand"){
        rig.held(carried.arm,world);
        const slip=carried.slip;
        if(slip){
          if(!slip.p){ // measured here, where the arm has already been posed
            const dock=docked(name),back=world.quaternion.clone().invert();
            slip.p=dock.p.sub(world.position).applyQuaternion(back);slip.q=back.multiply(dock.q);
          }
          slip.t+=dt;const k=1-ease(slip.t/slip.time);
          world.position.add(slip.p.clone().multiplyScalar(k).applyQuaternion(world.quaternion));
          world.quaternion.multiply(new THREE.Quaternion().slerp(slip.q,k));
          if(k<=0)carried.slip=null;
        }
        remote.position.copy(world.position);remote.position.y-=layout.elevation;remote.quaternion.copy(world.quaternion);
        remote.visible=state.avatar.visible||firstArm(carried.arm)?.visible;
      }else remote.visible=false;
      remote.userData.led.material.color.set(mine&&ledFlash>0?"#ff4a2a":"#3a0a06");
    }
  }

  // ---- first person: only the arm in use is drawn
  function firstArm(arm){
    if(state.mode!=="first")return null;
    const {firstArms,skins}=me;
    if(!firstArms[arm.side]){
      const own=new Set();arm.upper.traverse(bone=>own.add(bone));
      const holder=firstArms[arm.side]=new THREE.Group();holder.name="Theater first-person arm "+arm.side;holder.visible=false;scene.add(holder);
      for(const skin of skins){
        const {skinIndex,skinWeight}=skin.geometry.attributes,inside=[],rim=[],index=skin.geometry.index,count=index?index.count:skin.geometry.attributes.position.count;
        const mine=i=>{let sum=0;for(let j=0;j<4;j++)if(own.has(skin.skeleton.bones[skinIndex.getComponent(i,j)]))sum+=skinWeight.getComponent(i,j);return sum>.5;};
        for(let i=0;i<count;i+=3){
          const ids=[0,1,2].map(j=>index?index.getX(i+j):i+j),his=ids.filter(mine);
          if(his.length===3)inside.push(...ids);else if(his.length===2)rim.push(ids.map(id=>his.includes(id)?id:-1));
        }
        if(!inside.length)continue;
        // The triangles that cross the shoulder meet in one point of its edge: that closes the sleeve.
        const end=rim[0]?.find(id=>id>=0);for(const ids of rim)inside.push(...ids.map(id=>id<0?end:id));
        const geometry=new THREE.BufferGeometry();
        for(const [name,attribute] of Object.entries(skin.geometry.attributes))geometry.setAttribute(name,attribute);
        geometry.setIndex(inside);holder.add(twin(skin,skin.material,geometry));light.veil(skin,()=>holder.visible,me,geometry);
      }
    }
    return firstArms[arm.side];
  }

  // ---- poses, all in the man's own space (x to his left, y up, z ahead)
  const vec=(x,y,z)=>new THREE.Vector3(x,y,z);
  const recorded=arm=>arm.recorded;
  const pose=(p,q,pole,more={})=>({p,q,pole:pole.normalize(),lean:vec(0,0,0),shift:vec(0,0,0),grip:1,closed:1,press:0,...more});
  const holding=(nose,face,arm)=>{
    const z=nose.clone().normalize(),x=new THREE.Vector3().crossVectors(face,z).normalize(),y=new THREE.Vector3().crossVectors(z,x);
    return rig.basis(x,y,z).multiply(arm.grip.clone().invert());
  };
  function grasp(lift,closed){
    return arm=>{
      const dock=docked(arm.dock),inward=vec(arm.k,0,0).applyQuaternion(rig.rotation(state.avatar));
      const q=dock.q.clone();if(dock.toward.dot(inward)<0)q.multiply(FLIP);
      const wrist=rig.wristFor(arm,dock.p.clone().add(vec(0,.030+lift,0)),q);
      const pole=state.sitting?vec(-arm.k*.25,.35,-.9):vec(-arm.k*.7,.1,-.6);
      return pose(wrist.p,wrist.q,pole,{...rig.bendFor(arm,wrist.p,arm.length-.011,!state.sitting),closed});
    };
  }
  function point(arm){
    const first=state.mode==="first",target=rig.toLocal(aim),eye=rig.toLocal(camera.position);
    const base=first?eye:arm.shoulder,angle=clamp(Math.atan2(target.x-base.x,target.z-base.z),-.96,.96);
    const ahead=vec(Math.sin(angle),0,Math.cos(angle)),inward=new THREE.Vector3().crossVectors(UP,ahead).multiplyScalar(arm.k);
    const p=base.clone().addScaledVector(ahead,(first?.46:.42)*arm.size).addScaledVector(inward,(first?-.17:.075)*arm.size);p.y-=(first?.155:.10)*arm.size;
    // In first person it is held before the eyes, but never farther than the arm goes.
    if(first)p.sub(arm.shoulder).clampLength(0,arm.length*.95).add(arm.shoulder);
    const nose=target.clone().sub(p).setY(0).normalize();nose.set(ahead.x,0,ahead.z).normalize();
    nose.y=clamp((target.y-p.y)/Math.max(1,target.distanceTo(p)),-.1,.5);
    const face=UP.clone().addScaledVector(inward,.36);
    return pose(p,holding(nose,face,arm),vec(-arm.k*.42,-1,-.12),{press:arm.thumb||0});
  }
  function lap(arm){
    const hip=rig.toLocal(rig.position(arm.thigh)),knee=rig.toLocal(rig.position(arm.calf)),p=hip.lerp(knee,.50);
    p.y+=.128*arm.size;p.x+=arm.k*.015;p.z-=.05*arm.size;
    return pose(p,holding(vec(arm.k*.42,-.34,1),vec(arm.k*.35,1,-.1),arm),vec(-arm.k*.7,-.45,-.6));
  }
  // In a recliner: the hand on the arm of the chair, palm up, with the remote in it.
  function onArm(arm){
    const p=arm.recorded.p.clone();p.y+=.012;p.x+=arm.k*.012;
    return pose(p,holding(vec(arm.k*.16,.05,1),vec(arm.k*.45,1,-.1),arm),arm.recorded.pole.clone().add(vec(-arm.k*.12,0,0)));
  }
  function hang(arm){
    const own=arm.recorded,p=own.p.clone();p.x-=arm.k*.04;p.z+=.01;
    return pose(p,own.q.clone(),own.pole.clone());
  }
  function pocket(arm){
    const p=rig.toLocal(rig.position(rig.pelvis)).add(vec(-arm.k*.185,.075,.03).multiplyScalar(arm.size));
    const x=vec(0,-1,.12).normalize(),y=vec(arm.k,0,0),z=new THREE.Vector3().crossVectors(x,y).normalize();
    return pose(p,rig.basis(x,y,z),vec(-arm.k*.6,.1,-1));
  }

  // ---- actions: generators advanced once per frame
  let task=null,elapsed=0,faceYaw=null,gaze=null,looking=null;
  const seatOf=from=>from&&inRoom&&layout.seats.find(({rect:r})=>from.position[0]>r[0]&&from.position[0]<r[2]&&
    from.position[1]>r[1]&&from.position[1]<r[3]);
  const seat=()=>seatOf(state.sitting);
  let lowered=0; // 0 standing, 1 seated
  function settle(dt){
    const from=state.sitting||state.avatarTransition?.seat,place=seatOf(from);
    lowered=place?ease((rig.hips-rig.position(rig.pelvis).y+layout.elevation)/Math.max(.02,rig.hips-from.height-.10*(state.size||1))):0;
    const loose=Object.values(layout.docks).find(dock=>dock.weighted);if(!loose)return;
    const [x,y]=loose.position,under=state.sitting&&Math.hypot(state.sitting.position[0]-x,state.sitting.position[1]-y)<.3;
    if(under&&nudge<.42)nudge=Math.min(.42,nudge+dt*.8);else if(!inRoom)nudge=0;
  }
  // In first person the view moves with his head: onto the seat, and over the remote when he bends for it.
  // From behind, it rises while he watches from a seat, so his head does not hide the screen.
  const eyeShift=new THREE.Vector3(),FREE=1.13;let rise=0,cushion=0;
  function viewpoint(dt){
    rise=damp(rise,(power||lamp>0)&&seat()?.5:0,2.5,dt);
    if(state.mode!=="first"&&rise>.002)camera.position.y=Math.min(camera.position.y+rise,Math.max(camera.position.y,layout.elevation+2.1));
    if(state.mode!=="first"){eyeShift.set(0,0,0);cushion=0;return;}
    const wanted=new THREE.Vector3();
    if(lowered>0)wanted.set(0,.095,.09).applyQuaternion(rig.rotation(state.avatar)).add(rig.position(rig.head)).sub(camera.position).multiplyScalar(lowered);
    if(wanted.length()>.8)wanted.set(0,0,0);
    eyeShift.lerp(wanted,1-Math.exp(-6*dt));camera.position.add(eyeShift);
    // Shorter people in the back row look from a little higher, or the seats in front would hide the lower edge of the film.
    const behind=(power||lamp>0)&&!task&&seat()&&-camera.position.z-layout.screen.y>3.8;
    cushion=damp(cushion,behind?Math.max(0,layout.elevation+FREE-camera.position.y):0,4,dt);camera.position.y+=cushion;
  }
  const yawTo=target=>Math.atan2(target.x-state.position[0],-target.z-state.position[1]);
  const setMove=(arm,to,time,arc)=>{arm.mode="task";rig.move(arm,to,time,arc);};
  function* go(arm,to,time,arc=0){setMove(arm,to,time,arc);while(arm.move.t<time)yield;}
  function* wait(time){for(let t=0;t<time;t+=elapsed)yield;}
  const travel=(arm,to)=>arm.shoulder?(arm.pose||arm.recorded).p.distanceTo(to(arm).p):.4;
  function* fetch(){
    // On his way to a seat he sits down first.
    task.waiting=true;while(state.seatApproach||state.avatarTransition)yield;
    task.waiting=false;task.seated=state.sitting;
    const place=seat(),name=place?.dock||"table",target=docked(name).p;
    const arm=rig.arms[place&&rig.toLocal(target).x>0?"L":"R"];arm.dock=name;
    looking=state.mode==="first"?target:null;
    if(!place)yield* walk(layout.stand);
    if(!place){faceYaw=yawTo(target)-Math.asin(.15*arm.size/Math.max(.2,Math.hypot(target.x-state.position[0],-target.z-state.position[1])));for(let t=0;Math.abs(turn(state.avatarYaw,faceYaw))>.12&&t<2;t+=elapsed)yield;}
    gaze=target;
    yield* go(arm,grasp(.12,0),.85,.05);
    yield* go(arm,grasp(0,.12),.38);
    yield* go(arm,grasp(0,1),.20);
    // The remote keeps its place against the hand as it is lifted, then settles into the grip.
    carried={name:arm.dock,arm,place:"hand",slip:{t:-.28,time:.5}};
    task.committed=true;
    yield* go(arm,grasp(.13,1),.34);
  }
  function* walk(goal){
    const path=findPath(rect,[state.position[0],state.position[1]],goal,(x,y)=>clear(x,y,layout.elevation));
    if(!path){notify("There is no clear way to the remote from here.");throw CANCEL;}
    let best=Infinity,stuck=0;
    for(const [i,next] of path.entries()){
      const last=i===path.length-1;best=Infinity;stuck=0;
      while(true){
        const dx=next[0]-state.position[0],dy=next[1]-state.position[1],distance=Math.hypot(dx,dy);
        if(distance<(last?Math.max(.03,.8*elapsed):.10))break;
        if(distance<best-.01){best=distance;stuck=0;}else if((stuck+=elapsed)>.9){notify("Something is in the way of the remote.");throw CANCEL;}
        const s=Math.sin(state.yaw),c=Math.cos(state.yaw);
        task.steps=state.touchWalk=[(dx*c-dy*s)/distance,(dx*s+dy*c)/distance];
        yield;
      }
    }
    task.steps=null;state.touchWalk=[0,0];
  }
  function* press(kind){
    const arm=carried.arm;
    task.committed=true;gaze=aim;faceYaw=yawTo(screenCentre);
    looking=state.mode==="first"||kind==="power"?screenCentre:null;
    if(carried.place==="pocket"){
      yield* go(arm,pocket,.45);carried.place="hand";
    }
    const time=clamp(.28+travel(arm,point)*.75,.3,.75);
    setMove(arm,point,time,.03);
    while(arm.move.t<time||!state.sitting&&Math.abs(turn(state.avatarYaw,faceYaw))>.45)yield;
    for(let t=0;t<.11;t+=elapsed){arm.thumb=ease(t/.11);yield;}
    arm.thumb=1;commit(kind);
    task.pressed=true;yield* wait(.16);
    for(let t=0;t<.14;t+=elapsed){arm.thumb=1-ease(t/.14);yield;}
    arm.thumb=0;yield* wait(kind==="power"?.55:.18);
  }
  function* operate(kind){if(!carried)yield* fetch();yield* press(kind);}
  function* stow(){
    const arm=carried.arm;task.committed=true;task.pressed=true;
    yield* go(arm,pocket,.8,.02);carried.place="pocket";
  }
  const CANCEL=Symbol("cancelled");
  function begin(steps){
    if(task?.steps)state.touchWalk=[0,0];
    task={run:steps,committed:Boolean(carried),pressed:false,seated:state.sitting,waiting:!carried,steps:null};
  }
  function finish(){
    if(task?.steps&&state.touchWalk===task.steps)state.touchWalk=[0,0];
    task=null;faceYaw=null;looking=null;
    for(const arm of Object.values(rig.arms)){arm.thumb=0;if(arm.mode==="task")arm.mode="free";}
  }
  function runTask(dt){
    if(!task)return;
    elapsed=dt;
    // Choosing a seat while he reaches for the remote: he takes it once he is seated.
    if(state.seatApproach&&!task.committed&&!task.waiting){finish();begin(operate("power"));}
    const interrupted=!inRoom||!task.waiting&&(state.jump.active||state.sitting!==task.seated||
      !state.sitting&&["KeyW","KeyA","KeyS","KeyD","Space"].some(key=>keys.has(key))||task.steps&&state.touchWalk!==task.steps);
    if(interrupted&&!task.committed){finish();if(!power)movie.stop();return;}
    try{if(task.run.next().done)finish();}
    catch(reason){finish();if(!power)movie.stop();if(reason!==CANCEL)throw reason;}
  }

  // ---- what the button does
  function commit(kind){
    ledFlash=.22;sounds.click();
    if(kind==="pause"){togglePause();return;}
    if(power){power=false;movie.stop();return;}
    if(!movie.element)return;
    power=true;paused=false;error=null;
    if(!state.sound&&!warned){warned=true;notify("The movie plays without sound. Turn on Sound in the menu (Tab) to hear it.",7000);}
  }
  function togglePause(){
    movie.allowSound();
    if(movie.ended){movie.replay();paused=false;}else paused=!paused;
  }
  function failed(message){
    error=message;power=false;movie.stop();
    if(task&&!task.committed)finish();
    notify(message+" The theater is switching off.",9000);
  }
  const pauseReady=()=>inRoom&&power&&lamp>.5&&(movie.ready||movie.ended);

  const visibility=()=>{if(document.hidden)movie.update(0,false,0);};
  document.addEventListener("visibilitychange",visibility);

  function enterRoom(){inRoom=true;}
  function leaveRoom(){
    inRoom=false;movie.update(0,false,0);
    if(!carried||carried.place!=="hand")return;
    // Walking out: the remote goes into his pocket. Jumping to another room: at once.
    const [x,y,z]=state.position,away=Math.max(rect[0]-x,x-rect[2],rect[1]-y,y-rect[3],Math.abs(z-layout.elevation)-.6);
    if(away>1){finish();carried.place="pocket";}else begin(stow());
  }

  // ---- per frame
  const frustum=new THREE.Frustum(),matrix=new THREE.Matrix4(),leanTotal=new THREE.Vector3(),shiftTotal=new THREE.Vector3();
  function sequence(dt){
    // Half light while the screen moves, movie light once the projector is on.
    const mood=power&&settled>0?1:power||drop>.35||lamp>0?.55:0;
    dim+=clamp(mood-dim,-dt/1.6,dt/1.6);
    const goal=power?(dim>.35||drop>0?1:0):lamp<=.02?0:drop,left=goal-drop,limit=Math.min(.205,Math.sqrt(2*.3*Math.abs(left)));
    const before=speed;speed+=clamp(Math.sign(left)*limit-speed,-.55*dt,.55*dt);
    if(Math.abs(left)<.0012&&Math.abs(speed)<.05){drop=goal;speed=0;}
    else if(Math.sign(left)*speed*dt>=Math.abs(left)){drop=goal;speed=0;}
    else drop=clamp(drop+speed*dt,0,1);
    settled=drop>=1?settled+dt:0;
    lamp=clamp(lamp+(power&&settled>.2?dt/.9:-dt/.35),0,1);
    if(!power&&lamp<=0&&!movie.element)movie.release();
    hardware.lift.position.y=TRAVEL*(1-drop);
    // The hanging cloth swings a little while it moves and settles after it stops.
    swayRate+=(-13*sway-1.1*swayRate+(speed?Math.sin(clock*4.7)*.045+Math.sin(clock*7.9)*.03:0))*dt+(before-speed)*.05;
    sway+=swayRate*dt;U.sway.value=clamp(sway,-.011,.011);
  }
  function picture(dt){
    const wanted=power&&lamp>.55&&inRoom&&!paused&&!document.hidden;
    const previous=pausedMix;pausedMix=damp(pausedMix,power&&!movie.ended&&(paused||!inRoom)?1:0,8,dt);
    if(Math.abs(pausedMix-Math.round(pausedMix))<.003)pausedMix=Math.round(pausedMix);
    let fresh=movie.update(dt,wanted,ease(lamp)*.9)||previous!==pausedMix;
    U.paused.value=pausedMix;U.lamp.value=ease(lamp);U.clock.value=clock;
    light.effects.visible=lamp>0;
    if(lamp<=0)return;
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    glowWait-=dt;
    // When the screen is out of sight only the room light needs the movie, a few times a second.
    if(fresh)picture.pending=true;
    if(picture.pending&&(glowWait<=0||frustum.intersectsObject(hardware.fabric))){light.glow(picture.started?.45:0);picture.pending=false;picture.started=true;glowWait=.12;}
    light.shadow([...(inRoom&&!state.sitting?[me]:[]),...others().filter(o=>!o.sitting&&within(o.position,0)).map(o=>people.get(o.avatar)).filter(Boolean)]);
  }
  function arms(dt){
    const all=Object.values(rig.arms);
    for(const arm of all){arm.shoulder=rig.toLocal(rig.position(arm.upper));arm.recorded=rig.sample(arm);}
    leanTotal.set(0,0,0);shiftTotal.set(0,0,0);
    for(const arm of all){
      const carrying=carried?.place==="hand"&&carried.arm===arm;
      if(arm.mode!=="task"){
        const mode=carrying?(state.sitting&&!state.avatarTransition?state.sitting.recliner?"onArm":"lap":"hang"):"free";
        if(mode!==arm.mode||!arm.move&&mode!=="free"){
          if(mode!=="free"||arm.weight>0)rig.move(arm,{lap,onArm,hang,free:recorded}[mode],state.sitting?.7:.6,mode==="lap"||mode==="onArm"?.03:0);
          arm.mode=mode;
        }else if(mode==="free"&&arm.move&&arm.move.t>=arm.move.time)arm.move=null;
      }
      if(arm.move){
        arm.move.t+=dt;arm.pose=rig.between(arm.move.from,arm.move.pose(arm),ease(arm.move.t/arm.move.time),arm.move.arc);
        arm.weight=Math.min(1,arm.weight+dt/.16);
      }else{arm.pose=arm.recorded;arm.weight=Math.max(0,arm.weight-dt/.16);}
      leanTotal.addScaledVector(arm.pose.lean,arm.weight);shiftTotal.addScaledVector(arm.pose.shift,arm.weight);
    }
    const before=rig.position(rig.head);
    const bent=rig.applyLean(leanTotal,shiftTotal,dt);
    if(state.mode==="first")camera.position.addScaledVector(rig.position(rig.head).sub(before),.6);
    rig.applyGaze(gaze,dt);
    for(const arm of all){
      if(arm.weight>0)rig.solve(arm,arm.pose,ease(arm.weight));else{
        // The hand on the other armrest stays there while he leans over.
        if(bent>.02&&state.sitting)rig.solve(arm,arm.recorded,ease(bent/.25));
        arm.pose=null;arm.twist=null;
      }
      const first=me.firstArms[arm.side]||(state.mode==="first"&&arm.weight>0?firstArm(arm):null);
      if(first)first.visible=state.mode==="first"&&arm.weight>0;
    }
    state.avatar.updateMatrixWorld(true);
  }
  let lastYaw=null,lastPitch=null,quick=0,still=15;
  // It starts gently and turns no faster than 3.4 rad/s, also when he had his back to the screen.
  function look(dt){
    if(!looking){lastYaw=null;quick=0;return;}
    // While the app turns the view to the front of a seat this waits, and it stays away if he turns the view himself.
    if(state.viewTurn){if(state.viewTurn==="hand")looking=null;lastYaw=null;quick=0;return;}
    if(lastYaw!==null&&(state.yaw!==lastYaw||state.pitch!==lastPitch)){looking=null;lastYaw=null;return;}
    const first=state.mode==="first",distance=first?Math.hypot(looking.x-camera.position.x,looking.z-camera.position.z):1;
    quick=Math.min(1,quick+dt/.3);
    const pitch=first?clamp(Math.atan2(camera.position.y-looking.y,distance),.03,.95):.02,rate=(1-Math.exp(-3.2*dt))*quick;
    state.yaw+=clamp(turn(state.yaw,yawTo(looking))*rate,-3.4*dt,3.4*dt);state.pitch+=(pitch-state.pitch)*rate;
    lastYaw=state.yaw;lastPitch=state.pitch;
  }

  const within=([x,y,z],margin)=>Math.abs(z-layout.elevation)<.6&&x>rect[0]-margin&&x<rect[2]+margin&&y>rect[1]-margin&&y<rect[3]+margin;
  return {
    layout,hardware,LAYOUTS,join,wear,
    // Call once per frame, after the visitor has been animated and the camera placed, before rendering.
    update(dt){
      clock+=dt;ledFlash=Math.max(0,ledFlash-dt);furniture();
      const inside=margin=>within(state.position,margin),near=others().filter(o=>within(o.position,0));
      if(!inRoom&&inside(0))enterRoom();else if(inRoom&&!inside(.15))leaveRoom();
      if(!inRoom&&!power&&lamp<=0&&carried?.place==="pocket"&&!task)carried=null;
      if(!state.menu){look(dt);runTask(dt);}
      if(!task)gaze=null;
      sequence(dt);picture(dt);
      dimmer.update(dt,ease(dim),[group,...pieces,...(inRoom?[state.avatar]:[]),...near.map(o=>o.avatar)]);U.dimmed.value=dimmer.share;
      const live=packs.some(p=>p.name===definition.id);
      ambient.value.copy(live?dimmer.mean:ambient.value.setRGB(.10,.092,.085));U.ambient.value.copy(ambient.value);
      // The blinds make the site renew the room's reflections while the lamps and the screen are still on their way back.
      // One more renewal once all is still; the wait lets one that is under way finish first.
      if(dim>0||drop>0)still=0;else if(still<15&&++still===15)roomModels.get(definition.id).environmentPreset=null;
      const environment=roomModels.get(definition.id).environment;
      if(environment)for(const material of [propMaterial,woodMaterial])if(material.envMap!==environment){material.envMap=environment;material.needsUpdate=true;}
      settle(dt);viewpoint(dt);arms(dt);
      placeRemotes(dt);
      if(lamp>0){
        const top=({position,head})=>position(head).add(new THREE.Vector3(0,.25,0)),mine=top(rig);
        light.reach([[me,mine],[held,mine],...others().map(o=>people.get(o.avatar)).filter(Boolean).map(p=>[p,top(p.rig)])]);
      }
      hardware.screenLed.material.color.set(ledFlash>0||speed?"#4dff5a":"#061a08");
      hardware.projectorLed.material.color.set(lamp>=1?"#3f8cff":power?"#ff9a20":"#7a120a");
      sounds.update(inRoom||power?Math.abs(speed)/.205:0,inRoom?lamp:0);
    },
    // Enter or E. Returns true when the theater used the key.
    interact(){
      if(!inRoom||state.jump.active)return inRoom;
      if(task&&!task.pressed)return true;
      if(!power&&!(task&&movie.element)){movie.prime();if(!movie.element)return true;}
      begin(operate("power"));return true;
    },
    pause(){
      if(!pauseReady()||task&&!task.pressed)return false;
      movie.allowSound();
      if(task||!carried){commit("pause");return true;}
      begin(operate("pause"));return true;
    },
    // The visitor's body turns toward the remote or the screen while he stands still.
    heading(yaw,dt){
      if(faceYaw===null||state.sitting||state.seatApproach)return yaw;
      const difference=turn(yaw,faceYaw);
      return yaw+Math.sign(difference)*Math.min(Math.abs(difference),clamp(Math.abs(difference)*5,.25,4.2)*dt);
    },
    enterRoom,leaveRoom,
    // For the seated visitor's head: the picture while a film is on, and whether his eyes are on the remote.
    get watching(){return inRoom&&power&&lamp>.3&&state.sitting?screenCentre:null;},
    // The picture, for somebody else who sits in the room while a film is on.
    shows:position=>power&&lamp>.3&&within(position,0)?screenCentre:null,
    get handling(){return Boolean(task)&&gaze!==null&&gaze!==aim;},
    get prompt(){
      if(!inRoom||task&&!task.pressed)return "";
      if(!power)return carried?"E  Turn on the theater":"E  Take the remote and start the movie";
      return "E  Turn off the theater"+(pauseReady()?" \u00b7 P  "+(movie.ended?"Play again":paused?"Resume":"Pause"):"");
    },
    get status(){return {power,dim,drop,lamp,paused,ended:movie.ended,playing:movie.playing,time:movie.time,duration:movie.duration,
      source:movie.source,frames:movie.frames,error,inRoom,busy:Boolean(task),prompt:this.prompt,layout:layout.name,
      remote:carried?{name:carried.name,place:carried.place,hand:carried.arm.side}:{place:"dock"}};},
    get rig(){return rig;},light,movie,
    dispose(){
      document.removeEventListener("visibilitychange",visibility);
      finish();carried=null;movie.dispose();sounds.dispose();dimmer.dispose();light.dispose();for(const [material,roughness] of matt)material.roughness=roughness;
      for(const {firstArms} of people.values())for(const holder of Object.values(firstArms)){scene.remove(holder);holder.traverse(obj=>obj.geometry?.dispose());}
      scene.remove(group,light.effects);
      for(const proxy of hardware.proxies){const i=solidMeshes.indexOf(proxy);if(i>=0)solidMeshes.splice(i,1);}
      group.traverse(obj=>{if(obj.isMesh){obj.geometry.dispose();for(const material of list(obj.material))material.dispose();}});
    },
  };
}
