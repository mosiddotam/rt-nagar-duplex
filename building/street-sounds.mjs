// street-sounds.mjs: the sound of the street. Everything is made here from noise and tones: no recordings, no downloads. Load it after entry.
//   const heard=createStreetSounds({sounds:()=>core?.sounds,context:()=>AudioContext,enabled:()=>boolean,position:()=>[x,y,z],time:()=>"day",place:()=>core?.place(),gate:()=>street?.gate,doors:()=>doorItems});
//   each frame, after street.update(): heard.update();   the "play" of createStreet: heard.play(name,options);   under his feet west of x = 0: heard.surface(position)
// Gate, latch, hinge, bell and steps go through the lobby's sounds.mjs: one context, one loudness, one guard against double steps. Only the background is made here.
// It is heard on the street, fades through the parking, and upstairs only faintly: on the balcony, on the terrace, and beside an open balcony door. Anywhere else nothing runs.
const RATE=24000,LOW=8000;
// Levels of the background: city, wind in the leaves, crickets, birds (0 = none), seconds between two birds.
export const TIMES={day:{city:.62,wind:.60,crickets:0,birds:1,every:[1.6,5.5],who:["sparrow","sparrow","sparrow","bulbul","bulbul","barbet","crow"]},
  evening:{city:.70,wind:.34,crickets:.42,birds:.7,every:[6,15],who:["robin","robin","bulbul","crow"]},
  night:{city:.40,wind:.24,crickets:.80,birds:0,every:[60,60],who:[]}};
// How much of the street is heard there, and up to which pitch.
const INDOORS={Lift:[0,300],Lobby:[.05,600],Stairs:[.04,500],"Watchman's room":[.22,1300],Bicycles:[.30,2600]};
// Upstairs, plan metres; the four homes are alike. How much is heard outside, by the height of the floor; a door lets through what it is open, less with every step away from it.
const OUTSIDE=[
  {name:"balcony",rects:[[.06,4.17,3.18,6.6]],from:-9.1,to:.6,loud:(x,z)=>.42-.0178*(z+9),pitch:(x,z)=>8000-250*(z+9),doors:[{at:[1.05,4.07],room:[.2,.2,5,4.17]},{at:[1.05,6.70],room:[.2,6.6,6.2,10.45]}]},
  {name:"utility balcony",rects:[[15.15,.06,16.69,3.43]],from:-9.1,to:.6,loud:()=>.12,pitch:()=>1800,doors:[]},
  {name:"terrace",rects:[[0,0,10.65,5.95],[0,5.88,7.88,10.65]],from:2.6,to:4.4,loud:x=>.28-.010*x,pitch:()=>5000,doors:[{at:[8.78,6.01],room:[7.88,5.95,12.6,10.45]}]}];
const THROUGH=.55,NEAR=1.4;
const MOTOR=[-.45,5.33,-11.7],PIN=[-.70,4.85,-11],LOCK=[-.76,3.87,-10.9],TOP=.75;
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),pick=l=>l[Math.floor(Math.random()*l.length)],between=(a,b)=>a+Math.random()*(b-a),pause=()=>new Promise(r=>setTimeout(r));
let since=0;const breath=async()=>{if(performance.now()-since>5){await pause();since=performance.now();}};     // never more than a few milliseconds at a time

// What he walks on, west of x = 0. The kerb is stone, the covers in the ground sound like what they are.
const COVERS=[[-1.72,2.35],[-1.72,8.15]],HOLE=[-4.95,6.75,.355],GRATES=[[-2.77,-.62],[-2.77,11.25]];
export function surface(x,y){
  if(!(x<0))return null;
  if(Math.hypot(x-HOLE[0],y-HOLE[1])<HOLE[2]||GRATES.some(g=>Math.abs(x-g[0])<.16&&Math.abs(y-g[1])<.30)||Math.abs(x+.77)<.13)return "steel";
  if(COVERS.some(c=>Math.abs(x-c[0])<.30&&Math.abs(y-c[1])<.30))return "concrete";
  return x<-2.6?"asphalt":x<-2.45?"stone":"paving";
}

