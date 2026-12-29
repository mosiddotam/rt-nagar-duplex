// All sounds of the shared building, made here from noise and tones: no recordings, no downloads.
// const sounds=createSounds({context:()=>AudioContext, enabled:()=>boolean, listener:()=>({at:[x,y,z],yaw}), space:()=>"parking"|"stairs"|"lift"|"lobby"|"street"|null});
// sounds.step("marble",{run:false,size:1});            at each foot contact
// sounds.play("latch",{at:[-.73,3.9,-11],level:1});    at: plan metres (x east, y north, z up); without it, right at the listener
// const motor=sounds.loop("gate",{at});motor.level(.8);motor.stop();
const SURFACES={ // thump: Hz, level; scuff: filter Hz, sharpness, level, seconds; ring: metal tones
  concrete:{thump:[88,.060],scuff:[1050,.7,.050,.075]},paving:{thump:[94,.055],scuff:[1250,.7,.055,.085]},stone:{thump:[98,.055],scuff:[1700,.9,.046,.060]},
  marble:{thump:[112,.050],scuff:[2500,1.2,.040,.038]},tile:{thump:[112,.050],scuff:[2700,1.2,.040,.036]},asphalt:{thump:[80,.050],scuff:[1500,.5,.070,.120]},
  wood:{thump:[142,.080],scuff:[720,.9,.045,.060]},carpet:{thump:[74,.045],scuff:[330,.6,.040,.090]},mat:{thump:[78,.045],scuff:[620,.5,.052,.110]},
  grass:{thump:[70,.035],scuff:[2100,.4,.034,.150]},soil:{thump:[66,.045],scuff:[520,.5,.050,.130]},steel:{thump:[105,.050],scuff:[1900,1,.030,.050],ring:[[412,.020,.16],[1010,.012,.12],[1690,.007,.08]]},
  terrace:{thump:[92,.052],scuff:[1300,.7,.050,.075]}};
