// street-life.mjs: what comes to the street after the start: an auto-rickshaw or a scooter that passes at the crossroads, a kite over the houses, cables from pole to pole.
// Loaded by street.mjs. Everything is built here from a few numbers: no download, no names, no number plates. Plan metres, z 0 = floor 4, ground -12.
const PI=Math.PI,clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),between=(a,b)=>a+Math.random()*(b-a),hex=c=>[1,3,5].map(i=>{const v=parseInt(c.slice(i,i+2),16)/255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;});
const VERTEX=/* glsl */`attribute vec4 tint;varying vec3 vN,vPos;varying vec4 vTint;void main(){vN=mat3(modelMatrix)*normal;vec4 p=modelMatrix*vec4(position,1.);vPos=p.xyz;vTint=tint;gl_Position=projectionMatrix*viewMatrix*p;}`;
const FRAGMENT=/* glsl */`uniform vec3 uSun,uSunDir,uDuskCol;uniform float uDay,uDusk,uLamp,uGlow;varying vec3 vN,vPos;varying vec4 vTint;
void main(){vec3 n=normalize(vN),v=normalize(cameraPosition-vPos);if(dot(n,v)<0.)n=-n;vec3 E=(vec3(.19,.198,.24)*uDay+.32*uDusk*uDuskCol)*(.62+.55*n.y)+vec3(.16,.12,.072)*uLamp*step(vPos.y,-3.);
  vec3 c=vTint.rgb*(E+uSun*max(dot(n,uSunDir),0.))+uSun*pow(max(dot(n,normalize(uSunDir+v)),0.),60.)*.12*vTint.a;if(vTint.a>1.5)c=vTint.rgb*(uGlow*(vTint.a-1.)+.12*uDay);gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

// ---- A small modeller: closed rings joined along a line. Points in the thing's own metres: x forward, y left, z up ---------------------------------------
function shape(){
  const P=[],C=[],face=(a,b,c,t)=>{for(const p of [a,b,c]){P.push(...p);C.push(...t);}},quad=(a,b,c,d,t)=>{face(a,b,c,t);face(a,c,d,t);};
  const o={face,quad,
    loft(rings,colour,closed=true){for(let i=0;i<rings.length-1;i++){const a=rings[i],b=rings[i+1],n=a.length;for(let k=0;k<n;k++){const l=(k+1)%n;quad(a[k],b[k],b[l],a[l],colour(i,k,a[k]));}}
      if(closed)for(const r of [rings[0],rings.at(-1)]){const m=[0,1,2].map(j=>r.reduce((s,p)=>s+p[j],0)/r.length);for(let k=0;k<r.length;k++)face(m,r[k],r[(k+1)%r.length],colour(r===rings[0]?0:rings.length-2,k,r[k]));}return o;},
    box(x0,x1,y0,y1,z0,z1,t){const q=x=>[[x,y0,z0],[x,y1,z0],[x,y1,z1],[x,y0,z1]];return o.loft([q(x0),q(x1)],()=>t);},
    ball(c,r,t,n=10,m=6){const R=[];for(let i=0;i<=m;i++){const a=PI*(.03+.94*i/m);R.push(Array.from({length:n},(_,k)=>[c[0]+r[0]*Math.sin(a)*Math.cos(k/n*2*PI),c[1]+r[1]*Math.sin(a)*Math.sin(k/n*2*PI),c[2]+r[2]*Math.cos(a)]));}return o.loft(R,typeof t==="function"?t:()=>t);},
    tube(line,r,t,n=6){const R=line.map((p,i)=>{const a=line[Math.max(0,i-1)],b=line[Math.min(line.length-1,i+1)],d=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],l=Math.hypot(...d)||1,u=d.map(v=>v/l),s=Math.abs(u[2])<.9?[u[1],-u[0],0]:[0,u[2],-u[1]],m=Math.hypot(...s),e=s.map(v=>v/m),f=[u[1]*e[2]-u[2]*e[1],u[2]*e[0]-u[0]*e[2],u[0]*e[1]-u[1]*e[0]],k=Array.isArray(r)?r[i]:r;return Array.from({length:n},(_,j)=>{const w=j/n*2*PI;return [0,1,2].map(q=>p[q]+k*(e[q]*Math.cos(w)+f[q]*Math.sin(w)));});});return o.loft(R,()=>t);},
    wheel(x,y,r,w,t,h){return o.loft([-w,-w*.4,w*.4,w].map((d,i)=>Array.from({length:14},(_,k)=>{const q=(i%3?1:.88)*r;return [x+q*Math.cos(k/7*PI),y+d,r+q*Math.sin(k/7*PI)];})),()=>t).loft([-w*1.02,w*1.02].map(d=>Array.from({length:10},(_,k)=>[x+.5*r*Math.cos(k/5*PI),y+d,r+.5*r*Math.sin(k/5*PI)])),()=>h);},
    // to three's axes: x east, y up, z = minus north. Smooth directions where faces of one colour meet gently.
    geometry(THREE,smooth=.6){const n=P.length/9,X=new Float32Array(P.length),N=new Float32Array(P.length),T=new Float32Array(C),F=[],at=new Map();
      for(let i=0;i<n*3;i++){X[i*3]=P[i*3];X[i*3+1]=P[i*3+2];X[i*3+2]=-P[i*3+1];}
      for(let i=0;i<n;i++){const a=X.subarray(i*9,i*9+3),b=X.subarray(i*9+3,i*9+6),c=X.subarray(i*9+6,i*9+9),u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[c[0]-a[0],c[1]-a[1],c[2]-a[2]],w=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];F.push(w);for(let k=0;k<3;k++){const key=[0,1,2].map(j=>Math.round(X[i*9+k*3+j]*500)).join();if(!at.has(key))at.set(key,[]);at.get(key).push(i);}}
      const unit=w=>{const l=Math.hypot(...w)||1;return w.map(v=>v/l);},U=F.map(unit);
      for(let i=0;i<n;i++)for(let k=0;k<3;k++){const s=[0,0,0];for(const q of at.get([0,1,2].map(j=>Math.round(X[i*9+k*3+j]*500)).join())){const d=U[q][0]*U[i][0]+U[q][1]*U[i][1]+U[q][2]*U[i][2];if(d>smooth)for(let j=0;j<3;j++)s[j]+=F[q][j];}N.set(unit(s),i*9+k*3);}
      const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.BufferAttribute(X,3));g.setAttribute("normal",new THREE.BufferAttribute(N,3));g.setAttribute("tint",new THREE.BufferAttribute(T,4));return g;},
    get triangles(){return P.length/9;}};
  return o;
}
const paint=(c,shine=0)=>[...hex(c),shine],BLACK=paint("#16171a",.2),RUBBER=paint("#1b1b1c"),GREY=paint("#6f7274",.5);
const ring=(x,w,z0,z1,round=.25,n=16)=>Array.from({length:n},(_,k)=>{const a=(k+.5)/n*2*PI,c=Math.cos(a),s=Math.sin(a),e=1/(1+round*3.2),h=(z1-z0)/2;return [x,w*Math.sign(c)*Math.abs(c)**e,z0+h+h*Math.sign(s)*Math.abs(s)**e];});
// Three-wheeler as everywhere in the city: green below, yellow hood, open sides, one wheel in front. The driver is a dark figure behind the screen.
export function auto(){
  const s=shape(),G=paint("#1d6a3c",.7),Y=paint("#e2b02f",.35),DARK=paint("#1a1916"),GLASS=paint("#27313a",1),SKIN=paint("#5b3d2c"),SHIRT=paint("#a08a5c"),LIGHT=[...hex("#fff0cf"),9],RED=[...hex("#c81f16"),2.2];
  s.loft([[-1.24,.50,.40,.78],[-1.16,.62,.32,.86],[-.55,.655,.28,.90],[.25,.655,.28,.80],[.62,.60,.28,.72],[.98,.42,.30,.84],[1.24,.24,.36,.88],[1.34,.12,.44,.80]].map(([x,w,a,b])=>ring(x,w,a,b,.55)),()=>G);
  s.loft([[-1.22,.50,.84,1.42],[-1.12,.62,.82,1.62],[-.60,.655,1.42,1.72],[.10,.655,1.44,1.74],[.55,.63,1.46,1.70],[.74,.56,1.48,1.62]].map(([x,w,a,b])=>ring(x,w,a,b,.6)),()=>Y);
  s.box(-1.05,-.55,-.58,.58,.62,1.35,DARK).box(-.52,.42,-.56,.56,.55,.72,DARK);                    // seat and floor, in the shade of the hood
  for(const y of [-.60,.60])s.tube([[.72,y*.94,1.52],[.92,y*.80,.86]],.020,Y).tube([[-.02,y,.82],[-.02,y,1.48]],.018,G);
  s.quad([.73,-.54,1.50],[.73,.54,1.50],[.95,.42,.86],[.95,-.42,.86],GLASS);
  s.ball([.12,.08,1.02],[.17,.22,.26],SHIRT).ball([.16,.08,1.36],[.10,.09,.12],SKIN,8,5).ball([.14,.08,1.41],[.11,.10,.10],BLACK,8,4);
  s.wheel(1.10,0,.21,.05,RUBBER,GREY);for(const y of [-.54,.54])s.wheel(-.82,y,.21,.05,RUBBER,GREY);
  s.ball([1.33,0,.70],[.05,.09,.09],LIGHT,8,4);for(const y of [-.45,.45])s.box(-1.25,-1.23,y-.06,y+.06,.52,.62,RED);return s;
}
export function scooter(coat="#7b2f33"){
  const s=shape(),B=paint(coat,.8),TOP=paint("#8a8f86"),LEGS=paint("#2b2f3a"),HELMET=paint("#25282d",1),VISOR=paint("#0d0f12",1),SKIN=paint("#6a4733"),LIGHT=[...hex("#fff0cf"),9],RED=[...hex("#c81f16"),2.2];
  s.wheel(.62,0,.22,.045,RUBBER,GREY).wheel(-.58,0,.22,.05,RUBBER,GREY);
  s.loft([[-.92,.07,.52,.66],[-.70,.16,.34,.76],[-.25,.17,.30,.76],[-.02,.12,.28,.60]].map(([x,w,a,b])=>ring(x,w,a,b,.6)),()=>B).box(-.02,.36,-.15,.15,.27,.33,GREY);
  s.loft([[.34,.17,.30,.44],[.42,.19,.40,.86],[.46,.13,.80,1.06]].map(([x,w,a,b])=>ring(x,w,a,b,.6)),()=>B).box(-.68,-.06,-.12,.12,.75,.84,BLACK).tube([[.40,-.32,1.02],[.46,0,1.06],[.40,.32,1.02]],.018,BLACK);
  s.loft([[-.30,.17,.80,.94],[-.27,.20,.86,1.20],[-.20,.21,1.10,1.40],[-.17,.10,1.38,1.48]].map(([x,w,a,b])=>Array.from({length:12},(_,k)=>{const q=k/6*PI;return [x+.13*Math.cos(q),w*Math.sin(q),(a+b)/2];})),()=>TOP);
  for(const y of [-.13,.13])s.tube([[-.24,y,.88],[.12,y*1.2,.80],[.18,y*1.1,.36]],[.085,.075,.05],LEGS,8).tube([[-.20,y*1.6,1.36],[.06,y*2.2,1.14],[.38,y*2.2,1.03]],[.055,.045,.035],TOP,7).ball([.38,y*2.2,1.03],[.04,.03,.03],SKIN,6,4);
  s.ball([-.14,0,1.62],[.145,.12,.145],(i,k,p)=>p[0]>-.08&&p[2]>1.55&&p[2]<1.68?VISOR:HELMET,14,9);s.ball([.49,0,.93],[.04,.07,.06],LIGHT,8,4).box(-.94,-.92,-.05,.05,.56,.62,RED);return s;
}
// Black kite: long bent wings with fingers, forked tail. Two halves, so that the wings can move.
export function kite(){
  const D=paint("#2c2119"),M=paint("#4a382a"),wing=side=>{const s=shape(),y=v=>v*side,q=(a,b,c,d,t)=>s.quad(a,b,c,d,t);q([.10,y(.03),0],[.16,y(.30),.03],[-.10,y(.30),.03],[-.14,y(.03),0],D);q([.16,y(.30),.03],[.11,y(.56),.04],[-.10,y(.54),.04],[-.10,y(.30),.03],M);
    for(let k=0;k<5;k++){const a=.11-.045*k,b=a-.034;s.face([a,y(.56-.005*k),.04],[a-.06-.045*k,y(.80-.05*k),.055],[b,y(.55-.005*k),.04],D);}return s;},body=shape();
  body.tube([[.24,0,0],[.19,0,.01],[.05,0,.0],[-.14,0,-.005],[-.20,0,0]],[.006,.030,.052,.035,.02],D,7);body.face([-.16,0,0],[-.40,.10,0],[-.33,0,0],M);body.face([-.16,0,0],[-.33,0,0],[-.40,-.10,0],M);return {body,left:wing(1),right:wing(-1)};
}

// ---- Cables: where they hang. None in front of our building: they run along the far footpath, and cross the road only far from it ---------------------------
export const POLES=[[-9.45,-24],[-9.45,1.3],[-9.45,27.5]];
const hang=(a,b,sag,n=34)=>Array.from({length:n+1},(_,i)=>{const t=i/n;return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t-4*sag*t*(1-t)];});
export function cables(){
  const s=shape(),C=[paint("#17181a",.15),paint("#1f2022",.15),paint("#26272b",.1)],lines=[],bundle=(line,r,strands,turns,seed)=>{for(let k=0;k<strands;k++)lines.push([line.map((p,i)=>{const a=k/strands*2*PI+turns*2*PI*i/line.length+Math.sin(i*.9+seed)*.5,e=r*(1+.35*Math.sin(i*.7+seed*3+k));return [p[0]+e*Math.cos(a),p[1],p[2]+e*Math.sin(a)];}),r*.72,C[k%3],true]);};
  // two bundles from pole to pole and beyond both ends, a loose single line under them
  const Q=[[-9.45,-52,-6.2],...POLES.map(p=>[...p,-6.2]),[-9.45,51,-6.2]];for(let i=0;i<4;i++){const a=Q[i],b=Q[i+1];bundle(hang([a[0]-.12,a[1],a[2]],[b[0]-.12,b[1],b[2]],.62+.08*(i%2)),.021,3,5,i);bundle(hang([a[0]+.10,a[1],a[2]-.24],[b[0]+.10,b[1],b[2]-.24],.95-.10*(i%2)),.013,2,4,i+7);lines.push([hang([a[0]-.02,a[1],a[2]-.36],[b[0]-.02,b[1],b[2]-.30],1.35+.12*i),.0075,C[1]]);}
  // to the houses opposite, and across the road far to the north and south
  for(const [a,b,g] of [[[-9.5,1.3,-6.3],[-14.7,-7.2,-6.0],.35],[[-9.5,27.5,-6.3],[-14.9,17.6,-6.1],.45],[[-9.5,1.3,-6.45],[-13.0,.4,-8.95],.18],[[-9.4,27.5,-6.1],[-.6,25.5,-6.5],.42],[[-9.4,27.5,-6.2],[-.6,29.6,-6.3],.5],[[-9.4,-24,-6.1],[-.6,-22.5,-6.4],.45]])lines.push([hang(a,b,g,16),.0085,C[0]]);
  // what is left over hangs in coils at the poles, tied together
  POLES.forEach(([x,y],i)=>{for(const [d,r,z,n] of [[.20,.30,-6.75,5],[-.24,.21,-6.95,4]]){lines.push([Array.from({length:n*16+1},(_,k)=>{const a=k/16*2*PI,e=r*(1+.05*Math.sin(k*1.7+i)+.03*Math.sin(k*.37));return [x+e*Math.sin(a)*.95+.02,y+d+.035*Math.sin(k*.23+i),z-r+e*Math.cos(a)];}),.0065,C[(i+1)%3]]);}
    lines.push([[[x+.13,y,-6.2],[x+.14,y+.03,-7.4],[x+.12,y-.02,-8.9],[x+.13,y,-9.6]],.014,C[2]]);});
  // only the two bundles throw a shadow: from 6 m up the sun blurs thin wires away
  const h=shape();for(const [l,r,t,thick] of lines){s.tube(l,r,t,5);if(thick)h.tube(l,r,t,4);}s.lines=lines;s.bundles=h;return s;
}

// ---- Proof: do the index lists still say which corners belong together? ----------------------------------------------------------------------------
// In one page load the road's index list held zeros, and the road lay as giant shreds in front of the eye. So after every waking each mesh that has been drawn is checked once,
// in two steps, so that one learns where such a fault comes from: the unpacked list in memory against a number from the build, then the card's copy against the list in memory.
// One list per picture, and never waiting for the card. A wrong list on the card is sent again; one that came wrong out of the unpacking is fetched again.
export const SUMS={"front":4259563406,"terrace":403558939,"terrace_clear":3372081278,"home1":951019238,"home1_clear":2235686249,"home2":621975740,"home2_clear":2608577089,"home3":2440729844,"home3_clear":2574363589,"home4":3774688409,"home4_clear":420611210,"gate_fixed":952724729,"gate_south":1699597591,"gate_small":3214738681,"gate_north":1262646439,"street":3186486455,"green":4116185726,"fronts":496146304,"fronts_clear":420611210,"trees":336659066,"leaves":986093010};
export const sumOf=a=>{let h=2166136261;for(let i=0;i<a.length;i++)h=Math.imul(h^a[i],16777619);return h>>>0;};
export function createProof({renderer,group,awake,fresh,cured=()=>{},sums=SUMS}){
  const gl=renderer.getContext(),tries=new Map(),fine=new Set(),status={checked:0,wrong:[],busy:false};let up=0,jobs=[],air=[],fetched=null,ask=[];
  const drop=()=>{for(const q of air){gl.deleteSync(q.sync);gl.deleteBuffer(q.copy);}air=[];jobs=[];for(const [o,f] of ask)o.onAfterRender=f;ask=[];};
  // While a mesh is being drawn three has its list bound: the only moment at which it can be named.
  function watch(o){
    const f=o.onAfterRender;ask.push([o,f]);
    o.onAfterRender=function(...a){f.apply(this,a);this.onAfterRender=f;ask=ask.filter(q=>q[0]!==this);const buffer=gl.getParameter(gl.ELEMENT_ARRAY_BUFFER_BINDING);if(buffer)jobs.push({o:this,g:this.geometry,buffer});};
  }
  function look(){const seen=new Set();group.traverse(o=>{if(o.isMesh&&o.geometry.index&&!o.isInstancedMesh&&!seen.has(o.geometry)){seen.add(o.geometry);watch(o);}});}
  function anew(o){jobs=jobs.filter(j=>j.g!==o.geometry);air=air.filter(j=>j.g!==o.geometry||(gl.deleteSync(j.sync),gl.deleteBuffer(j.copy),false));o.geometry.dispose();cured();const n=(tries.get(o)||0)+1;tries.set(o,n);if(n<4)watch(o);}
  async function fetch_(o){
    const a=(await(fetched??=fresh())).scene.getObjectByName(o.name)?.geometry.index?.array,mine=o.geometry.index.array;if(!a||a.length!==mine.length||sumOf(a)!==sums[o.name]){fetched=null;throw Error("the new list is no better");}
    mine.set(a);anew(o);
  }
  const tell=q=>{status.wrong.push(q);console.error("street: a damaged index list is loaded again",JSON.stringify(q));};
  function unpacked(o){const told=sums[o.name];if(told===undefined||fine.has(o.name))return true;if(sumOf(o.geometry.index.array)===told){fine.add(o.name);return true;}return false;}
  // Each picture at most one list is read, and one is copied for later; up to four are under way, the longest first.
  function step(){
    const now=awake()||0;if(now!==up){up=now;drop();tries.clear();if(up)look();}if(!up)return;status.busy=air.length+jobs.length>0;const I=gl.ELEMENT_ARRAY_BUFFER,R=gl.COPY_READ_BUFFER,W=gl.COPY_WRITE_BUFFER;
    if(air.length&&gl.clientWaitSync(air[0].sync,0,0)!==gl.TIMEOUT_EXPIRED){
      const {o,g,sync,copy}=air.shift(),want=g.index.array,have=new want.constructor(want.length);gl.deleteSync(sync);try{gl.bindBuffer(R,copy);gl.getBufferSubData(R,0,have);gl.bindBuffer(R,null);}finally{gl.deleteBuffer(copy);}
      let first=-1,wrong=0,zeros=0;for(let i=0;i<want.length;i++)if(have[i]!==want[i]){if(first<0)first=i;wrong++;if(!have[i])zeros++;}status.checked++;if(wrong){tell({mesh:o.name,where:"card",first,wrong,zeros,of:want.length});anew(o);}
    }
    if(!jobs.length||air.length>3)return;jobs.sort((a,b)=>b.g.index.count-a.g.index.count);const q=jobs.shift(),list=q.g.index.array;
    if(!unpacked(q.o)){let zeros=0;for(const v of list)if(!v)zeros++;tell({mesh:q.o.name,where:"unpacking",zeros,of:list.length});fetch_(q.o).catch(e=>console.error("street: it could not be repaired",e));return;}
    // Index lists may only be copied into index lists, and Edge and Chrome cannot read one back that was made "for reading". Between two pictures a drawing state of three is still bound and would take over my list, so it is laid aside meanwhile.
    const state=gl.getParameter(gl.VERTEX_ARRAY_BINDING);gl.bindVertexArray(null);
    try{q.copy=gl.createBuffer();gl.bindBuffer(I,q.copy);gl.bufferData(I,list.byteLength,gl.DYNAMIC_COPY);gl.bindBuffer(I,null);gl.bindBuffer(R,q.buffer);gl.bindBuffer(W,q.copy);gl.copyBufferSubData(R,W,0,0,list.byteLength);gl.bindBuffer(R,null);gl.bindBuffer(W,null);}finally{gl.bindVertexArray(state);}
    q.sync=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush();air.push(q);
  }
  return {step,drop,status};
}

// ---- Traffic: one vehicle at a time, straight through at an even speed. It comes and goes behind houses and walls: 25 m and more to both sides of our road -----
export const WAYS=[{y:-32.5,way:1},{y:-34.1,way:-1},{y:53.8,way:-1},{y:55.6,way:1}];
export function createLife({THREE,shared,cast=()=>{},at,time=()=>"day",random=Math.random,proof:want=null}){
  const group=new THREE.Group();group.name="street life";const trash=[],keep=o=>(trash.push(o),o),uniforms={};for(const k of ["uSun","uSunDir","uDuskCol","uDay","uDusk","uLamp","uGlow"])uniforms[k]=shared[k];
  const look=keep(new THREE.ShaderMaterial({name:"street life",vertexShader:VERTEX,fragmentShader:FRAGMENT,uniforms,side:THREE.DoubleSide})),mesh=(s,name,smooth)=>{const m=new THREE.Mesh(keep(s.geometry(THREE,smooth)),look);m.name=name;m.raycast=()=>{};return m;};
  // light on the road in front of a vehicle in the evening, and its shade underneath
  const pool=keep(new THREE.ShaderMaterial({name:"street life pool",uniforms:{uGlow:shared.uGlow,uDay:shared.uDay},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,vertexShader:"varying vec3 vAt;void main(){vAt=vec3(position.x,-position.z,position.y);gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(position,1.);}",
    fragmentShader:"uniform float uGlow,uDay;varying vec3 vAt;void main(){vec2 q=vAt.xy/vec2(1.45,.78);float shade=.62*(1.-smoothstep(.35,1.,length(q)))*(uDay>0.?1.:.6),d=vAt.x-1.2,w=.35+.16*d,beam=d>0.?exp(-vAt.y*vAt.y/(w*w))*exp(-d*.24)*smoothstep(0.,1.1,d)*(1.-smoothstep(9.,12.,d)):0.;gl_FragColor=vec4(vec3(1.,.90,.70)*beam*.20*uGlow,shade);}"})),
    glow=keep(new THREE.ShaderMaterial({name:"street life glow",uniforms:{uGlow:shared.uGlow},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,vertexShader:"varying vec2 vAt;void main(){vec4 p=viewMatrix*modelMatrix*vec4(0.,0.,0.,1.);vAt=position.xy;p.xy+=position.xy*1.1;p.z+=.4;gl_Position=projectionMatrix*p;}",fragmentShader:"uniform float uGlow;varying vec2 vAt;void main(){float r=length(vAt),a=max(0.,exp(-r*r*14.)*.7+exp(-r*5.)*.35-.012);gl_FragColor=vec4(vec3(1.,.90,.72)*a*uGlow*.8,1.);}"}));
  const ground=keep(new THREE.PlaneGeometry(14.4,4.4));ground.rotateX(-PI/2);ground.translate(5.4,.012,0);const halo=keep(new THREE.PlaneGeometry(2,2));
  const kinds=[["auto",auto(),7.2,.70,1.34],["scooter",scooter(),8.4,.93,.5],["scooter",scooter("#3c4f63"),7.6,.93,.5]].map(([name,s,speed,h,front])=>{const g=new THREE.Group(),b=mesh(s,name),p=new THREE.Mesh(ground,pool),l=new THREE.Mesh(halo,glow);p.renderOrder=2;l.renderOrder=5;l.position.set(front+.05,h,0);l.frustumCulled=p.frustumCulled=false;for(const o of [p,l])o.raycast=()=>{};g.add(b,p,l);g.visible=false;group.add(g);return {name,g,l,p,speed};});
  const wires=cables(),strings=mesh(wires,"street cables",-.2);group.add(strings);const shade=mesh(wires.bundles,"street cable shade",-1);cast(shade);
  const k=kite(),bird=new THREE.Group(),wings=[mesh(k.left,"kite",-1),mesh(k.right,"kite",-1)];bird.add(mesh(k.body,"kite",.2),...wings);bird.scale.setScalar(1.12);group.add(bird);
  let going=null,rest=4+random()*8,last=null,clock=random()*100,flap=0,next=6;const now={kind:null,at:null,speed:0};
  let proof=null;try{if(want)proof=createProof(want);}catch(e){console.warn("street: its lists cannot be checked here",e);}
  function update(dt){
    if(!Number.isFinite(dt))return false;if(proof)try{proof.step();}catch(e){proof.drop();proof=null;console.warn("street: the check of its lists has stopped",e);}clock+=dt;const dark=time()!=="day";
    // ---- one vehicle: first a pause of 20 to 60 s (at night longer), then straight through
    if(!going){if((rest-=dt)<0){let q;do q=kinds[random()<.5?0:random()<.5?1:2];while(q===last&&random()<.6);last=q;const w=WAYS[Math.floor(random()*4)];going={q,w,x:w.way>0?-34:24,v:q.speed*(.92+.16*random())};q.g.visible=true;q.p.visible=true;q.l.visible=dark;q.g.rotation.y=w.way>0?0:PI;}}
    else{const {q,w}=going;going.x+=w.way*going.v*dt;q.l.visible=dark;q.g.position.copy(at(going.x,w.y,-11.985+.004*Math.sin(clock*23)));if(q.name==="scooter")q.g.rotation.x=.012*Math.sin(clock*1.9);
      if(w.way>0?going.x>24:going.x<-34){q.g.visible=false;going=null;rest=(20+40*random())*(time()==="night"?1.8:1);}}
    now.kind=going?going.q.name:null;now.at=going?[going.x,going.w.y,-11.4]:null;now.speed=going?going.v:0;
    // ---- the kite: wide even circles that drift slowly, a few beats of the wings now and then; by day only
    bird.visible=!dark;if(bird.visible){
      const a=clock*.36,cx=14+9*Math.sin(clock*.021),cy=12+12*Math.sin(clock*.013+1),r=19+3*Math.sin(clock*.05),z=16+3*Math.sin(clock*.04+2);bird.position.copy(at(cx+r*Math.cos(a),cy+r*Math.sin(a),z));bird.rotation.set(0,0,0);bird.rotateY(a+PI/2);bird.rotateX(-.30-.05*Math.sin(clock*.7));
      if((next-=dt)<0){next=between(7,18);flap=2.2;}flap=Math.max(0,flap-dt);const beat=(flap>0?Math.sin(flap*9.5)*.38*Math.min(1,flap)*Math.min(1,(2.2-flap)*3):0)+.10+.025*Math.sin(clock*1.3);wings[0].rotation.x=beat;wings[1].rotation.x=-beat;}
    return Number.isFinite(bird.position.x+bird.position.y+(going?going.x:0));
  }
  update(0);
  return {group,update,shade,materials:[look,pool,glow],passing:now,wires,get proof(){return proof?.status;},test(kind,way,x){if(going)going.q.g.visible=false;going={q:kinds.find(q=>q.name===kind),w:WAYS[way],x,v:.01};going.q.g.visible=true;going.q.g.rotation.y=WAYS[way].way>0?0:PI;},triangles:[...kinds.map(q=>q.g.children[0].geometry.attributes.position.count/3),strings.geometry.attributes.position.count/3],dispose(){proof?.drop();group.removeFromParent();for(const o of trash)o.dispose();trash.length=0;}};
}