// ---- Making the sounds -----------------------------------------------------------------------------------------------------------------------
function filter(type,f,q,rate){
  const w=2*Math.PI*f/rate,c=Math.cos(w),a=Math.sin(w)/(2*q),n=1+a,b=type==="low"?[(1-c)/2,1-c,(1-c)/2]:type==="high"?[(1+c)/2,-1-c,(1+c)/2]:[a,0,-a];let x1=0,x2=0,y1=0,y2=0;
  return x=>{const y=(b[0]*x+b[1]*x1+b[2]*x2+2*c*y1-(1-a)*y2)/n;x2=x1;x1=x;y2=y1;y1=y;return y;};
}
// Noise through filters, one swell(t) per layer; the end runs over into the beginning, so the loop has no seam.
async function noise(rate,seconds,layers){
  const n=Math.round(rate*seconds),x=Math.round(rate*1.2),raw=new Float32Array(n+x);
  for(const l of layers){const f=l.through.map(([t,hz,q])=>filter(t,hz,q,rate));let swell=0;for(let i=0;i<n+x;i++){if(i%64===0)swell=l.level*l.swell((i/rate)%seconds);if(i%8192===0)await breath();let v=Math.random()*2-1;for(const g of f)v=g(v);raw[i]+=v*swell;}}
  for(let i=0;i<x;i++){const a=i/x*Math.PI/2;raw[i]=raw[i]*Math.sin(a)+raw[n+i]*Math.cos(a);}
  return raw.subarray(0,n);
}
const both=async f=>[await f(0),await f(1)];
const waves=(seconds,list)=>t=>{let s=0;for(const [k,a,p] of list)s+=a*Math.sin(2*Math.PI*k*t/seconds+p);return s;};
// Notes: start, length, pitch along the note, level; over: strength of the overtones; rough: 0..1 hoarseness.
function notes(list,{over=[1],rough=0}={}){
  const end=Math.max(...list.map(q=>q.at+q.len))+.03,out=new Float32Array(Math.ceil(end*RATE));
  for(const {at,len,f,level=1} of list){
    const from=Math.round(at*RATE),n=Math.round(len*RATE);let phase=0,hoarse=1;
    for(let i=0;i<n;i++){
      const t=i/n,u=t*(f.length-1),k=Math.min(f.length-2,Math.floor(u)),hz=f.length>1?f[k]+(f[k+1]-f[k])*(u-k):f[0];phase+=2*Math.PI*hz/RATE;
      if(rough&&i%40===0)hoarse=1-rough*Math.random();
      let v=0;for(let h=0;h<over.length;h++)if(hz*(h+1)<RATE*.45)v+=over[h]*Math.sin(phase*(h+1));
      out[from+i]+=v*level*hoarse*Math.sin(Math.PI*Math.min(1,t*1.02))**.7;
    }
  }
  let top=0;for(const v of out)top=Math.max(top,Math.abs(v));if(top)for(let i=0;i<out.length;i++)out[i]/=top;return out;
}
// Calls after what is known of birds in Bengaluru's streets: pitch, length and rhythm. far: how clear it is (1 = in the next tree); loud: level when it is as near as it comes.
export const BIRDS={
  sparrow:{far:1,loud:.0085,make(){const n=2+Math.floor(Math.random()*4),l=[];let t=0;for(let i=0;i<n;i++){const k=between(.94,1.06);l.push({at:t,len:between(.055,.085),f:[3300*k,4900*k,3700*k],level:between(.6,1)});t+=between(.19,.34);}return notes(l,{over:[1,.14]});}},
  bulbul:{far:.8,loud:.0054,make(){const k=between(.95,1.05),l=[[0,.10,[2050,2450]],[.15,.10,[2750,2350]],[.30,.17,[1900,2600,2250]],[.52,.13,[2500,2000]]];return notes((Math.random()<.4?l.slice(1):l).map(([at,len,f])=>({at,len,f:f.map(v=>v*k),level:between(.7,1)})),{over:[1,.10,.04]});}},
  robin:{far:.7,loud:.0056,make(){const l=[];let t=0;for(let i=0;i<4+Math.floor(Math.random()*3);i++){const a=between(2200,3600);l.push({at:t,len:between(.10,.24),f:[a,a*between(.8,1.3),a*between(.85,1.15)],level:between(.5,1)});t+=between(.17,.32);}return notes(l,{over:[1,.07]});}},
  barbet:{far:.35,loud:.0087,make(){return notes(Array.from({length:12},(_,i)=>({at:i*.52,len:.085,f:[800,770],level:Math.min(1,.4+i*.12)})),{over:[1,.12]});}},
  crow:{far:.30,loud:.0078,make(){return notes(Array.from({length:2+Math.floor(Math.random()*2)},(_,i)=>({at:i*.66,len:between(.32,.42),f:[470,530,440]})),{over:[.35,.7,1,.9,.55,.3,.15],rough:.55});}}};
