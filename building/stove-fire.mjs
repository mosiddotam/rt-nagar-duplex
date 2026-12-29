// The working burner of the kitchen: a ring of small gas flames and the steam from the pot above it.
// Two draw calls, no light source, no picture files. Metres, three.js world axes.
import * as THREE from "three";

const FLAMES=24,LENGTH=.067,WIDTH=.0170; // one flame at full gas, before it leans out under the pot
const TRAY=.0135,SHINE=.092;               // depth of the black glass below the flames, and how far their blue light reaches on it
const RISE=.52,SPREAD=.30;               // height of the steam and its width at the top
// Sideways and forward shift, share of the height, seed: sheets that turn towards whoever looks.
const SHEETS=[[0,0,1,.37],[.016,-.010,.82,4.19],[-.014,.012,.90,8.83],[.004,.018,.66,13.61]];

// The pattern repeats after 32 cells, so it can move for ever without losing precision.
const NOISE=`float hash(vec2 p){p=mod(p,32.);p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
  float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}`;

function sheets(count,attributes,uniforms,vertexShader,fragmentShader,position,reach){
  const plane=new THREE.PlaneGeometry(1,1).translate(0,.5,0),geometry=new THREE.InstancedBufferGeometry();
  geometry.index=plane.index;geometry.setAttribute("position",plane.getAttribute("position"));
  for(const [name,size,values] of attributes)geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(values),size));
  geometry.instanceCount=count;geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,reach/2,0),reach);
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
    blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,uniforms,vertexShader,fragmentShader});
  const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...position);mesh.renderOrder=2;return mesh;
}