const SPACES={parking:[1.15,.30],stairs:[1.35,.38],lobby:[.55,.20],lift:[.22,.12],street:[.5,.03]};
export function createSounds({context,enabled=()=>true,listener=()=>null,space=()=>null}){
  let noise=null,rooms=null,last=-1;
  const ready=()=>enabled()?context():null,vary=(q,by=.08)=>q*(1+by*(Math.random()*2-1));
  function hiss(ctx){
    if(!noise){noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);const s=noise.getChannelData(0);for(let i=0;i<s.length;i++)s[i]=Math.random()*2-1;}
    return noise;
  }
  // Direct sound plus the echo of the space he is in.
  function outlet(ctx,at,level){
    const gain=ctx.createGain(),ear=listener();let loud=level,side=0;
    if(at&&ear){
      const d=[at[0]-ear.at[0],at[1]-ear.at[1],at[2]-ear.at[2]],far=Math.hypot(...d);loud/=1+(far/2.6)**2;
      if(far>.4)side=Math.max(-.8,Math.min(.8,(d[0]*Math.cos(ear.yaw)-d[1]*Math.sin(ear.yaw))/far));
    }
    gain.gain.value=loud;let end=gain;
    if(side&&ctx.createStereoPanner){const pan=ctx.createStereoPanner();pan.pan.value=side;gain.connect(pan);end=pan;}
    end.connect(ctx.destination);
    const here=SPACES[space()];
    if(here){
      rooms??=new Map();
      if(!rooms.has(here)){
        const n=Math.ceil(ctx.sampleRate*here[0]),echo=ctx.createBuffer(2,n,ctx.sampleRate);
        for(let c=0;c<2;c++){const s=echo.getChannelData(c);let low=0;for(let i=0;i<n;i++){low+=.35*((Math.random()*2-1)-low);s[i]=low*Math.exp(-6.2*i/n)*(i<ctx.sampleRate*.008?0:1);}}
        const convolver=ctx.createConvolver();convolver.buffer=echo;convolver.connect(ctx.destination);rooms.set(here,convolver);
      }
      const send=ctx.createGain();send.gain.value=here[1];end.connect(send);send.connect(rooms.get(here));
      gain.free=()=>{send.disconnect();end.disconnect();gain.disconnect();};
    }else gain.free=()=>{end.disconnect();gain.disconnect();};
    return gain;
  }
  function tone(ctx,out,f,at,length,level,{type="sine",to=f,attack=.003}={}){
    const o=ctx.createOscillator(),g=ctx.createGain(),t=ctx.currentTime+at;o.type=type;o.frequency.setValueAtTime(f,t);if(to!==f)o.frequency.exponentialRampToValueAtTime(to,t+length);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+attack);g.gain.exponentialRampToValueAtTime(.00005,t+length);
    o.connect(g);g.connect(out);o.start(t);o.stop(t+length+.02);o.onended=()=>{o.disconnect();g.disconnect();};
  }
  function burst(ctx,out,f,q,at,length,level,{type="bandpass",attack=.002,to=f,hold=0}={}){
    const s=ctx.createBufferSource(),filter=ctx.createBiquadFilter(),g=ctx.createGain(),t=ctx.currentTime+at;s.buffer=hiss(ctx);s.loop=true;filter.type=type;filter.Q.value=q;filter.frequency.setValueAtTime(f,t);if(to!==f)filter.frequency.linearRampToValueAtTime(to,t+length);
    g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(level,t+attack);if(hold)g.gain.setValueAtTime(level,t+attack+hold);g.gain.exponentialRampToValueAtTime(.00005,t+length);
    s.connect(filter);filter.connect(g);g.connect(out);s.start(t,Math.random());s.stop(t+length+.02);s.onended=()=>{s.disconnect();filter.disconnect();g.disconnect();};
  }
  const ring=(ctx,out,tones,at=0,k=1)=>{for(const [f,level,length] of tones)tone(ctx,out,vary(f,.01),at,length,level*k);};
  const PLAY={
    bell(c,o){ring(c,o,[[987.8,.050,1.3],[1975.5,.013,.7],[2963,.005,.4]]);ring(c,o,[[784,.050,1.8],[1568,.012,.9],[2352,.004,.5]],.30);},
    alarm(c,o){for(let i=0;i<9;i++)ring(c,o,[[1320,.020,.20],[2760,.012,.14],[4100,.005,.09]],i*.085);},
    button(c,o){burst(c,o,2600,1.5,0,.018,.05);tone(c,o,1450,.002,.05,.022);tone(c,o,520,.006,.06,.022);},
    "lift doors open"(c,o){burst(c,o,240,.8,0,.10,.10);burst(c,o,480,.6,.03,1.10,.120,{attack:.16,hold:.55,to:620});ring(c,o,[[310,.012,.10],[720,.006,.07]],1.08);},
    "lift doors close"(c,o){burst(c,o,460,.6,0,1.45,.115,{attack:.20,hold:.80,to:380});burst(c,o,170,.9,1.42,.16,.16);ring(c,o,[[240,.018,.14],[560,.008,.08]],1.43);},
    "lift start"(c,o){tone(c,o,46,0,.5,.05,{to:58,attack:.12});burst(c,o,120,.7,0,.30,.05,{attack:.06});},
    "lift stop"(c,o){tone(c,o,56,0,.42,.05,{to:40,attack:.05});burst(c,o,150,.8,.02,.18,.06);},
    latch(c,o){burst(c,o,3100,2,0,.020,.10);ring(c,o,[[1240,.020,.07],[2870,.012,.05],[4300,.006,.03]]);burst(c,o,900,1,.055,.040,.10);ring(c,o,[[640,.024,.12],[1530,.012,.08]],.055);},
    "latch shut"(c,o){burst(c,o,210,.8,0,.10,.22);ring(c,o,[[380,.035,.22],[870,.020,.16],[1610,.010,.10],[2650,.005,.06]]);burst(c,o,2700,2,.045,.022,.10);},
    hinge(c,o){burst(c,o,620,5,0,.55,.075,{attack:.18,to:760});},
    "gate stop"(c,o){burst(c,o,130,.8,0,.22,.30);ring(c,o,[[172,.050,.42],[405,.030,.32],[940,.012,.20],[1720,.006,.12]]);},
    "glass door open"(c,o){burst(c,o,1500,1.2,0,.030,.11);burst(c,o,330,.6,.04,.50,.070,{attack:.15});},
    "glass door shut"(c,o){burst(c,o,300,.6,0,.45,.060,{attack:.2});burst(c,o,190,.9,.42,.12,.20);ring(c,o,[[1180,.010,.10],[2300,.005,.06]],.43);},
    "door open"(c,o){burst(c,o,1900,2,0,.022,.08);ring(c,o,[[820,.016,.06],[1950,.008,.04]]);burst(c,o,420,.8,.07,.36,.060,{attack:.12});},
    "door shut"(c,o){burst(c,o,150,.8,0,.14,.26);tone(c,o,96,0,.16,.10,{to:70});burst(c,o,1800,2,.035,.022,.08);},
    doorbell(c,o){ring(c,o,[[659.3,.045,1.1],[1318.5,.011,.6]]);ring(c,o,[[523.3,.045,1.6],[1046.5,.011,.8]],.42);}};
  const LOOPS={lift:[[["lowpass",150,.7,.20]],[[49,.030],[98,.010]]],gate:[[["bandpass",230,.8,.16],["bandpass",1450,3,.012]],[[72,.022],[144,.010]]],fan:[[["lowpass",420,.5,.05]],[]]};
  return {
    surfaces:Object.keys(SURFACES),names:Object.keys(PLAY),
    play(name,{at=null,level=1}={}){
      if(!PLAY[name])throw Error("Unknown sound: "+name);
      const ctx=ready();if(!ctx)return false;
      const out=outlet(ctx,at,level);PLAY[name](ctx,out);setTimeout(out.free,4000);return true;
    },
    step(surface="stone",{run=false,size=1,at=null}={}){
      const ctx=ready();if(!ctx||ctx.currentTime>=last&&ctx.currentTime-last<.12)return false;last=ctx.currentTime;
      const kind=SURFACES[surface]||SURFACES.stone,k=(run?1.45:1)*(.55+.45*size)*vary(1,.18),out=outlet(ctx,at,k),[f,level]=kind.thump,[cut,q,rough,length]=kind.scuff;
      tone(ctx,out,vary(f/size**.5),0,.075,level,{to:f*.62});burst(ctx,out,vary(cut,.14),q,.004,length,rough);burst(ctx,out,vary(cut*1.15,.14),q,.062+Math.random()*.02,length*.8,rough*.55);
      if(kind.ring)ring(ctx,out,kind.ring);
      setTimeout(out.free,1800);return true;
    },
    loop(name,{at=null}={}){
      const make=LOOPS[name];if(!make)throw Error("Unknown sound: "+name);
      let parts=null,place=at,wanted=0;
      const start=()=>{
        const ctx=ready();if(!ctx)return;
        const gain=ctx.createGain(),nodes=[];gain.gain.value=0;gain.connect(ctx.destination);
        for(const [type,f,q,level] of make[0]){const s=ctx.createBufferSource(),b=ctx.createBiquadFilter(),g=ctx.createGain();s.buffer=hiss(ctx);s.loop=true;b.type=type;b.frequency.value=f;b.Q.value=q;g.gain.value=level;s.connect(b);b.connect(g);g.connect(gain);s.start(0,Math.random());nodes.push(s);}
        for(const [f,level] of make[1]){const o=ctx.createOscillator(),g=ctx.createGain();o.frequency.value=f;g.gain.value=level;o.connect(g);g.connect(gain);o.start();nodes.push(o);}
        parts={ctx,gain,nodes};
      };
      const end=()=>{if(!parts)return;const {ctx,gain,nodes}=parts;parts=null;gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.setTargetAtTime(0,ctx.currentTime,.12);for(const n of nodes)n.stop(ctx.currentTime+.8);setTimeout(()=>gain.disconnect(),1000);};
      const api={
        level(q,where=place){
          wanted=q;place=where;if(!enabled()){end();return;}
          if(!parts)start();if(!parts)return;
          const ear=listener();let loud=q;if(place&&ear)loud/=1+(Math.hypot(place[0]-ear.at[0],place[1]-ear.at[1],place[2]-ear.at[2])/2.6)**2;
          parts.gain.gain.setTargetAtTime(loud,parts.ctx.currentTime,.10);
        },
        stop:end,get running(){return Boolean(parts);},get wanted(){return wanted;}};
      return api;
    }};
}