const CRICKETS=[{f:4720,pulses:3,on:.019,gap:.017,every:.47,level:1,side:-.5},{f:4460,pulses:4,on:.018,gap:.016,every:.61,level:.62,side:.55},{f:5080,pulses:3,on:.016,gap:.018,every:.39,level:.40,side:.15}];
async function crickets(seconds){
  const n=RATE*seconds,L=new Float32Array(n),R=new Float32Array(n);
  for(const c of CRICKETS){const a=Math.sqrt(.5-.5*c.side)*c.level,b=Math.sqrt(.5+.5*c.side)*c.level;
    for(let t=Math.random()*c.every;t<seconds-.2;t+=c.every*between(.93,1.07)){if(Math.sin(t*.9+c.f)>.86)continue;await breath();const loud=between(.8,1);
      for(let p=0;p<c.pulses;p++){const from=Math.round((t+p*(c.on+c.gap))*RATE),m=Math.round(c.on*RATE);for(let i=0;i<m;i++){const v=Math.sin(2*Math.PI*c.f*i/RATE)*Math.sin(Math.PI*i/m)**2*loud;L[from+i]+=v*a;R[from+i]+=v*b;}}}}
  // one tree cricket far away: a faint trill that comes and goes, whole waves in the loop
  const f=Math.round(3050*seconds)/seconds,am=Math.round(41*seconds)/seconds;for(let i=0;i<n;i++){if(i%8192===0)await breath();const t=i/RATE,v=.030*Math.sin(2*Math.PI*f*t)*(.5-.5*Math.cos(2*Math.PI*am*t))*Math.max(0,Math.sin(2*Math.PI*t/seconds)+.25*Math.sin(6*Math.PI*t/seconds));L[i]+=v*.6;R[i]+=v;}
  return [L,R];
}
export const BEDS={
  city:{rate:LOW,make(){const T=26,cars=Array.from({length:9},()=>[Math.random()*T,between(1.4,3.2),between(.4,1)]),pass=t=>cars.reduce((s,[at,w,a])=>{const d=Math.abs(t-at),q=Math.min(d,T-d)/w;return s+a*Math.exp(-q*q);},0),slow=waves(T,[[1,.12,1],[3,.08,2]]);
    return both(c=>noise(LOW,T,[{through:[["low",150,.6]],level:.55,swell:t=>1+slow(t)},{through:[["band",310+c*30,.7]],level:.20,swell:t=>.35+.9*pass(t)},{through:[["band",820,.8]],level:.035,swell:t=>.3+pass(t)}]));}},
  wind:{rate:RATE,make(){const T=19,gust=waves(T,[[1,.34,.4],[2,.26,2.1],[5,.16,4],[9,.08,1]]);
    return both(c=>noise(RATE,T,[{through:[["high",1500,.6],["low",5600,.6]],level:.30,swell:t=>.30+.62*(.5+.62*gust((t+c*.35)%T))**2},{through:[["band",420,.6]],level:.16,swell:t=>.35+.60*(.5+.62*gust(t))**2}]));}},
  crickets:{rate:RATE,make(){return crickets(14);}}};