// at: middle of the ring, at the height where the gas comes out. radius: of that ring. pot_top: where the steam leaves the pot.
export function createStoveFire({at,radius,pot_top}){
  const ring=Array.from({length:FLAMES},(_,i)=>[i/FLAMES*Math.PI*2,(i*7.31)%19]).flat();ring.push(0,-1); // the last sheet lies flat: the light of the ring on the tray
  const flames=sheets(FLAMES+1,[["place",2,ring]],{clock:{value:0},gas:{value:0},radius:{value:radius}},
    `attribute vec2 place;uniform float gas,radius,clock;varying vec2 at;varying float seed,along;
    void main(){
      at=position.xy;seed=place.y;
      vec3 out3=vec3(cos(place.x),0.,sin(place.x));
      float beat=1.+.07*sin(clock*17.+seed*5.)+.05*sin(clock*29.+seed*11.);
      // They fan out under the pot to its edge and only there turn up, so they can be seen from standing height.
      float s=position.y,len=${LENGTH}*(.42+.58*gas)*beat;
      vec3 spine=out3*(radius+len*(1.02*s-.22*s*s))+vec3(0.,len*(.12*s+.30*s*s),0.);
      vec3 axis=normalize(out3*(1.02-.44*s)+vec3(0.,.12+.60*s,0.));
      vec3 foot=(modelMatrix*vec4(spine,1.)).xyz,look=normalize(cameraPosition-foot);
      vec3 aside=cross(axis,look);float flat_=length(aside);aside/=max(flat_,.001);along=flat_;
      foot+=aside*position.x*${WIDTH};
      if(seed<0.){along=1.;foot=(modelMatrix*vec4(position.x*${SHINE*2},-${TRAY},(position.y-.5)*${SHINE*2},1.)).xyz;}
      gl_Position=projectionMatrix*viewMatrix*vec4(foot,1.);
    }`,
    `varying vec2 at;varying float seed,along;uniform float gas,clock;
    void main(){
      float y=at.y,x=abs(at.x)*2.;
      // The colours are the ones on the screen, untouched by the exposure of the room: a gas flame has to stay blue by day and by night.
      if(seed<0.){
        float r=length(vec2(at.x,at.y-.5))*2.,glow=smoothstep(.40,.56,r)*pow(1.-smoothstep(.44,1.,r),2.)*smoothstep(0.,.25,gas)*gas;
        gl_FragColor=vec4(vec3(.03,.16,.62)*glow*.62,glow*.10);return;
      }
      float body=sqrt(max(0.,1.-y))*(.55+.45*smoothstep(0.,.20,y));
      float edge=1.-x/max(body,.001);
      float hull=smoothstep(0.,.35,edge)*smoothstep(0.,.04,y);
      // Dark blue where the gas comes out, clear blue above, violet and thinner towards the tip; a lighter cone sits inside.
      vec3 color=mix(vec3(.015,.075,.48),vec3(.07,.33,.98),smoothstep(.05,.42,y));
      color=mix(color,vec3(.20,.24,.88),smoothstep(.55,1.,y));
      float cone=smoothstep(0.,.6,1.-x/max(.50*(1.-y/.60),.001))*step(y,.60)*smoothstep(.10,.30,y);
      color=mix(color,vec3(.34,.68,1.),cone*.75);
      float strength=hull*(1.-.60*smoothstep(.50,1.,y))*smoothstep(0.,.25,gas)*mix(.65,1.,along);
      gl_FragColor=vec4(color*strength,strength*.80);
    }`,at,.09);
  const steam=sheets(SHEETS.length,[["place",2,SHEETS.flatMap(s=>[s[0],s[1]])],["shape",2,SHEETS.flatMap(s=>[s[2],s[3]])]],
    {clock:{value:0},mist:{value:0},light:{value:1}},
    `attribute vec2 place,shape;varying vec2 at;varying float seed;
    void main(){
      at=position.xy;seed=shape.y;
      vec3 foot=(modelMatrix*vec4(place.x,0.,place.y,1.)).xyz,look=cameraPosition-foot;
      vec2 aside=normalize(vec2(look.z,-look.x)+vec2(1e-5,0.));
      foot.xz+=aside*position.x*${SPREAD};foot.y+=position.y*${RISE}*shape.x;
      gl_Position=projectionMatrix*viewMatrix*vec4(foot,1.);
    }`,
    `varying vec2 at;varying float seed;uniform float clock,mist,light;
    ${NOISE}
    void main(){
      float y=clamp(at.y,0.,1.),rise=mod(clock*.62,32.);
      // The column drifts to and fro, more so the higher it gets, and opens out.
      float sway=(noise(vec2(seed*3.7,y*1.7-rise*.5))-.5)*.62*y+(noise(vec2(seed*9.1,y*4.5-rise))-.5)*.20*y;
      float wide=mix(.13,.40,pow(y,.75)),u=(at.x-sway)/wide;
      vec2 p=vec2(u*1.15+seed,y*2.6/(.55+y*.6)-rise);
      p.x+=(noise(p*1.3+vec2(seed,0.))-.5)*1.3;
      float veil=1.-abs(2.*noise(p)-1.),fine=1.-abs(2.*noise(p*2.1+vec2(3.7,mod(-rise*1.1,32.)))-1.);
      float wisp=pow(veil,2.2)*.7+pow(fine,3.)*.45*smoothstep(.02,.3,y);
      float soft=pow(max(0.,1.-u*u),1.4)*smoothstep(0.,.07,y)*pow(1.-y,1.25);
      float strength=wisp*soft*mist*.34;
      gl_FragColor=vec4(vec3(1.32,1.30,1.27)*light,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      gl_FragColor=vec4(gl_FragColor.rgb*strength,strength);
    }`,pot_top,RISE);
  const object=new THREE.Group();object.name="stove fire";object.add(flames,steam);object.visible=false;
  return {object,
    // flame and steam from 0 to 1, seconds: a running clock. light: how bright the room is, so that the steam does not glow at night.
    update(flame,mist,seconds,light=1){
      flames.visible=flame>0;steam.visible=mist>0;object.visible=flames.visible||steam.visible;
      const f=flames.material.uniforms,s=steam.material.uniforms;
      f.gas.value=flame;f.clock.value=seconds%62.831853;s.mist.value=mist;s.clock.value=seconds%51.612903;s.light.value=light;
    },
    dispose(){for(const mesh of [flames,steam]){mesh.geometry.dispose();mesh.material.dispose();}}};
}