// neighbours.mjs: the houses beside and behind our building as one sees them from the windows of floors 1 to 4. Goes with outside.mjs, whose four plain houses it replaces while it is shown.
// const n=createNeighbours({THREE,loader,renderer,scene,state,outside:()=>outside}); await n.load(); n.shown(true); after a change of time n.lights(); n.dispose() frees everything.
// Unlit by the lamps of the scene: baked light per corner, the sun as a mask, reflections of the sky colours of outside.mjs. Nothing to do per frame.
const WEIGHTS={day:{day:1.13,up:1.75,dusk:0,lamp:0,sun:1,glow:0},evening:{day:0,dusk:.17,lamp:1,sun:0,glow:1},night:{day:0,dusk:.036,lamp:.92,sun:0,glow:.9}};
const SUN={azimuth:236,elevation:47.9,colour:[1,.97,.90],strength:4.6},GLOW={glow_shade:3.2,glow_warm:4};
const THEIRS=["house S","house N","house E","house F","leaves house S","leaves house N","leaves house E","leaves house F"].map(n=>"outside_"+n.replaceAll(" ","_"));
const LIGHT=/* glsl */`uniform vec4 uRange;uniform float uTop,uDay,uDusk,uLamp;uniform vec3 uDuskCol,uSun,uSunDir;`;
const VERTEX=/* glsl */`${LIGHT}
attribute vec2 uv1;attribute vec4 _tint,_l0,_l1;varying vec2 vUv,vMask;varying vec3 vTint,vN,vPos,vE;varying float vSun;flat varying int vMat;
void main(){vUv=uv;vMask=uv1;vTint=_tint.rgb*_tint.rgb;vMat=int(_tint.a*255.+.5);vec4 a=_l0/uTop,b=_l1/uTop;vSun=b.a;a*=a;b*=b;vE=a.rgb*uRange.x*uDay+a.a*uRange.y*uDusk*uDuskCol+b.rgb*uRange.z*uLamp;vN=mat3(modelMatrix)*normal;vec4 p=modelMatrix*vec4(position,1.);vPos=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
const SKY=/* glsl */`uniform vec3 uLow,uMid,uTown;uniform float uSky;
vec3 mirrored(vec3 r,vec3 light,float rough){float up=smoothstep(.02-rough,.42+rough,r.y);return mix(uTown*(light*.6+uLow*uSky*.25),mix(uLow,uMid,smoothstep(.2,.7,r.y))*uSky,up);}`;
const TAIL="\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n";
const SOLID=/* glsl */`precision highp sampler2DArray;${LIGHT}${SKY}
uniform sampler2DArray uSurf,uBump;uniform sampler2D uMask;uniform vec4 uMat[COUNT];uniform float uKind[COUNT],uGlow;varying vec2 vUv,vMask;varying vec3 vTint,vN,vPos,vE;varying float vSun;flat varying int vMat;
float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float soft(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
void main(){
  vec4 m=uMat[vMat];float k=uKind[vMat],rough=m.z;vec3 g=normalize(vN),n=g,c=vTint,v=normalize(cameraPosition-vPos);if(dot(g,v)<0.&&k>0.){g=-g;n=g;}
  float s=vMask.x>=0.?texture2D(uMask,vMask).r:vSun;
  if(k>0.){float fold=.55+.45*abs(dot(g,v));vec3 pale=mix(c,vec3(.80,.74,.64),.75)*fold;c*=fold*fold*(.80+.35*soft(vPos.xy*1.3+vPos.z));gl_FragColor=vec4(mix(pale*(vE+uSun*s*max(dot(n,uSunDir),0.)),c*k,uGlow),1.);${TAIL}return;}
  if(m.x>=0.){vec3 at=vec3(vUv,m.x);vec4 t=texture(uSurf,at);vec2 b=texture(uBump,at).rg*2.-1.;c*=t.rgb*m.w;rough=t.a;
    vec3 dp=dFdx(vPos),dq=dFdy(vPos),tp=cross(dq,g),tq=cross(g,dp);vec2 du=dFdx(vUv),dv=dFdy(vUv);vec3 T=tp*du.x+tq*dv.x,B=tp*du.y+tq*dv.y;float w=max(dot(T,T),dot(B,B));if(w>0.){w=inversesqrt(w);n=normalize(g+(T*b.x+B*b.y)*w*.9);}}
  // rain has run down the plaster for years: fine streaks, stronger where the coarse stains of the corners are
  if(m.x==0.&&abs(g.y)<.3){float u=abs(g.x)>.5?vPos.z:vPos.x,a=soft(vec2(u*7.,vPos.y*.45))*.65+soft(vec2(u*19.,vPos.y*.9+7.))*.35,b=soft(vec2(u*.9,vPos.y*.7)+3.);c*=1.-.24*smoothstep(.52,.86,a)*(.35+.65*b);c*=mix(vec3(1.),vec3(.94,.95,.93),smoothstep(.5,.8,b));}
  vec3 E=vE,open=normalize(g+vec3(0.,.55,0.));E*=clamp(1.+.75*(dot(n,open)-dot(g,open)),.35,1.6);
  float nl=max(dot(n,uSunDir),0.)*step(0.,dot(g,uSunDir)),nv=clamp(dot(n,v),.02,1.);vec3 f0=mix(vec3(.04),c,m.y),r=reflect(-v,n),h=normalize(uSunDir+v);
  float a=max(rough*rough,.02),nh=max(dot(n,h),0.),d=nh*nh*(a*a-1.)+1.,spec=min(a*a/(3.14159*d*d)*.25/max(nl+nv-nl*nv,.1),6.),f=pow(1.-nv,5.);
  gl_FragColor=vec4(c*(1.-m.y*.8)*(E+uSun*s*nl)+(f0+(max(vec3(1.-rough),f0)-f0)*f)*mirrored(r,E,rough)*(1.-rough*.75)+f0*uSun*s*nl*spec*1.57,1.);${TAIL}
}`;
const CLEAR=/* glsl */`${LIGHT}${SKY}varying vec3 vN,vPos,vE;
void main(){vec3 g=normalize(vN),v=normalize(cameraPosition-vPos);if(dot(g,v)<0.)g=-g;float f=min(1.,(.04+.96*pow(1.-clamp(dot(g,v),0.,1.),5.))*1.75);gl_FragColor=vec4(mirrored(reflect(-v,g),vE,0.),1.);${TAIL}gl_FragColor=vec4(gl_FragColor.rgb*f,1.-(1.-f)*.94);}`;
const LEAF_V=/* glsl */`${LIGHT}uniform float uTime;attribute vec4 _tint,_l0,_l1;varying vec2 vUv;varying vec3 vTint,vN,vPos,vE;varying float vSun;
void main(){vUv=uv;vTint=_tint.rgb*_tint.rgb*1.6;vec4 a=_l0/uTop,b=_l1/uTop;a*=a;b*=b;vE=a.rgb*uRange.x*uDay+a.a*uRange.y*uDusk*uDuskCol+b.rgb*uRange.z*uLamp;float w=floor(_l1.a/32.);vSun=w/15.;w=(_l1.a-w*32.)/31.;vN=normal;vec4 p=modelMatrix*vec4(position,1.);vec3 q=p.xyz*.9+_tint.a*40.;
  p.xyz+=w*vec3(sin(uTime*1.1+q.y+q.x*.6),.5*sin(uTime*1.7+q.x+q.z),sin(uTime*.9+q.y*.8+q.z*.7))*.028;vPos=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
const LEAF_F=/* glsl */`${LIGHT}uniform sampler2D uLeaves;varying vec2 vUv;varying vec3 vTint,vN,vPos,vE;varying float vSun;
void main(){vec2 q=vUv*float(textureSize(uLeaves,0).x),dx=dFdx(q),dy=dFdy(q);float m=max(0.,.5*log2(max(1e-9,max(dot(dx,dx),dot(dy,dy)))));vec4 t=texture2D(uLeaves,vUv);float a=t.a*(1.+min(m,5.)*.28);a=clamp((a-.5)/max(fwidth(a),.02)+.5,0.,1.);if(a<.06)discard;
  vec3 c=t.rgb*vTint;float l=dot(c,vec3(.2126,.7152,.0722)),green=smoothstep(0.,.12,(c.g-max(c.b,c.r*.97))/max(c.g,1e-3));c=mix(c,mix(c,l*vec3(.86,1.03,.50),.45)*.82,green);
  gl_FragColor=vec4(c*(vE*1.12+uSun*vSun*(clamp(dot(normalize(vN),uSunDir)*.75+.25,0.,1.)*.85+vec3(1.1,1.15,.45)*.16)),a);${TAIL}}`;

export function createNeighbours({THREE,loader,renderer,scene,state=null,outside=()=>null,base="./assets/neighbours/",version=""}){
  const group=new THREE.Group(),v=version?`?v=${version}`:"",trash=[],keep=o=>(trash.push(o),o),L=Math.PI/180,flat=Math.cos(SUN.elevation*L);group.name="neighbours";group.visible=false;
  const vec=a=>new THREE.Vector3(...a),sunDir=new THREE.Vector3(Math.sin(SUN.azimuth*L)*flat,Math.sin(SUN.elevation*L),-Math.cos(SUN.azimuth*L)*flat);
  let ready=false,loading=null,info=null,shared=null,time="day",lift=1,on=false,gone=false,hidden=[],wanted=false;
  const image=async f=>{const r=await fetch(base+f+v);if(!r.ok)throw Error(`neighbours: ${f} HTTP ${r.status}`);return createImageBitmap(await r.blob(),{premultiplyAlpha:"none",colorSpaceConversion:"none"});};
  const pixels=(i,w,h)=>{const c=document.createElement("canvas");c.width=w;c.height=h;const x=c.getContext("2d",{willReadFrequently:true});x.drawImage(i,0,0);i.close?.();const d=x.getImageData(0,0,w,h).data;c.width=c.height=0;return d;};
  async function build(){
    const r=await fetch(base+"neighbours.json"+v);if(!r.ok)throw Error("neighbours: manifest HTTP "+r.status);info=await r.json();
    const [file,a,b,sun]=await Promise.all([loader.loadAsync(base+"neighbours.glb"+v),image("surfaces_c.jpg"),image("surfaces_n.jpg"),image("sun.jpg")]);if(gone){for(const i of [a,b,sun])i.close?.();return null;}
    const s=info.size,n=info.layers.length,c=pixels(a,s,s*n),d=pixels(b,s,s*n),colour=new Uint8Array(s*s*4*n),bump=new Uint8Array(s*s*2*n);
    for(let k=0;k<n;k++)for(let y=0;y<s;y++)for(let x=0;x<s;x++){const f=((k*s+s-1-y)*s+x)*4,t=(k*s+y)*s+x;colour[t*4]=c[f];colour[t*4+1]=c[f+1];colour[t*4+2]=c[f+2];colour[t*4+3]=d[f+2];bump[t*2]=d[f];bump[t*2+1]=d[f+1];}
    const array=(data,format,space)=>{const t=keep(new THREE.DataArrayTexture(data,s,s,n));Object.assign(t,{format,type:THREE.UnsignedByteType,colorSpace:space,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,magFilter:THREE.LinearFilter,minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:Math.min(8,renderer.capabilities.getMaxAnisotropy()),needsUpdate:true});t.onUpdate=()=>{t.image.data=null;};return t;};
    const w=sun.width,h=sun.height,q=pixels(sun,w,h),mask=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++)mask[(h-1-y)*w+x]=q[(y*w+x)*4];
    const m=keep(new THREE.DataTexture(mask,w,h,THREE.RedFormat,THREE.UnsignedByteType));Object.assign(m,{magFilter:THREE.LinearFilter,minFilter:THREE.LinearFilter,generateMipmaps:false,unpackAlignment:1,needsUpdate:true});
    const R=info.light,near=outside()?.group,theirs={};near?.traverse(o=>{if(o.isMesh&&/^outside (solid|leaves)$/.test(o.material?.name||""))theirs[o.material.name.slice(8)]=o.material.uniforms;});if(!theirs.leaves||!theirs.solid)throw Error("neighbours: the outside view has to be there first");
    shared={uRange:{value:new THREE.Vector4(R.day,R.dusk,R.lamp,0)},uTop:{value:R.top},uDay:{value:0},uDusk:{value:0},uLamp:{value:0},uDuskCol:{value:vec(R.duskcol)},uSun:{value:vec([0,0,0])},uSunDir:{value:sunDir},uLow:theirs.solid.uLow,uMid:theirs.solid.uMid,uTown:theirs.solid.uTown,uSky:theirs.solid.uSky,uGlow:{value:0}};
    const count=info.materials.length,put=t=>t.replaceAll("COUNT",String(count)),make=(name,vertexShader,fragmentShader,uniforms,more={})=>keep(new THREE.ShaderMaterial({name:"neighbours "+name,vertexShader,fragmentShader,uniforms:{...shared,...uniforms},side:THREE.DoubleSide,...more}));
    const solid=make("solid",VERTEX,put(SOLID),{uSurf:{value:array(colour,THREE.RGBAFormat,THREE.SRGBColorSpace)},uBump:{value:array(bump,THREE.RGFormat,THREE.NoColorSpace)},uMask:{value:m},uMat:{value:info.materials.map(q=>new THREE.Vector4(q.layer,q.metal||0,q.rough,q.own?1:2))},uKind:{value:info.materials.map(q=>q.kind==="glow"?GLOW[q.name]||3:0)}});
    const clear=make("clear",VERTEX,CLEAR,{},{transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor}),green=make("leaves",LEAF_V,LEAF_F,{uLeaves:theirs.leaves.uLeaves,uTime:theirs.leaves.uTime},{alphaToCoverage:true});
    for(const o of [...file.scene.children]){const name=o.name.replaceAll("_"," ");o.material?.dispose?.();o.material=name.endsWith("clear")?clear:name.endsWith("leaves")?green:solid;keep(o.geometry);o.renderOrder=o.material===clear?3:o.material===green?1:0;o.castShadow=o.receiveShadow=false;o.raycast=()=>{};o.updateMatrix();o.matrixAutoUpdate=false;group.add(o);}
    scene.add(group);ready=true;lights();if(wanted)shown(true);return api;
  }
  async function load(){return loading??=build().catch(e=>{loading=null;throw e;});}
  function lights(){if(!ready)return;time=state?.preset||time;const w=WEIGHTS[time]||WEIGHTS.evening,k=w.day?w.day+(w.up-w.day)*lift:0;shared.uDay.value=k;shared.uDusk.value=w.dusk;shared.uLamp.value=w.lamp;shared.uGlow.value=w.glow;shared.uSun.value.set(...SUN.colour).multiplyScalar(w.sun*SUN.strength/Math.PI*k);}
  // 1 = seen from the homes, 0 = from the street, as in outside.mjs
  function setDayLift(f){lift=Math.min(1,Math.max(0,f));lights();}
  // Shows these houses and hides the plain ones. With an outside.glb that has no separate nodes for them nothing is shown: false.
  function shown(want){
    wanted=!!want;if(!ready)return false;const all=new Map();outside()?.group?.traverse(o=>all.set(o.name.replaceAll(" ","_"),o));const nodes=THEIRS.map(n=>all.get(n)).filter(Boolean),houses=THEIRS.slice(0,4).every(n=>all.has(n));on=wanted&&houses;
    if(wanted&&!houses)console.warn("neighbours: this outside view keeps its own houses");for(const o of hidden)o.visible=true;hidden=on?nodes.filter(o=>o.visible):[];for(const o of hidden)o.visible=false;group.visible=on;return on;
  }
  const api={group,load,shown,lights,setDayLift,get ready(){return ready;},get status(){return {ready,shown:on,time};},
    // bytes on the graphics card, calculated from sizes; nothing is kept in the page's memory beside the geometry
    get memory(){if(!ready)return null;const s=info.size,n=info.layers.length;return {geometry:info.geometry_bytes,surfaces:Math.round(s*s*6*n*4/3),sun:2048*2048,targets:0};},
    dispose(){gone=true;shown(false);group.removeFromParent();for(const o of trash)o.dispose?.();trash.length=0;group.clear();ready=false;loading=null;}};
  return api;
}