export function createStreetSounds({sounds=()=>null,context,enabled=()=>true,position=()=>null,time=()=>"day",place=()=>null,gate=()=>null,doors=()=>[]}){
  let ctx=null,out=null,dull=null,made=null,on=false,shown=null,next=0,motor=null,wanted=null,creaked=-9,birds=0,level=0,hums=false,still=null,engine=null;const beds={},calls=new Map(),busy=new Map();     // busy: until when a kind of bird is calling, it never answers over itself
  const away=()=>typeof document!=="undefined"&&document.hidden,hide=()=>{if(away())stop(.05);};if(typeof document!=="undefined")document.addEventListener?.("visibilitychange",hide);      // no birds from a tab in the background
  const buffer=(rate,data)=>{const b=ctx.createBuffer(data.length,data[0].length,rate);data.forEach((d,i)=>b.copyToChannel(d,i));return b;};
  // Made once, piece by piece, so that no picture has to wait for it.
  async function prepare(){
    for(const [name,bed] of Object.entries(BEDS)){beds[name]={buffer:buffer(bed.rate,await bed.make()),gain:null,source:null};await pause();}
  }
  // How much of the street reaches his ears: [level, pitch limit].
  const within=(p,r)=>p[0]>=r[0]&&p[0]<=r[2]&&p[1]>=r[1]&&p[1]<=r[3];
  function opened(at,z){
    let most=0;for(const d of doors()||[]){const r=d.rect,h=d.position?.[2]??d.pivot?.[2];if(r&&h!==undefined&&Math.abs(h-z)<.6&&Math.hypot((r[0]+r[2])/2-at[0],(r[1]+r[3])/2-at[1])<.6)most=Math.max(most,d.progress||0);}
    return Math.min(1,most);
  }
  function reach(p){
    if(!p)return [0,400];
    if(p[2]>-10.5){
      if(p[0]<0)return [0,400];
      for(const o of OUTSIDE){
        if(p[2]<o.from||p[2]>o.to)continue;if(o.rects.some(r=>within(p,r)))return [o.loud(p[0],p[2]),o.pitch(p[0],p[2])];
        for(const d of o.doors)if(within(p,d.room)){const open=opened(d.at,p[2]);if(!open)continue;const far=Math.hypot(p[0]-d.at[0],p[1]-d.at[1]),k=THROUGH*open/(1+(far/NEAR)**2);if(k<.06)continue;return [o.loud(d.at[0],p[2])*k,1200+2600/(1+far)];}
      }
      return [0,400];
    }
    if(p[0]<0)return [1,11000];
    const room=INDOORS[place()];if(room)return room;
    return p[0]<12.55?[.90-.045*p[0],9000-450*p[0]]:INDOORS.Lobby;
  }
  function start(){
    out=ctx.createGain();out.gain.value=0;dull=ctx.createBiquadFilter();dull.type="lowpass";dull.Q.value=.5;dull.frequency.value=11000;dull.connect(out);out.connect(ctx.destination);
    for(const b of Object.values(beds)){b.gain=ctx.createGain();b.gain.gain.value=0;b.source=ctx.createBufferSource();b.source.buffer=b.buffer;b.source.loop=true;b.source.connect(b.gain);b.gain.connect(dull);b.source.start(0,Math.random()*b.buffer.duration);}
    on=true;shown=null;next=ctx.currentTime+between(.6,2);
  }
  function stop(quick=.25){
    motor?.stop();motor=null;engine?.stop();engine=null;if(!on)return;on=false;level=0;const o=out,d=dull,list=Object.values(beds).map(b=>[b.source,b.gain]),now=ctx.currentTime;
    o.gain.cancelScheduledValues(now);o.gain.setTargetAtTime(0,now,quick/3);for(const [s] of list)s.stop(now+quick*2);setTimeout(()=>{for(const [s,g] of list){s.disconnect();g.disconnect();}d.disconnect();o.disconnect();},quick*2000+200);
  }
  function sing(T){
    const free=T.who.filter(n=>!(busy.get(n)>ctx.currentTime));if(!free.length)return;const name=pick(free),bird=BIRDS[name];let l=calls.get(name);if(!l)calls.set(name,l=[]);if(l.length<3)l.push(buffer(RATE,[bird.make()]));
    const s=ctx.createBufferSource(),g=ctx.createGain(),f=ctx.createBiquadFilter(),pan=ctx.createStereoPanner(),near=between(.35,1),far=bird.far*near;
    s.buffer=pick(l);s.playbackRate.value=between(.95,1.05);f.type="lowpass";f.frequency.value=2500+7500*far;g.gain.value=bird.loud*T.birds*near;pan.pan.value=between(-.85,.85);
    s.connect(f);f.connect(g);g.connect(pan);pan.connect(dull);s.start(ctx.currentTime+.02);busy.set(name,ctx.currentTime+s.buffer.duration/s.playbackRate.value+1.5);s.onended=()=>{s.disconnect();f.disconnect();g.disconnect();pan.disconnect();};birds++;
  }
  const api={
    // The calls of street.mjs. true: a sound was made.
    play(name,{at=null,level:loud=1}={}){
      const s=sounds();if(!s||!enabled())return false;
      const shut=name==="latch"&&gate()?.small.want===0;
      if(name==="gate-start"){hums=true;return s.play("button",{at,level:1.4});}
      if(name==="gate-open"||name==="gate-shut")return s.play("gate stop",{at,level:name==="gate-shut"?1:.7});
      if(name==="bell"){s.play("button",{at,level:1});return s.play("doorbell",{at,level:.9});}
      return s.play(shut?"latch shut":name,{at:shut?LOCK:at,level:loud});
    },
    surface:p=>p&&p[2]<-10.5?surface(p[0],p[1]):null,
    update(){
      const p=position(),[loud,pitch]=reach(p),g=gate();
      // gate: the motor hums as fast as the half runs, the hinge sounds when the small gate begins to turn
      if(g){
        const v=Math.max(g.leaf.south.v,g.leaf.north.v),s=sounds();
        if(v>0&&hums&&enabled()&&s&&loud){motor??=s.loop("gate",{at:MOTOR});motor.level(.35+.65*Math.min(1,v/TOP),MOTOR);}else if(motor){motor.stop();motor=null;hums=false;}
        if(wanted===null)wanted=g.small.want;
        if(g.small.want!==wanted){wanted=g.small.want;const c=enabled()?context():null;if(c&&s&&Math.abs(c.currentTime-creaked)>.6){creaked=c.currentTime;s.play("hinge",{at:PIN,level:1});}}
      }
      // what passes at the crossroads, 30 m and more away: a far engine that comes and goes, softer than the leaves
      const far=g?.passing,lobby=sounds();
      if(far?.at&&p&&loud>.5&&enabled()&&!away()&&lobby){const side=(far.at[0]-p[0])/11,d=Math.hypot(far.at[0]-p[0],far.at[1]-p[1],far.at[2]-p[2]-1.6);engine??=lobby.loop("gate",{at:far.at});engine.level((far.kind==="auto"?.030:.020)*loud/(1+side*side)*(1+(d/2.6)**2),far.at);}
      else if(engine){engine.stop();engine=null;}
      if(!enabled()||away()){stop();return;}
      if(!on&&!loud)return;
      // Nothing to hear for a few seconds: it is switched off, not only turned down.
      if(on&&!loud){still??=ctx.currentTime;if(ctx.currentTime-still>4){stop(.05);still=null;return;}}else still=null;
      if(!ctx){ctx=context();if(!ctx)return;}
      if(!made){made=prepare().then(()=>{made=true;},e=>{console.error("The sound of the street could not be made.",e);});return;}
      if(made!==true)return;
      if(!on)start();
      const now=ctx.currentTime,T=TIMES[time()]||TIMES.evening;
      if(Math.abs(loud-level)>.004){level=loud;out.gain.setTargetAtTime(loud,now,.45);dull.frequency.setTargetAtTime(pitch,now,.45);}
      if(shown!==T){const slow=shown?1.4:.5;shown=T;for(const k of ["city","wind","crickets"])beds[k].gain.gain.setTargetAtTime(T[k]*SCALE[k],now,slow);}
      if(now>=next){next=now+between(...T.every);if(T.birds&&loud>.08)sing(T);}
    },
    stop,
    dispose(){if(typeof document!=="undefined")document.removeEventListener?.("visibilitychange",hide);stop(.05);calls.clear();for(const k of Object.keys(beds))delete beds[k];ctx=null;made=null;},
    get status(){return {running:on,ready:made===true,level,time:shown?Object.keys(TIMES).find(k=>TIMES[k]===shown):null,birds,motor:Boolean(motor?.running)};}
  };
  return api;
}
// Set by measurement (tests/parts-loud.mjs, BS.1770): on the street about -54 LUFS, his steps -43, single birds up to -49; the lift hum is -33, its bell -30.
export const SCALE={city:.0148,wind:.0333,crickets:.0085};
