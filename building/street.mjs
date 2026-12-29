// street.mjs: the street front of the building: road, gate, front, trees. Notes and source with comments: README.md, street.src.mjs (not loaded).
import {createGate,AREA,START,COLLIDERS,G,HINGE,surface} from "./street-gate.mjs";
export {START as STREET_START} from "./street-gate.mjs";
export const STREET_PLACES=[{label:"Street",street:true,position:START.position,yaw:START.yaw,pitch:START.pitch,view:START.view}];
export const SUN={azimuth:236,elevation:47.9,colour:[1,.97,.90],strength:4.6};
const WEIGHTS={day:{day:1.13,dusk:0,lamp:0,sun:1.13,glow:0,env:1},evening:{day:0,dusk:.17,lamp:1,sun:0,glow:1,env:1},night:{day:0,dusk:.036,lamp:.92,sun:0,glow:.9,env:1}};
const SHADE=.32;
const GLOW={glow_led:6,glow_arch:1.9,glow_star:.32,glow_room:6,glow_shade:3.2,glow_street:26,glow_warm:4};
const COMMON=/* glsl */`
precision highp float;precision highp sampler2DShadow;
uniform sampler2DShadow uNear,uFar,uBody;uniform mat4 uNearM,uFarM,uBodyM;uniform vec3 uSunDir,uSun;uniform float uBodyOn,uDay,uDusk,uLamp;uniform vec3 uDuskCol;
uniform samplerCube uEnvHigh,uEnvLow;uniform vec3 uLowAt;
float tap(sampler2DShadow map,vec3 q,float r,float turn){float s=0.;for(int i=0;i<4;i++){float a=turn+float(i*2+1)*2.39996,l=sqrt((float(i*2+1)+.5)/8.)*r;s+=textureGrad(map,vec3(q.xy+l*vec2(cos(a),sin(a)),q.z),vec2(0.),vec2(0.));}if(s<.01||s>3.99)return s*.25;for(int i=0;i<4;i++){float a=turn+float(i*2)*2.39996,l=sqrt((float(i*2)+.5)/8.)*r;s+=textureGrad(map,vec3(q.xy+l*vec2(cos(a),sin(a)),q.z),vec2(0.),vec2(0.));}return s*.125;}
float sunlight(vec3 p,vec3 g){
  float turn=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))*6.2832,s=1.;
  vec3 q=(uNearM*vec4(p+g*.012,1.)).xyz;
  if(all(greaterThan(q,vec3(.003)))&&all(lessThan(q,vec3(.997))))s=tap(uNear,vec3(q.xy,q.z-.00016),.00055,turn);
  else{q=(uFarM*vec4(p+g*.05,1.)).xyz;if(all(greaterThan(q,vec3(.002)))&&all(lessThan(q,vec3(.998))))s=tap(uFar,vec3(q.xy,q.z-.0004),.00050,turn);}
  if(uBodyOn>.5&&s>0.){q=(uBodyM*vec4(p+g*.01,1.)).xyz;if(all(greaterThan(q,vec3(.01)))&&all(lessThan(q,vec3(.99))))s*=tap(uBody,vec3(q.xy,q.z-.003),.0060,turn);}
  return s;
}
vec3 mirrored(vec3 p,vec3 r,float rough){
  float m=rough*6.5,h=smoothstep(-9.6,-8.2,p.y);vec3 o=vec3(0.);if(h>0.)o=textureLod(uEnvHigh,r,m).rgb;if(h>=1.)return o;
  vec3 a=vec3(-9.8,-12.15,-50.),b=vec3(-.7,60.,30.),q=clamp(p,a+.02,b-.02),s=max((b-q)/r,(a-q)/r);return mix(textureLod(uEnvLow,q+r*min(min(s.x,s.y),s.z)-uLowAt,m).rgb,o,h);
}
vec3 split(vec3 f0,float rough,float nv){vec4 r=rough*vec4(-1.,-.0275,-.572,.022)+vec4(1.,.0425,1.04,-.04);float a=min(r.x*r.x,exp2(-9.28*nv))*r.x+r.y;vec2 ab=vec2(-1.04,1.04)*a+r.zw;return f0*ab.x+ab.y;}`;
const OWN=COMMON+/* glsl */`uniform float uShade,uCalm,uEve,uGlass,uRoom[6],uOpen[6],uTv;uniform vec4 uPane;const vec3 DUST=vec3(.335,.250,.172);
#ifdef CALM
float lamped(vec3 p){return 1.;}
vec3 tele(vec3 p,vec3 n){return vec3(0.);}
vec4 opposite(vec3 p){return vec4(1.);}
#else
float lamped(vec3 p){float y=-p.z,f=floor((p.y+9.03)/3.);return p.x>.05&&p.x<6.3&&f>=0.&&f<3.&&(y>.15&&y<4.08||y>6.68&&y<10.5)?uRoom[int(f)*2+(y>5.3?1:0)]:1.;}
vec3 tele(vec3 p,vec3 n){if(uTv<=0.||p.x<.2||p.x>4.4||p.y<-3.03||p.y>-.28||p.z>-6.7||p.z<-10.5)return vec3(0.);vec3 d=vec3(3.9,-1.9,-7.1)-p;return vec3(.42,.60,1.)*uTv*(.35+.65*max(dot(n,normalize(d)),0.))/(.8+dot(d,d));}
const vec4 WINDOW[6]=vec4[6](vec4(-9.95,-7.85,-8.47,-6.30),vec4(-9.55,-7.95,-10.65,-9.35),vec4(12.35,14.75,-10.80,-9.35),vec4(15.45,17.05,-8.47,-6.25),vec4(.88,1.92,-10.73,-9.20),vec4(5.08,6.12,-10.73,-9.20));
vec4 opposite(vec3 p){if(p.x<-14.6&&p.x>-15.2)for(int i=0;i<6;i++){vec4 w=WINDOW[i]+vec4(-.03,.03,-.03,.03);if(-p.z>w.x&&-p.z<w.y&&p.y>w.z&&p.y<w.w)return vec4(i==1||i==3?vec3(.62,1.02,1.75):vec3(1.),uOpen[i]);}return vec4(1.);}
#endif
float roomly(vec3 p){float y=-p.z;return uGlass>0.&&p.x>.19&&p.x<6.3&&p.y>-9.05&&p.y<2.8&&y>.15&&y<10.5&&(y<4.08||y>6.68)?mix(1.,mix(uPane.z,uPane.w,smoothstep(.1,2.2,p.x-.2)),uGlass):1.;}`;
const HAZE=/* glsl */`uniform float uVeil;varying vec3 vWay;
vec3 hazy(vec3 c){if(uVeil<=0.)return c;float h=normalize(vWay).y,blue=clamp((c.b-c.r)/max(c.b,1e-4)*1.8,0.,1.);
  vec3 air=mix(mix(vec3(0.839,0.906,1.035),vec3(0.459,0.581,0.855),clamp((h-.12)/.134,0.,1.)),vec3(0.330,0.487,0.860),clamp((h-.254)/.098,0.,1.));c=mix(c,air,uVeil*blue*(1.-smoothstep(.34,.52,h)));
  return mix(c,vec3(0.839,0.906,1.035),uVeil*.20*smoothstep(-.07,.10,h)*(1.-smoothstep(.13,.27,h)));}
`;
const LEAFY=/* glsl */`
vec3 calmed(vec3 c,float much){float l=dot(c,vec3(.2126,.7152,.0722)),green=smoothstep(.0,.12,(c.g-max(c.b,c.r*.97))/max(c.g,1e-3));vec3 dull=l*mix(vec3(.80,1.,.50)*.56,vec3(.60,1.,.42)*.74,uEve),petal=mix(vec3(l),c,.86)*.88;return mix(c,mix(petal,mix(c*.6,dull,.82),green),much);}`;
const SOFTER="float shadeOf(vec3 e){return 1.+uShade*(1.-smoothstep(.10,.50,dot(e,vec3(.2126,.7152,.0722))));}";
const TAIL=`
#include <tonemapping_fragment>
#include <colorspace_fragment>
`;
const WIND=/* glsl */`
#ifdef CALM
vec3 swayed(vec3 p,float t){return vec3(0.);}
#else
vec3 swayed(vec3 p,float t){float h=clamp((p.y+10.4)/7.,0.,1.2),g=.35+.65*smoothstep(-.3,.9,sin(t*.23-p.x*.06+p.z*.045)+.5*sin(t*.61+p.z*.11+1.7)),a=t*1.05+p.x*.35-p.z*.28,b=t*1.65+p.x*.9+p.z*.7+p.y*.5;
  return (vec3(.6+.7*sin(a),0.,.35*sin(a*.83+1.))*.045+vec3(sin(b),.45*sin(b*1.3+2.),cos(b*.9))*.022)*h*sqrt(h)*g;}
#endif
`;
const VERTEX=WIND+/* glsl */`
uniform float uTime;
uniform vec4 uRange;uniform float uTop,uShade;attribute vec4 _tint,_l0,_l1;
centroid varying vec2 vUv;centroid varying vec3 vTint,vN,vPos,vDay,vLamp;centroid varying float vDusk;flat varying int vMat;
void main(){vUv=uv;vTint=_tint.rgb*_tint.rgb;vMat=int(_tint.a*255.+.5);vec4 a=_l0/uTop,b=_l1/uTop;a*=a;b*=b;vDay=a.rgb*uRange.x;vDusk=a.a*uRange.y;vLamp=b.rgb*uRange.z;
  vN=mat3(modelMatrix)*normal;vec4 p=modelMatrix*vec4(position,1.);if(vMat==BARK&&p.x<.3)p.xyz+=swayed(p.xyz,uTime);vPos=p.xyz;vDay*=1.+uShade*(1.-smoothstep(-3.2,-1.2,p.x));gl_Position=projectionMatrix*viewMatrix*p;}`;
const SOLID=/* glsl */`
uniform sampler2DArray uSurf,uBump;uniform vec4 uMat[COUNT];uniform vec2 uKind[COUNT];uniform float uGlow;
centroid varying vec2 vUv;centroid varying vec3 vTint,vN,vPos,vDay,vLamp;centroid varying float vDusk;flat varying int vMat;
float hash(vec2 p){vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float soft(vec2 p){vec2 i=floor(p),f=p-i;f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
void main(){
  vec4 m=uMat[vMat];vec2 k=uKind[vMat];vec3 g=normalize(vN),n=g,c=vTint,v=normalize(cameraPosition-vPos);if(k.x>1.5&&k.x<2.5&&dot(g,v)<0.){g=-g;n=g;}float rough=m.z;
  vec3 at=vec3(vUv,max(m.x,0.));vec4 t=texture(uSurf,at);vec2 b=texture(uBump,at).rg*2.-1.;vec3 dp=dFdx(vPos),dq=dFdy(vPos);vec2 du=dFdx(vUv),dv=dFdy(vUv);
  if(k.x>.5&&k.x<1.5){
    vec3 pale=mix(c,vec3(.80,.74,.64),.75),light=c*k.y;float glow=uGlow;if(uEve>0.){vec4 w=opposite(vPos);light*=w.rgb;glow*=lamped(vPos)*w.a;}float s0=uSun.r>0.&&dot(g,uSunDir)>0.?sunlight(vPos,g)*dot(g,uSunDir):0.,sky=1.;
    if(vMat==STAR){vec2 q=vUv-.5,a=abs(q),b=abs(vec2(q.x-q.y,q.x+q.y))*.70711;float deep=max(max(.0905-max(a.x,a.y),.0905-max(b.x,b.y)),0.);
      pale=texture(uSurf,vec3(vPos.zy/1.9,STONE)).rgb*vec3(1.52,1.36,1.09);sky=1.-.5*exp(-deep/.016);light=pale*vec3(1.,.79,.55)*k.y*(.22+2.3*exp(-deep/.0075)+1.15*exp(-deep/.030))*(1.-5.5*clamp(q.y,-.09,.09));}
    gl_FragColor=vec4(mix(pale*((vDay*uDay+vDusk*uDusk*uDuskCol)*sky+uSun*s0),light,glow),1.);${TAIL} return;}
  if(m.x>=0.){
    c*=t.rgb*m.w;rough=t.a;vec3 tp=cross(dq,g),tq=cross(g,dp),T=tp*du.x+tq*dv.x,B=tp*du.y+tq*dv.y;float s=max(dot(T,T),dot(B,B));
    if(s>0.){s=inversesqrt(s);n=normalize(g+(T*b.x+B*b.y)*s*.9);}
  }
  float dust=0.;
#ifdef DUSTY
  {float a=soft(vPos.xz*2.3)*.6+soft(vPos.xz*9.7)*.4;dust=clamp(.05+smoothstep(.45,.95,g.y)*(.10+.30*a)+(1.-smoothstep(-12.02,-11.50,vPos.y))*(.20+.55*a),0.,.8)*(1.-.42*uEve)*mix(.60,1.,smoothstep(.02,.09,dot(c,vec3(.2126,.7152,.0722))));c=mix(c,mix(DUST*.95,vec3(.235,.232,.225),uEve),dust);rough=mix(rough,.92,dust);}
#else
  if(vPos.y<-11.85&&vPos.x<-.93&&g.y>.6){
    vec2 q=vec2(vPos.x,-vPos.z);bool road=q.x<-2.6&&q.x>-8.6;float far=length(cameraPosition-vPos),fine=soft(q*13.+3.),a=soft(q*.8)*.48+soft(q*3.3+7.)*.32+fine*.20,swept=smoothstep(-.5,.5,q.y)*(1.-smoothstep(10.1,11.1,q.y))*step(-3.4,q.x);
    float side=road?min(-2.6-q.x,q.x+8.6):q.x>-2.6?min(q.x+2.6,-.93-q.x)+.10:min(-8.6-q.x,q.x+9.8)+.10,band=exp(-side/(road?.30:.17));
    if(vMat==LINE_ID)c=mix(c,vec3(.125,.122,.118),.92*smoothstep(.49,.61,a));
    else if(vMat==KERB_ID&&(abs(q.x+2.52)<.12||abs(q.x+8.68)<.12))c=mix(c,vec3(.34,.32,.29),.22+.60*smoothstep(.42,.60,a));
    dust=clamp(.88*smoothstep(.16,.62,band*(.45+1.15*a))+.30*smoothstep(.44,.72,a),0.,.9)*(1.-.62*swept)*clamp((-.93-q.x)/.35,0.,1.)*(1.-.34*uEve);
    c=mix(c,DUST*(.80+.40*fine),dust);rough=mix(rough,.95,dust);n=normalize(mix(n,g,dust*.6));
    vec2 u=q/.16,cell=floor(u),r=vec2(hash(cell),hash(cell+19.7));float blue=1.-smoothstep(1.5,4.2,distance(q,vec2(-8.6,14.2))),red=1.-smoothstep(1.5,4.6,distance(q,vec2(-8.6,28.7))),pix=length(dp)+length(dq);
    if(pix<.05&&hash(cell+5.3)<(.022+.20*band)*(1.-.75*swept)+.42*max(blue,red)){
      vec2 w=(u-cell-.5-(r-.5)*.5)*.16;float t0=r.x*6.283,s0=.016+.015*r.y;w=vec2(cos(t0)*w.x+sin(t0)*w.y,cos(t0)*w.y-sin(t0)*w.x)/vec2(s0,s0*(.40+.25*r.x));
      vec3 leaf=mix(vec3(.17,.10,.040),vec3(.27,.21,.065),r.y);if(r.y<.86*blue)leaf=vec3(.30,.21,.44);if(r.y<.86*red)leaf=vec3(.50,.115,.030);c=mix(c,leaf,(1.-smoothstep(.80,1.15,length(w)))*(1.-smoothstep(.015,.05,pix)));}
  }
#endif
  vec3 E=vDay*uDay+vDusk*uDusk*uDuskCol+vLamp*uLamp*(uEve>0.?lamped(vPos):1.);
#ifndef DUSTY
  if(uEve>0.)E+=tele(vPos,g);
#endif
#ifdef DUSTY
  E*=1.+.55*uEve*(1.-smoothstep(.06,.14,uDusk))*(1.-smoothstep(3.2,3.8,distance(vPos.xz,vec2(-7.58,10.4))));
#endif
  vec3 open=normalize(g+vec3(0.,.55,0.));E*=clamp(1.+.75*(dot(n,open)-dot(g,open)),.35,1.6);
  float inner=roomly(vPos);E*=inner;
  float lit=0.,nl=max(dot(n,uSunDir),0.);if(uSun.r>0.&&dot(g,uSunDir)>0.)lit=sunlight(vPos,g)*nl*(inner<1.?.55:1.);
  if(k.x>1.5&&k.x<2.5&&uSun.r>0.&&dot(g,uSunDir)<=0.)E+=.35*uSun*sunlight(vPos,-g)*-dot(g,uSunDir)*vec3(1.1,1.15,.5);
  float metal=m.y,nv=max(dot(n,v),.02);vec3 f0=mix(vec3(.04),c,metal),r=reflect(-v,n),h=normalize(uSunDir+v);
  float a=max(rough*rough,.003),nh=max(dot(n,h),0.),d=nh*nh*(a*a-1.)+1.,spec=min(a*a/(3.14159*d*d)*.25/max(nl+nv-nl*nv,.1),12.);
  float seen=clamp(dot(E,vec3(.2126,.7152,.0722))*(uDay>0.?3.2:7.),.10,1.);
  vec3 o=c*(1.-metal*.8)*(E+uSun*lit)+split(f0,rough,nv)*mirrored(vPos,r,rough)*seen+f0*uSun*lit*spec*3.14159*.5;
  if(k.x>2.5&&k.x<3.5){float gv=dot(g,v),f=(.04+.96*pow(1.-clamp(gv,0.,1.),5.))*smoothstep(-.02,.10,gv)*seen*(1.-.8*dust);o=mix(o,mirrored(vPos,reflect(-v,g),.03),f*.85)+uSun*lit*pow(max(dot(g,h),0.),900.)*6.*(1.-.8*dust);}
  gl_FragColor=vec4(o,1.);${TAIL}
}`;
const CLEAR=/* glsl */`
uniform vec4 uMat[COUNT];uniform vec2 uKind[COUNT];centroid varying vec2 vUv;centroid varying vec3 vTint,vN,vPos,vDay,vLamp;centroid varying float vDusk;flat varying int vMat;
void main(){
  vec2 k=uKind[vMat];vec3 g=normalize(vN),v=normalize(cameraPosition-vPos);if(dot(g,v)<0.)g=-g;vec3 E=vDay*uDay+vDusk*uDusk*uDuskCol+vLamp*uLamp*(uEve>0.?lamped(vPos):1.);
  E*=roomly(vPos);if(uEve>0.)E+=tele(vPos,vec3(-1.,0.,0.))*1.6;
  if(k.x>4.5&&k.x<5.5){float f=1.-abs(dot(g,v));gl_FragColor=vec4(vTint*(E+.18*uSun*sunlight(vPos,uSunDir)),1.);${TAIL} float a=mix(.42,.86,f*f);gl_FragColor=vec4(gl_FragColor.rgb*a,a);return;}
  if(k.x>7.5){gl_FragColor=vec4(0.,0.,0.,vTint.r);return;}
  vec4 film=vec4(0.);if(k.x>5.5&&k.x<6.5){gl_FragColor=vec4(DUST*(E+uSun*max(dot(g,uSunDir),0.)*sunlight(vPos,g)),1.);${TAIL} film=vec4(gl_FragColor.rgb,.10+.10*max(g.y,0.));}
  if(uGlass>0.&&k.x<4.5&&abs(vPos.x-.032)<.03&&vPos.y>-9.){
    float y=-vPos.z,side=step(5.3,y);if(y<3.9&&y>.3||y>6.9){
      vec2 q=vec2(floor(vPos.y/3.),side*3.+(side>.5?step(8.04,y)+step(9.16,y):step(1.52,y)+step(2.73,y))),a=fract(sin(vec2(dot(q,vec2(12.99,78.23)),dot(q,vec2(39.35,11.14))))*43758.5);
      vec3 w=normalize(g+vec3(0.,(a.x-.5)*.012+(vUv.y-.5)*.012,(a.y-.5)*.016+(vUv.x-.5)*.018)),r=reflect(-v,w);float b=uPane.x+(1.-uPane.x)*pow(1.-clamp(dot(w,v),0.,1.),5.);
      vec3 far=vPos+r*min((vPos.x+12.5)/max(-r.x,1e-3),70.)-vec3(-3.2,-5.2,-5.3);vec3 seen=textureLod(uEnvHigh,far,0.).rgb,shine=vec3(0.);float nh=max(dot(w,normalize(uSunDir+v)),0.);if(nh>.998)shine=uSun*(pow(nh,50000.)*70.+pow(nh,3000.)*.35)*sunlight(vPos,g);
      gl_FragColor=vec4((seen*b+shine)*uGlass,1.);${TAIL}gl_FragColor.a=1.-pow(max(0.,(1.-mix(.07,b,uGlass))*(1.-mix(.035,uPane.y,uGlass))),.4545);return;}}
  float f=.04+.96*pow(1.-clamp(dot(g,v),0.,1.),5.);f=min(1.,f*(k.x>5.5?1.:1.75));vec3 h=normalize(uSunDir+v);
  gl_FragColor=vec4(mirrored(vPos,reflect(-v,g),0.)+uSun*pow(max(dot(g,h),0.),1800.)*30.*sunlight(vPos,g),1.);${TAIL}
  float dark=k.x>5.5?(k.x>6.5?.12:.55):.035,over=film.a*(1.-f);gl_FragColor=vec4(gl_FragColor.rgb*f+film.rgb*over,1.-(1.-f)*(1.-dark)*(1.-film.a));
}`;
const LEAF_V=WIND+/* glsl */`
uniform vec4 uRange;uniform float uTop,uTime,uShade;attribute vec4 _tint,_l0,_l1;varying vec2 vUv;varying vec3 vTint,vN,vPos,vE;varying float vDeep;
#ifdef CROWN
flat varying float vWood;varying float vSun;precision highp sampler2DShadow;uniform sampler2DShadow uNear,uFar;uniform mat4 uNearM,uFarM;uniform vec3 uSunDir,uSun;
float sunAt(vec3 p){if(uSun.r<=0.)return 0.;vec3 q=(uNearM*vec4(p,1.)).xyz;if(all(greaterThan(q,vec3(.003)))&&all(lessThan(q,vec3(.997))))return texture(uNear,vec3(q.xy,q.z-.00016));
  q=(uFarM*vec4(p,1.)).xyz;return all(greaterThan(q,vec3(.002)))&&all(lessThan(q,vec3(.998)))?texture(uFar,vec3(q.xy,q.z-.0004)):1.;}
#endif
uniform float uDay,uDusk,uLamp;uniform vec3 uDuskCol;
void main(){vUv=uv;vTint=_tint.rgb*_tint.rgb*1.6;vec4 a=_l0/uTop,b=_l1/uTop;a*=a;vE=a.rgb*uRange.x*uDay+a.a*uRange.y*uDusk*uDuskCol+b.rgb*b.rgb*uRange.z*uLamp;vN=normal;vec4 p=modelMatrix*vec4(position,1.);vE+=a.rgb*uRange.x*uDay*uShade*(1.-smoothstep(-3.2,-1.2,p.x));float mark=floor(_tint.a*255.+.5),w=mark<128.?_tint.a*40.:0.;vDeep=max(0.,mark-128.)/127.;
#ifdef CROWN
  w=0.;vSun=sunAt(p.xyz+uSunDir*.036);vWood=mark<128.?1.:0.;if(vWood>.5)vDeep=mark/127.;
#endif
  vec3 q=p.xyz*.9+w;
  p.xyz+=b.a*vec3(sin(uTime*1.1+q.y+q.x*.6),.5*sin(uTime*1.7+q.x+q.z),sin(uTime*.9+q.y*.8+q.z*.7))*.028;
#ifdef CROWN
  p.xyz+=swayed(p.xyz,uTime);
#endif
  vPos=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}`;
const LEAF_F=/* glsl */`
#ifdef CROWN
#define LOWEST .08
#else
#define LOWEST .28
#endif
uniform sampler2D uLeaves;varying vec2 vUv;varying vec3 vTint,vN,vPos,vE;varying float vDeep;
#ifdef CROWN
flat varying float vWood;varying float vSun;
#endif
void main(){
  vec2 q=vUv*vec2(textureSize(uLeaves,0)),dx=dFdx(q),dy=dFdy(q);float m=max(0.,.5*log2(max(1e-9,max(dot(dx,dx),dot(dy,dy)))));vec4 t=texture2D(uLeaves,vUv);float a=t.a*(1.+min(m,5.)*(vUv.y<.2?LOWEST:.28));a=clamp((a-.5)/max(fwidth(a),.02)+.5,0.,1.);
  vec3 v=normalize(cameraPosition-vPos),flat_=cross(dFdx(vPos),dFdy(vPos));flat_/=max(length(flat_),1e-12);
#ifdef CROWN
  a=max(a*smoothstep(.10,.18,abs(dot(flat_,v))),vWood);
#else
  a*=smoothstep(.17,.22,abs(dot(flat_,v)));
#endif
  if(a<.06)discard;
  vec3 n=normalize(vN);float l=dot(n,uSunDir),through=pow(max(dot(-v,uSunDir),0.),3.);
#ifdef CROWN
  float s=vSun;
#else
  float s=uSun.r>0.?sunlight(vPos,uSunDir*3.):0.;
#endif
#ifdef CROWN
  vec3 own=t.rgb*vTint;float wide=dot(own,vec3(.2126,.7152,.0722)),leafy=smoothstep(.0,.12,(own.g-max(own.b,own.r*.97))/max(own.g,1e-3));own=mix(own,mix(mix(vec3(wide),own,.9)*.95,mix(own,wide*vec3(.86,1.03,.50),mix(.30,.62,uCalm)),leafy)*mix(1.,.74,uCalm*leafy),1.-vWood);if(vWood>.5)own=vTint;
  {float violet=smoothstep(.10,.35,(own.b-own.g)/max(own.b,1e-3))*(1.-vWood)*(1.-uEve)*uCalm,w=dot(own,vec3(.2126,.7152,.0722));own=mix(own,max(vec3(0.),w+(own-w)*1.45)*vec3(1.,.97,1.06),violet);}
  own*=1.-.55*vDeep*(1.-.45*uEve);vec3 pass=vec3(1.1,1.15,.45)*(1.-.35*uCalm)*(.22+.5*through)*(1.-vWood);
  vec3 scattered=uEve*(vE*.55+vec3(.034,.042,.026));
  gl_FragColor=vec4(own*(vE*1.12+scattered+uSun*s*(clamp(l*.75+.25,0.,1.)*.85+pass)),a);${TAIL}return;
#endif
  gl_FragColor=vec4(calmed(t.rgb*vTint,uCalm*(1.-.40*uEve))*(1.-.62*vDeep*uCalm*(1.-.50*uEve))*(vE*1.12+uSun*s*(clamp(l*.75+.25,0.,1.)*.85+vec3(1.1,1.15,.45)*(1.-.35*uCalm)*(.22+.5*through))),a);${TAIL}
}`;
async function merge({a,b,size,leaf}){
  const read=async f=>{const i=await createImageBitmap(f,{imageOrientation:"flipY",premultiplyAlpha:"none",colorSpaceConversion:"none"}),w=size||i.width,h=size||i.height,c=typeof OffscreenCanvas==="undefined"?Object.assign(document.createElement("canvas"),{width:w,height:h}):new OffscreenCanvas(w,h),x=c.getContext("2d",{willReadFrequently:true});x.drawImage(i,0,0,w,h);i.close?.();return x.getImageData(0,0,w,h);};
  const [c,d]=[await read(a),await read(b)],n=c.width*c.height,o=new Uint8Array(c.data.buffer),e=d.data;if(leaf){for(let i=0;i<n;i++)o[i*4+3]=e[i*4];return {width:c.width,height:c.height,colour:o};}
  const bump=new Uint8Array(n*2);for(let i=0;i<n;i++){o[i*4+3]=e[i*4+2];bump[i*2]=e[i*4];bump[i*2+1]=e[i*4+1];}return {width:c.width,height:c.height,colour:o,bump};
}
function helper(){
  let worker=null,url=null,n=0;const open=new Map(),alone=()=>{worker?.terminate();worker=null;for(const [,q] of open)merge(q.job).then(q.yes,q.no);open.clear();};
  try{url=URL.createObjectURL(new Blob([`${merge}\nonmessage=async e=>{try{const r=await merge(e.data.job);postMessage({id:e.data.id,r},[r.colour.buffer,...r.bump?[r.bump.buffer]:[]]);}catch(x){postMessage({id:e.data.id,bad:String(x)});}};`],{type:"text/javascript"}));
    worker=new Worker(url);worker.onerror=e=>{e.preventDefault?.();alone();};worker.onmessage=({data})=>{const q=open.get(data.id);if(!q)return;open.delete(data.id);if(data.bad)merge(q.job).then(q.yes,q.no);else q.yes(data.r);};}catch{worker=null;}
  return {merge:job=>worker?new Promise((yes,no)=>{open.set(++n,{job,yes,no});worker.postMessage({id:n,job});}):merge(job),end(){worker?.terminate();worker=null;open.clear();if(url)URL.revokeObjectURL(url);}};
}
export function createStreet({THREE,loader,renderer,scene,camera,state=null,outside=()=>null,casters=()=>[],people=()=>[],notify=()=>{},play=()=>{},free=()=>true,base="./assets/street/",leaves="./assets/outside/",version="",coming=()=>false,shadows=[4096,4096]}){
  const group=new THREE.Group();group.name="street front";group.visible=false;
  const gate=createGate({say:notify,play,free}),v=version?`?v=${version}`:"",nodes=new Map(),trash=[],keep=o=>(trash.push(o),o),at=(x,y,z)=>new THREE.Vector3(x,z,-y);
  let calm=false,life=null,coming_=null,ready=false,loading=null,info=null,shared=null,flat_,full=null,leaf,twig,lender=null,solid,facing,clear,green,crown,twigs,wood,glow=null,lift=0,dirty=true,stale=2,other=false,drawn={},time=null,clock=0,pivots=null;
  const L=Math.PI/180,flat=Math.cos(SUN.elevation*L),sunDir=at(Math.sin(SUN.azimuth*L)*flat,Math.cos(SUN.azimuth*L)*flat,Math.sin(SUN.elevation*L));
  const gl=renderer.getContext(),nothing=new THREE.Scene();
  function depth(size,camera,centre){const d=keep(new THREE.DepthTexture(1,1,THREE.UnsignedShortType));d.compareFunction=THREE.LessEqualCompare;d.magFilter=d.minFilter=THREE.LinearFilter;return {target:new THREE.WebGLRenderTarget(1,1),depth:d,frame:null,now:0,size,camera,centre};}
  function resize(q,size){
    if(q.now===size)return;const old=renderer.getRenderTarget();if(q.now){q.depth.dispose();gl.deleteFramebuffer(q.frame);}
    q.depth.image.width=q.depth.image.height=size;q.depth.needsUpdate=true;renderer.initTexture(q.depth);q.target.setSize(size,size);
    q.frame=gl.createFramebuffer();renderer.state.bindFramebuffer(gl.FRAMEBUFFER,q.frame);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,renderer.properties.get(q.depth).__webglTexture,0);gl.drawBuffers([gl.NONE]);
    renderer.state.bindFramebuffer(gl.FRAMEBUFFER,null);renderer.setRenderTarget(old);renderer.setRenderTargetFramebuffer(q.target,q.frame);q.now=size;drawDepth(q,nothing,q.camera);
  }
  const thin=keep(new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.DoubleSide}));thin.onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace("#include <clipping_planes_fragment>","if(mod(floor(gl_FragCoord.x)+floor(gl_FragCoord.y),2.)<1.)discard;");};thin.customProgramCacheKey=()=>"thin";
  function eye(half,length){const c=new THREE.OrthographicCamera(-half,half,half,-half,1,length);c.up.set(0,1,0);return c;}
  const near=depth(shadows[0],eye(8.2,70),at(-3.6,5.3,-10.6)),far=depth(shadows[1],eye(44,170),at(-2,8,-8)),body=depth(512,eye(1.5,8),at(0,0,0)),spot=depth(1,near.camera,near.centre);
  const bias=new THREE.Matrix4().set(.5,0,0,.5,0,.5,0,.5,0,0,.5,.5,0,0,0,1);
  function aim(s,reach){s.camera.position.copy(s.centre).addScaledVector(sunDir,reach);s.camera.lookAt(s.centre);s.camera.updateMatrixWorld();s.camera.updateProjectionMatrix();s.matrix=(s.matrix||new THREE.Matrix4()).copy(bias).multiply(s.camera.projectionMatrix).multiply(s.camera.matrixWorldInverse);}
  const shade=new THREE.Scene(),blank=keep(new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.DoubleSide}));let cut=null;const copies=[];
  function caster(mesh,material=blank){const c=new THREE.Mesh(mesh.geometry,material);c.matrixAutoUpdate=false;c.userData.from=mesh;c.frustumCulled=true;shade.add(c);copies.push(c);}
  function drawDepth(s,what,cam){const old=renderer.getRenderTarget(),auto=renderer.shadowMap.autoUpdate,tone=renderer.toneMapping,clean=renderer.autoClear;renderer.shadowMap.autoUpdate=false;renderer.autoClear=true;renderer.setRenderTarget(s.target);renderer.clear();renderer.render(what,cam);renderer.setRenderTarget(old);renderer.shadowMap.autoUpdate=auto;renderer.toneMapping=tone;renderer.autoClear=clean;}
  function follow(){for(const c of copies){c.userData.from.updateWorldMatrix(true,false);c.matrix.copy(c.userData.from.matrixWorld);c.matrixWorld.copy(c.matrix);}}
  function sunPictures(){
    follow();drawDepth(near,shade,near.camera);if(dirty){drawDepth(far,shade,far.camera);dirty=false;}
  }
  const S=1024,FLAT={teak:[168,119,67,103],zellige:[28,90,74,42]},packed=new Map(),shapes=[];
  async function fetched(name,url){const r=await fetch(url);if(!r.ok)throw Error(`street: ${url} HTTP ${r.status}`);packed.set(name,await r.blob());}
  const pictures=()=>Promise.all([...info.layers.flatMap(n=>["_c","_n"].map(e=>fetched(n+e,base+n+e+".jpg"+v))),fetched("twig_c",base+"crowns_c.jpg"+v),fetched("twig_a",base+"crowns_a.jpg"+v),fetched("leaf_c",leaves+"outside-leaves.jpg"),fetched("leaf_a",leaves+"outside-leaves-shape.jpg")]);
  function stack(size,format,space,data){const t=new THREE.DataArrayTexture(data,size,size,info.layers.length);Object.assign(t,{format,type:THREE.UnsignedByteType,colorSpace:space,wrapS:THREE.RepeatWrapping,wrapT:THREE.RepeatWrapping,magFilter:THREE.LinearFilter,minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:Math.min(8,renderer.capabilities.getMaxAnisotropy()),needsUpdate:true});t.source.dataReady=!!data;return t;}
  function sheet(){const t=new THREE.DataTexture(new Uint8Array(4),1,1,THREE.RGBAFormat,THREE.UnsignedByteType);return Object.assign(t,{colorSpace:THREE.SRGBColorSpace,magFilter:THREE.LinearFilter,minFilter:THREE.LinearMipmapLinearFilter,generateMipmaps:true,anisotropy:4,needsUpdate:true});}
  function fill(t,q){t.dispose();t.image={data:q?.colour||new Uint8Array(4),width:q?.width||1,height:q?.height||1};t.needsUpdate=true;if(q){renderer.initTexture(t);t.image.data=null;}}
  const spotAt=new THREE.Vector3();
  function layer(t,data,k,last){const from=new THREE.DataTexture(data,S,S,t.format,t.type);t.generateMipmaps=last;spotAt.set(0,0,k);renderer.copyTextureToTexture(from,t,null,spotAt);}
  async function unpacked(url){const r=await fetch(url);if(!r.ok)throw Error(`street: ${url} HTTP ${r.status}`);const b=new Uint8Array(await r.arrayBuffer());return b[0]===31&&b[1]===139?new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer():b.buffer;}
  async function crowns(data){
    const I=info.crowns,n=I.trees.reduce((a,b)=>a+b),m=I.sticks.reduce((a,b)=>a+b),k=I.quads.reduce((a,b)=>a+b);let o=0;if(data.byteLength!==I.bytes)throw Error("street: crowns.bin does not belong to street.json");
    const u8=c=>{const a=new Uint8Array(data,o,c);o+=c;return a;},u16=c=>{const a=new Uint16Array(data.slice(o,o+c*2));o+=c*2;return a;},P={F:u16(n*3),V:u8(n*2),A:u8(n),Z:u8(n),C:u8(n),T:u8(n*2),S:u8(n),D:u8(n),L:u8(n*7)},K={A:u16(m*3),B:u16(m*3),R:u8(m*2),S:u8(m*2),K:u8(m),L:u8(m*7)},Q={P:u16(k*12),U:u16(k*8),N:u8(k*3),S:u8(k*4),L:u8(k*7)};
    const [b0,b1]=I.box,at=(a,i,j)=>b0[j]+a[i*3+j]/65535*(b1[j]-b0[j]),root=v=>Math.round(Math.sqrt(Math.min(1,Math.max(0,v/1.6)))*255),foot=I.foot,cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],unit=a=>{const l=Math.hypot(...a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
    const frame=v=>{const a=unit(Math.abs(v[2])<.9?cross(v,[0,0,1]):cross(v,[1,0,0]));return [a,cross(v,a)];};let p0=0,k0=0,q0=0;
    for(let t=0;t<I.trees.length;t++){
      const np=I.trees[t],nk=I.sticks[t],nq=I.quads[t],nv=np*4+nk*6+nq*4,mid=I.mids[t],X=new Float32Array(nv*3),U=new Uint16Array(nv*2),N=new Int8Array(nv*4),T=new Uint8Array(nv*4),A=new Uint8Array(nv*4),B=new Uint8Array(nv*4),E=new Uint32Array(np*6+nk*18+nq*6);let c=0,e=0;
      const put=(x,y,z,u,w,d,tr,tg,tb,mark,L,i,s)=>{X[c*3]=x;X[c*3+1]=z;X[c*3+2]=-y;U[c*2]=u;U[c*2+1]=w;N[c*4]=d[0]*127;N[c*4+1]=d[2]*127;N[c*4+2]=-d[1]*127;T[c*4]=tr;T[c*4+1]=tg;T[c*4+2]=tb;T[c*4+3]=mark;for(let j=0;j<4;j++)A[c*4+j]=L[i*7+j];for(let j=0;j<3;j++)B[c*4+j]=L[i*7+4+j];B[c*4+3]=s;c++;};
      for(let i=p0;i<p0+np;i++){
        const ex=P.V[i*2]/127.5-1,ey=P.V[i*2+1]/127.5-1,ez=1-Math.abs(ex)-Math.abs(ey),f=Math.max(-ez,0),V=unit([ex-(ex<0?-f:f),ey-(ey<0?-f:f),ez]),[a,b]=frame(V),an=P.A[i]/128*Math.PI,cs=Math.cos(an),sn=Math.sin(an),R=[a[0]*cs+b[0]*sn,a[1]*cs+b[1]*sn,a[2]*cs+b[2]*sn],z=P.Z[i]/255*I.size,x=at(P.F,i,0),y=at(P.F,i,1),h=at(P.F,i,2),out=unit([x-mid[0],y-mid[1],h-mid[2]]),n0=cross(R,V),d=unit([.55*out[0]+.35*n0[0],.55*out[1]+.35*n0[1],.55*out[2]+.35*n0[2]+.25]);
        const cell=I.cells[P.C[i]&127],turn=P.C[i]>127,u0=(cell[0]+cell[2])/I.width*65535,u1=(cell[0]+cell[4])/I.width*65535,w0=(1-(cell[1]+cell[5])/I.height)*65535,w1=(1-(cell[1]+cell[3])/I.height)*65535,left=(turn?.5-cell[4]/256:cell[2]/256-.5)*z,right=(turn?.5-cell[2]/256:cell[4]/256-.5)*z,tone=P.T[i*2]/127.5,warm=P.T[i*2+1]/255-.5,r=root(tone*(1+warm)),g=root(tone),l=root(tone*(1-warm)),mark=128+Math.round(P.D[i]/255*127),lo=(1-cell[5]/256-foot)*z,hi=(1-cell[3]/256-foot)*z,s=P.S[i];
        E.set([c,c+1,c+2,c,c+2,c+3],e);e+=6;for(const [q,j] of [[left,lo],[right,lo],[right,hi],[left,hi]])put(x+V[0]*j+R[0]*q,y+V[1]*j+R[1]*q,h+V[2]*j+R[2]*q,(q===left)!==turn?u0:u1,j===lo?w0:w1,d,r,g,l,mark,P.L,i,s);
      }
      const spot=[30/I.width*65535,(1-1152/I.height)*65535];
      for(let i=k0;i<k0+nk;i++){
        const a0=[0,1,2].map(j=>at(K.A,i,j)),b2=[0,1,2].map(j=>at(K.B,i,j)),[a,b]=frame(unit([b2[0]-a0[0],b2[1]-a0[1],b2[2]-a0[2]])),bark=I.bark[K.K[i]].map(root);
        for(let j=0;j<3;j++)E.set([c+j,c+(j+1)%3,c+3+(j+1)%3,c+j,c+3+(j+1)%3,c+3+j],e+j*6);e+=18;
        for(let end=0;end<2;end++){const o=end?b2:a0,r=K.R[i*2+end]/255*I.radius;for(let j=0;j<3;j++){const cs=Math.cos(j*2.0943951),sn=Math.sin(j*2.0943951),d=[a[0]*cs+b[0]*sn,a[1]*cs+b[1]*sn,a[2]*cs+b[2]*sn];put(o[0]+d[0]*r,o[1]+d[1]*r,o[2]+d[2]*r,...spot,d,...bark,40,K.L,i,K.S[i*2+end]);}}
      }
      const sign=v=>(v>127?v-256:v)/127;
      for(let i=q0;i<q0+nq;i++){const d=[0,1,2].map(j=>sign(Q.N[i*3+j]));E.set([c,c+1,c+2,c,c+2,c+3],e);e+=6;for(let j=0;j<4;j++)put(at(Q.P,i*4+j,0),at(Q.P,i*4+j,1),at(Q.P,i*4+j,2),Q.U[(i*4+j)*2],Q.U[(i*4+j)*2+1],d,176,180,168,128,Q.L,i,Q.S[i*4+j]);}
      p0+=np;k0+=nk;q0+=nq;const g=keep(new THREE.BufferGeometry());shapes.push(g);const set=(name,a,s,norm)=>g.setAttribute(name,new THREE.BufferAttribute(a,s,norm));set("position",X,3,false);set("uv",U,2,true);set("normal",N,4,true);set("_tint",T,4,true);set("_l0",A,4,true);set("_l1",B,4,true);g.setIndex(new THREE.BufferAttribute(E,1));g.computeBoundingSphere();g.boundingSphere.radius+=.05;
      const mesh=new THREE.Mesh(g,crown);mesh.name="crown "+t;mesh.renderOrder=1;mesh.raycast=()=>{};group.add(mesh);nodes.set(mesh.name,mesh);caster(mesh,twigs);await new Promise(r=>setTimeout(r));
    }
  }
  const cube=()=>keep(new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter}));
  function take(file){
    for(const o of [...file.scene.children]){
      const name=o.name.replaceAll("_"," ");o.material?.dispose?.();o.material=name==="leaves"?green:name.endsWith("clear")?clear:name==="vehicles"||name==="scooter"?facing:solid;keep(o.geometry);shapes.push(o.geometry);nodes.set(name,o);o.renderOrder=/shade/.test(name)?2:name.endsWith("clear")?3:name==="leaves"?1:0;o.raycast=()=>{};
      if(name==="gate small"){o.position.copy(pivots.small.position).negate();pivots.small.add(o);}else (name==="gate south"?pivots.south:name==="gate north"?pivots.north:group).add(o);
      if(name==="leaves")caster(o,cut);else if(!name.endsWith("clear"))caster(o,name==="trees"?wood:blank);
    }
  }
  async function load(){return loading??=build().catch(e=>{loading=null;throw e;});}
  async function build(){
    const r=await fetch(base+"street.json"+v);if(!r.ok)throw Error("street: manifest HTTP "+r.status);info=await r.json();
    const [file,,grown,near_]=await Promise.all([loader.loadAsync(base+"street.glb"+v),pictures(),unpacked(base+"crowns.bin"+v),loader.loadAsync(base+"scooter.glb"+v).catch(e=>{console.error("The parked scooter could not load.",e);return null;})]),n=info.materials.length,K={solid:0,glow:1,leaf:2,paint:3,glass:4,sheer:5,carglass:6,lamp:7,shade:8};
    aim(near,30);aim(far,85);aim(body,4);for(const q of [near,far,body,spot])resize(q,1);
    const plain=info.layers.map(n=>FLAT[n]||[188,188,188,205]);flat_=[keep(stack(1,THREE.RGBAFormat,THREE.SRGBColorSpace,new Uint8Array(plain.flat()))),keep(stack(1,THREE.RGFormat,THREE.NoColorSpace,new Uint8Array(plain.flatMap(()=>[128,128]))))];leaf=keep(sheet());twig=keep(sheet());
    const high=cube(),low=cube(),R=info.light,vec=a=>new THREE.Vector3(...a);
    shared={uNear:{value:near.depth},uFar:{value:far.depth},uBody:{value:body.depth},uNearM:{value:near.matrix},uFarM:{value:far.matrix},uBodyM:{value:body.matrix},uBodyOn:{value:0},uSunDir:{value:sunDir},uSun:{value:vec([0,0,0])},uDay:{value:0},uDusk:{value:0},uLamp:{value:0},uDuskCol:{value:vec(R.duskcol)},uEnvHigh:{value:high.texture},uEnvLow:{value:low.texture},uLowAt:{value:at(-2.3,4.6,-10.75)},uRange:{value:new THREE.Vector4(R.day,R.dusk,R.lamp,0)},uTop:{value:R.top},uTime:{value:0},uRoom:{value:[1,1,1,1,1,1]},uOpen:{value:[1,1,1,1,1,1]},uTv:{value:0},uGlow:{value:0},uShade:{value:0},uCalm:{value:1},uEve:{value:0},uGlass:{value:0},uPane:{value:new THREE.Vector4(.20,.28,.80,.26)},
      uMat:{value:info.materials.map(m=>new THREE.Vector4(m.layer,m.metal||0,m.rough,m.own?1:2))},uKind:{value:info.materials.map(m=>new THREE.Vector2(m.name==="carglass"?K.carglass:K[m.kind],GLOW[m.name]||0))}};
    shared.high=high;shared.low=low;const {high:_h,low:_l,...u}=shared,star=info.materials.findIndex(m=>m.name==="glow_star"),put=s=>(s===VERTEX?s:OWN+s).replaceAll("COUNT",String(n)).replaceAll("STAR",String(star)).replaceAll("LINE_ID",String(info.materials.findIndex(m=>m.name==="paint"))).replaceAll("BARK",String(info.materials.findIndex(m=>m.name==="bark"))).replaceAll("KERB_ID",String(info.materials.findIndex(m=>m.name==="concrete"))).replaceAll("STONE",info.materials.find(m=>m.name==="stone").layer.toFixed(1));
    solid=keep(new THREE.ShaderMaterial({name:"street solid",vertexShader:put(VERTEX),fragmentShader:put(SOLID),uniforms:{...u,uSurf:{value:flat_[0]},uBump:{value:flat_[1]}},side:THREE.DoubleSide}));
    facing=keep(new THREE.ShaderMaterial({name:"street vehicles",vertexShader:put(VERTEX),fragmentShader:put(SOLID),uniforms:solid.uniforms,defines:{DUSTY:1},side:THREE.FrontSide}));
    clear=keep(new THREE.ShaderMaterial({name:"street clear",vertexShader:put(VERTEX),fragmentShader:put(CLEAR),uniforms:u,side:THREE.DoubleSide,transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor}));
    green=keep(new THREE.ShaderMaterial({name:"street leaves",vertexShader:LEAF_V,fragmentShader:OWN+LEAFY+LEAF_F,uniforms:{...u,uLeaves:{value:leaf}},side:THREE.DoubleSide,alphaToCoverage:true}));
    cut=keep(new THREE.MeshBasicMaterial({map:leaf,alphaTest:.45,side:THREE.DoubleSide,colorWrite:false}));
    pivots={south:new THREE.Group(),north:new THREE.Group(),small:new THREE.Group()};pivots.small.position.copy(at(HINGE[0],HINGE[1],0));pivots.south.add(pivots.small);group.add(pivots.south,pivots.north);
    crown=keep(new THREE.ShaderMaterial({name:"street crowns",vertexShader:LEAF_V,fragmentShader:OWN+LEAFY+LEAF_F,uniforms:{...u,uLeaves:{value:twig},uTop:{value:1}},defines:{CROWN:1},side:THREE.DoubleSide,alphaToCoverage:true}));
    twigs=keep(new THREE.MeshBasicMaterial({map:twig,alphaTest:.45,side:THREE.DoubleSide,colorWrite:false}));wood=keep(new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.DoubleSide}));
    take(file);if(near_)take(near_);await crowns(grown);
    halos();scene.add(group);seen(false);ready=true;lights();if(!state?.position||state.position[2]<BELOW)await wake(true);
    api.extras=loader.loadAsync(base+"vehicles.glb"+v).then(f=>{take(f);dirty=true;stale=2;return true;}).catch(e=>{console.error("The parked vehicles could not load.",e);return false;});
    return api;
  }
  const BELOW=-9.1,PATIENCE=1.5;let awake=false,known=false,waking=null,turn=0,above=0,hold=0,again=0,steps=[];
  const breath=()=>new Promise(go=>{let t,f;const on=()=>{clearTimeout(t);cancelAnimationFrame(f);go();};t=setTimeout(on,80);f=requestAnimationFrame(on);}),soon=()=>new Promise(r=>setTimeout(r));
  function seen(on){for(const m of [green,crown])m.visible=on;}
  function step(name,work){const t=performance.now();work();steps.push([name,Math.round((performance.now()-t)*10)/10]);}
  const used=new WeakSet();let mirrors=null;
  async function ahead_(quick){
    const jobs=[],old=renderer.getRenderTarget();renderer.setRenderTarget(spot.target);
    try{jobs.push(renderer.compileAsync(shade,near.camera));
      if(!quick)try{mirrors=new THREE.PMREMGenerator(renderer);mirrors.compileCubemapShader();mirrors._setSize(256);mirrors._allocateTargets();jobs.push(renderer.compileAsync(new THREE.Mesh(mirrors._lodMeshes[0].geometry,mirrors._ggxMaterial),near.camera));}catch(e){console.warn("street: the reflections on people could not be prepared, the first visit may pause",e);}
    }finally{renderer.setRenderTarget(old);}await Promise.all(jobs);
  }
  async function firstUse(gone){
    const since=performance.now();for(const q of [...renderer.info.programs||[]]){
      if(used.has(q))continue;while(!q.isReady()){await breath();if(gone()||group.visible||performance.now()-since>4000)return;}
      used.add(q);const t=performance.now();q.getUniforms();const ms=performance.now()-t;if(ms>3){steps.push(["shader "+q.name,Math.round(ms*10)/10]);await breath();if(gone()||group.visible)return;}
    }
  }
  async function rise(my,quick){
    const rest=quick?soon:breath,gone=()=>my!==turn,crew=helper(),fresh=[],n=info.layers.length;steps=[];
    try{
      const jobs=[...info.layers.map(l=>({a:packed.get(l+"_c"),b:packed.get(l+"_n"),size:S})),{a:packed.get("twig_c"),b:packed.get("twig_a"),leaf:true}];if(!lend())jobs.push({a:packed.get("leaf_c"),b:packed.get("leaf_a"),leaf:true});
      const ahead=[],next=k=>{if(k<jobs.length&&!ahead[k]){ahead[k]=crew.merge(jobs[k]);ahead[k].catch(()=>{});}};
      step("room",()=>{fresh.push(stack(S,THREE.RGBAFormat,THREE.SRGBColorSpace,null),stack(S,THREE.RGFormat,THREE.NoColorSpace,null));for(const t of fresh)renderer.initTexture(t);});
      for(let k=0;k<jobs.length;k++){
        next(k);next(k+1);const q=await ahead[k];ahead[k]=null;await rest();if(gone())return false;
        if(k<n)step(info.layers[k],()=>{layer(fresh[0],q.colour,k,k===n-1);layer(fresh[1],q.bump,k,k===n-1);});else step(k===n?"twigs":"leaves",()=>{if(k===n)fill(twig,q);else if(!lender)fill(leaf,q);});
      }
      full=fresh.splice(0);solid.uniforms.uSurf.value=full[0];solid.uniforms.uBump.value=full[1];
      if(!known){known=true;await ahead_(quick);if(gone())return false;}
      const one=new THREE.Scene(),m=new THREE.Mesh(undefined,blank);m.frustumCulled=false;one.add(m);let load=0;
      const others=new Set(WEIGHTS[time]?.sun?copies.map(c=>c.geometry):[]);for(const g of shapes)others.delete(g);
      for(const g of [...shapes,...others]){if(!load){await rest();if(gone())return false;}step("shape",()=>{m.geometry=g;drawDepth(spot,one,spot.camera);});load+=g.attributes.position.count;if(load>60000)load=0;}
      if(WEIGHTS[time]?.sun){await rest();if(gone())return false;step("shadow near",()=>{follow();resize(near,near.size);resize(body,body.size);drawDepth(near,shade,near.camera);});await rest();if(gone())return false;step("shadow far",()=>{resize(far,far.size);drawDepth(far,shade,far.camera);});}
      if(!quick&&!group.visible){await firstUse(gone);if(gone())return false;}
      awake=true;seen(true);daylight(lift);dirty=true;return true;
    }finally{crew.end();for(const t of fresh)t.dispose();}
  }
  function wake(quick=false){hold=clock+30;if(!ready)return load().then(()=>wake());if(awake)return Promise.resolve(true);if(waking)return waking;const my=++turn,job=waking=rise(my,quick).catch(e=>{again=clock+3;if(my===turn)empty();console.error("street: its pictures could not come back yet",e);return false;}).finally(()=>{if(waking===job)waking=null;});return job;}
  function empty(){
    if(solid){solid.uniforms.uSurf.value=flat_[0];solid.uniforms.uBump.value=flat_[1];}for(const t of full||[]){t.dispose();t.image={data:new Uint8Array(4*info.layers.length),width:1,height:1,depth:info.layers.length};t.source.dataReady=true;}full=null;for(const t of [leaf,twig])if(t.image.width>1)fill(t,null);
    for(const g of shapes)g.dispose();for(const q of [near,far,body])resize(q,1);
  }
  function sleep(){if(!ready||!awake&&!waking)return;turn++;awake=false;waking=null;hold=0;seen(false);empty();daylight(lift);dirty=true;}
  function doze(p,dt){
    lend();if(!p)return;if(p[2]<BELOW||group.visible||coming()){above=0;hold=0;if(!awake&&!waking&&clock>again)wake();}else if((above+=dt)>PATIENCE&&clock>hold)sleep();
  }
  function lend(){
    const root=outside()?.group||null;if(lender&&lender.root===root)return true;let theirs=null;root?.traverse(o=>{if(o.material?.name==="outside leaves")theirs=o.material.uniforms.uLeaves?.value||null;});
    if(!theirs){if(lender){lender=null;green.uniforms.uLeaves.value=cut.map=leaf;sleep();}return false;}
    lender={root};green.uniforms.uLeaves.value=cut.map=theirs;if(leaf.image.width>1)fill(leaf,null);return true;
  }
  function addCasters(list){for(const root of list)root.traverse(o=>{if(o.isMesh&&!o.isSkinnedMesh&&!copies.some(c=>c.userData.from===o)&&!/leaves|far|sky|clear|glass/i.test(o.name+(o.material?.name||"")))caster(o);});dirty=true;stale=2;}
  function lights(){
    if(!ready)return;time=state?.preset||time||"day";const w=WEIGHTS[time]||WEIGHTS.evening;shared.uDusk.value=w.dusk;shared.uLamp.value=w.lamp;shared.uGlow.value=w.glow;if(glow)glow.visible=w.glow>0;daylight(lift);dirty=true;stale=2;if(!shared.uSun.value.x)for(const q of [near,far,body])resize(q,1);
  }
  function daylight(f){const w=WEIGHTS[time]||WEIGHTS.evening,k=1+(1.75/1.13-1)*f;veil.value=w.day>0?1-f:0;shared.uShade.value=w.day>0?SHADE*(1-f):0;shared.uCalm.value=1-f;shared.uGlass.value=w.day>0?1-f:0;shared.uEve.value=w.day>0?0:1;shared.uDay.value=w.day*k;shared.uSun.value.set(...SUN.colour).multiplyScalar(awake?SUN.strength/Math.PI*w.sun*k:0);}
  const veil={value:0};
  function hazeOn(){
    const root=outside()?.group;if(!root)return;
    for(const o of root.children){const m=o.material;if(!/^outside (far|sky)$/.test(o.name)||!m?.isShaderMaterial||m.uniforms.uVeil)continue;
      const tail="#include <tonemapping_fragment>",head="void main() {";if(!m.fragmentShader.includes(tail)||!m.vertexShader.includes(head)){m.uniforms.uVeil=veil;console.warn("street: the sky has changed, no haze over it");continue;}
      m.uniforms.uVeil=veil;m.fragmentShader=HAZE+m.fragmentShader.replace(tail,"gl_FragColor.rgb=hazy(gl_FragColor.rgb);\n"+tail);m.vertexShader="varying vec3 vWay;"+m.vertexShader.replace(head,head+"vWay=(modelMatrix*vec4(position,1.)).xyz-cameraPosition;");m.needsUpdate=true;stale=2;}
  }
  const THEIRS=["front A","front B","front C","house A","house C","leaves front C"].map(n=>"outside_"+n.replaceAll(" ","_"));let theirs=null,swapped=false;
  function houses(){
    const root=outside()?.group,mine=["fronts","fronts clear"].map(n=>nodes.get(n)).filter(Boolean);if(!theirs?.length&&root){const all=new Map();root.traverse(o=>all.set(o.name.replaceAll(" ","_"),o));theirs=THEIRS.map(n=>all.get(n)).filter(Boolean);if(theirs.length&&theirs.length!==THEIRS.length)theirs=[];if(theirs.length)dirty=true,stale=2;}
    const on=group.visible&&!!theirs?.length;for(const o of mine)o.visible=on||!root;if(on!==swapped){for(const o of theirs)o.visible=!on;swapped=on;dirty=true;stale=2;}
  }
  function groomOn(){
    outside()?.group?.traverse(o=>{const m=o.material;if(!m?.isShaderMaterial||m.uniforms.uCalm||!/^outside (solid|leaves)$/.test(m.name))return;
      m.uniforms.uCalm=shared.uCalm;m.uniforms.uShade=shared.uShade;m.uniforms.uEve=shared.uEve;const leaf=m.name.endsWith("leaves"),a=leaf?"t.rgb*vTint*lit(vL0.rgb, vL0.a, vLamp)":"    vec3 c, n = normalize(cross(";
      if(!m.fragmentShader.includes(a)){console.warn("street: "+m.name+" has changed, it keeps its own look");return;}
      {const b="if (a < .06) discard;";if(leaf&&m.fragmentShader.includes(b))m.fragmentShader=m.fragmentShader.replace(b,"if(vUv.x<.75&&vUv.y>.37&&vUv.y<.505)a=mix(a,min(a,t.a*1.6),uCalm*smoothstep(.8,2.2,m));"+b);}
      m.fragmentShader="uniform float uCalm,uShade,uEve;"+LEAFY+SOFTER+m.fragmentShader.replace(a,leaf?"calmed(t.rgb*vTint, uCalm*(1.-.40*uEve))*(1.-.22*uCalm*(1.-.5*uEve))*lit(vL0.rgb, vL0.a, vLamp)*shadeOf(lit(vL0.rgb, vL0.a, vLamp))":"    light *= shadeOf(light);\n"+a);m.needsUpdate=true;stale=2;});
  }
  function halos(){
    const L=[...info.lamps.map(q=>[...at(...q).toArray(),.85,.85,.34]),...[.09,10.56].map(y=>[...at(-.93,y,-10.47).toArray(),.34,.80,.26])],n=L.length,P=new Float32Array(n*12),S=new Float32Array(n*12),I=[];
    L.forEach((l,i)=>{for(let k=0;k<4;k++){P.set(l.slice(0,3),(i*4+k)*3);S.set([(k%2?1:-1)*l[3],(k>1?1:-1)*l[4],l[5]],(i*4+k)*3);}I.push(i*4,i*4+1,i*4+3,i*4,i*4+3,i*4+2);});
    const g=keep(new THREE.BufferGeometry());g.setAttribute("position",new THREE.BufferAttribute(P,3));g.setAttribute("size",new THREE.BufferAttribute(S,3));g.setIndex(I);
    const m=keep(new THREE.ShaderMaterial({name:"street halos",uniforms:{uGlow:shared.uGlow},transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneFactor,blendSrcAlpha:THREE.ZeroFactor,blendDstAlpha:THREE.OneFactor,
      vertexShader:"attribute vec3 size;varying vec3 vAt;void main(){vec4 p=viewMatrix*modelMatrix*vec4(position,1.);float k=length(p.xyz);p.xyz*=1.-.22/max(k,1.);p.xy+=size.xy;vAt=vec3(sign(size.xy),size.z);gl_Position=projectionMatrix*p;}",
      fragmentShader:"uniform float uGlow;varying vec3 vAt;void main(){float r=length(vAt.xy),a=max(0.,exp(-r*r*5.)*.55+exp(-r*4.5)*.75-.016);gl_FragColor=vec4(vec3(1.,.80,.56)*a*vAt.z*uGlow,1.);}"})),o=new THREE.Mesh(g,m);
    o.name="halos";o.renderOrder=5;o.frustumCulled=false;o.raycast=()=>{};group.add(glow=o);
  }
  function setDayLift(f){lift=Math.min(1,Math.max(0,f));if(ready)daylight(lift);}
  let raw=null,wash=null;
  function reflections(which){
    const target=which?shared.high:shared.low,c=new THREE.CubeCamera(.2,300,raw??=keep(new THREE.WebGLCubeRenderTarget(256,{type:THREE.HalfFloatType,minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}))),shown=group.visible,hide=[clear].flatMap(m=>[...nodes.values()].filter(o=>o.material===m));c.position.copy(which?at(-3.2,5.3,-5.2):at(-2.3,4.6,-10.75));group.visible=true;for(const o of hide)o.visible=false;
    const slot=which?"uEnvHigh":"uEnvLow",old=shared[slot].value;shared[slot].value=null;const others=people().filter(o=>o.visible);for(const o of others)o.visible=false;
    if(lift){daylight(0);outside()?.setDayLift?.(0);}
    try{c.update(renderer,scene);}finally{if(lift){daylight(lift);outside()?.setDayLift?.(lift);}shared[slot].value=old;for(const o of hide)o.visible=!drawn[o.name];for(const o of others)o.visible=true;group.visible=shown;}
    if(!wash){wash=new THREE.Scene();wash.add(new THREE.Mesh(keep(new THREE.BoxGeometry()),keep(new THREE.ShaderMaterial({uniforms:{u:{value:raw.texture}},side:THREE.BackSide,depthTest:false,vertexShader:"varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(d,1.);}",fragmentShader:"uniform samplerCube u;varying vec3 d;void main(){vec3 c=textureLod(u,d,0.).rgb;gl_FragColor=vec4(mix(clamp(c,0.,200.),vec3(0.),greaterThan(floatBitsToUint(c)&0x7fffffffu,uvec3(0x7f800000u))),1.);}"}))));}
    new THREE.CubeCamera(.1,9,target).update(renderer,wash);
  }
  function update(dt){
    if(!ready)return;if(!Number.isFinite(dt)){settle("no number for the time");dt=0;}guard();hazeOn();groomOn();houses();clock+=dt;shared.uTime.value=clock;const p=state?.position;doze(p,dt);const was=gate.moving()||gate.small.want!==gate.small.at;
    gate.update(dt,p,p?t=>{const q=[p[0]+.9*t,p[1],p[2]];if(gate.stands(q)){p[0]=q[0];}}:null);
    const g=gate.pose();pivots.south.position.z=-g.south;pivots.north.position.z=-g.north;pivots.small.rotation.y=g.small;
    if(!group.visible){if(was||gate.moving())dirty=true;return;}
    if(shared.uSun.value.x>0){
      for(const q of [near,far,body])if(q.now!==q.size){resize(q,q.size);dirty=true;}
      if(dirty||was||gate.moving()){other=!other;if(dirty||other||!gate.moving())sunPictures();}
      const one=people().find(o=>o.visible);shared.uBodyOn.value=one&&p&&(p[0]<4||p[2]<-9&&p[0]<13)?1:0;
      if(shared.uBodyOn.value){body.centre.copy(at(p[0],p[1],p[2]+.95));aim(body,4);const worn=[];one.traverse(o=>{if(o.isMesh){worn.push([o,o.material]);o.material=blank;}});try{drawDepth(body,one,body.camera);}finally{for(const [o,m] of worn)o.material=m;}}
    }
    if(stale>0)reflections(--stale);
    evening(dt);if(state?.entered!==false)enliven();if(life&&!life.update(dt))unlive("no number");
  }
  const LAMPS=[0,1,3,4],lamps=Array(10).fill(1);let wait=24,flick=0,tv=.6,tvTo=.6;
  function evening(dt){
    if(shared.uEve.value<=0)return;const set=[...LAMPS.map(i=>[shared.uRoom,i]),...[0,1,2,3,4,5].map(i=>[shared.uOpen,i])];
    if((wait-=dt)<0){wait=20+20*Math.random();const off=lamps.flatMap((v,i)=>v?[]:[i]),on=lamps.flatMap((v,i)=>v?[i]:[]),from=off.length&&(off.length>2||Math.random()<.45)?off:on,i=from[Math.floor(Math.random()*from.length)];lamps[i]=lamps[i]?0:1;}
    set.forEach(([u,i],k)=>{u.value[i]+=(lamps[k]-u.value[i])*Math.min(1,dt*9);});
    if((flick-=dt)<0){flick=.25+1.9*Math.random()**2;tvTo=.35+.65*Math.random();}tv+=(tvTo-tv)*Math.min(1,dt*7);shared.uTv.value=tv*5.5;
  }
  const looked=new WeakSet(),mine=m=>[...renderer.properties.get(m).programs?.values()||[]],built=m=>{let fine=true;for(const q of mine(m))if(!looked.has(q)&&q.isReady()){looked.add(q);if(gl.getProgramParameter(q.program,gl.LINK_STATUS)===false)fine=false;}return fine;};
  function settle(why){
    if(calm)return;calm=true;console.error("street: wind and changing windows stand still, "+why);clock=Number.isFinite(clock)?clock:0;
    for(const m of [solid,facing,clear,green,crown]){m.defines={...m.defines,CALM:1};m.needsUpdate=true;}dirty=true;stale=2;
  }
  function unlive(why){console.error("street: no passers-by and cables, "+why);const l=life;life=null;gate.passing=null;for(let i=copies.length-1;i>=0;i--)if(copies[i].userData.from===l.shade)shade.remove(copies.splice(i,1)[0]);l.group.traverse(o=>{const i=shapes.indexOf(o.geometry);if(i>=0)shapes.splice(i,1);});const i=shapes.indexOf(l.shade.geometry);if(i>=0)shapes.splice(i,1);l.dispose();dirty=true;}
  function guard(){
    if(!calm){for(const m of [solid,facing,clear,green,crown])if(!built(m)){settle("no shader "+m.name);break;}
      if(![shared.uTime,shared.uTv].every(u=>Number.isFinite(u.value))||![...shared.uRoom.value,...shared.uOpen.value].every(Number.isFinite)){for(const u of [shared.uRoom,shared.uOpen])u.value.fill(1);shared.uTv.value=0;tv=tvTo=.6;settle("no number");}}
    if(life&&!life.materials.every(built))unlive("no shader");
  }
  function enliven(){coming_??=import("./street-life.mjs").then(async({createLife})=>{const l=createLife({THREE,shared,at,time:()=>time,cast:m=>caster(m,thin),proof:{renderer,group,awake:()=>awake&&turn,fresh:()=>loader.loadAsync(base+"street.glb"+v),cured:()=>{dirty=true;stale=2;}}});await renderer.compileAsync(l.group,camera,scene);group.add(l.group);for(const o of l.group.children)o.traverse(m=>{if(m.geometry)shapes.push(m.geometry);});shapes.push(l.shade.geometry);gate.passing=l.passing;life=l;dirty=true;}).catch(e=>{console.error("street: no passers-by and cables",e);});}
  function shown(on,{floors=true}={}){group.visible=!!on&&ready;for(let i=1;i<5;i++)home(i,floors);}
  function home(i,on){for(const n of [`home${i}`,`home${i} clear`]){const o=nodes.get(n);if(o){o.visible=on;drawn[o.name]=!on;}}}
  const inside=p=>ready&&gate.inside(p),here=()=>state?.position||[0,0,0];
  function candidate(){
    if(!ready)return undefined;const p=here(),c=gate.candidate(p,[Math.sin(state.yaw)*Math.cos(state.pitch),Math.cos(state.yaw)*Math.cos(state.pitch),-Math.sin(state.pitch)]);if(!c)return p[0]<0?c:undefined;return {...c,aim:at(...c.aim)};
  }
  function air(p){
    const a=info.air,shade=1+shared.uShade.value*Math.max(0,Math.min(1,(-1.2-p[0])/2)),find=(list,x)=>{let i=0;while(i<list.length-2&&x>list[i+1])i++;return [i,Math.max(0,Math.min(1,(x-list[i])/(list[i+1]-list[i])))];},[i,s]=find(a.x,p[0]),[j,t]=find(a.y,p[1]),n=a.y.length,mix=q=>q[i*n+j].map((_,k)=>(q[i*n+j][k]*(1-t)+q[i*n+j+1][k]*t)*(1-s)+(q[(i+1)*n+j][k]*(1-t)+q[(i+1)*n+j+1][k]*t)*s);
    return {day:mix(a.day).map(v=>v*shade),dusk:mix(a.dusk)[0],lamp:mix(a.lamp)};
  }
  function room(p=here()){
    if(!inside(p))return null;const a=air(p),w=WEIGHTS[time],c=(r,g,b)=>new THREE.Color(r,g,b),d=info.light.duskcol;
    return {definition:{id:"street",floor:"G",room:"Street",irradiance:{day:a.day,lower:a.lamp,upper:d.map(x=>x*a.dusk),fire:[0,0,0]}},environment:shared.low.texture,weights:[c(...Array(3).fill(shared.uDay.value)),c(w.lamp,w.lamp,w.lamp),c(w.dusk,w.dusk,w.dusk),c(0,0,0)]};
  }
  const solids=()=>[[-.40,0,-9.40,17,10.65,4],[-.86,-.92,-12.2,0,-.76,-9.84],[-.86,11.41,-12.2,0,11.57,-9.84],[-.86,-.92,-12.2,-.70,.2,-9.84],[-.86,10.45,-12.2,-.70,11.57,-9.84],[-9.96,-30,-12.2,-9.8,50,-10.5],[-.94,-30,-12.2,-.78,-.92,-10.3],[-.94,11.57,-12.2,-.78,50,-10.4],[-8.61,10.63,-12.2,-6.63,14.56,-10.6],
    ...gate.bars().map(([a,b,c,d])=>[a+.09,b,-12,c-.02,d,-9.75])];
  const api={group,gate,load,update,lights,setDayLift,shown,home,addCasters,inside,candidate,room,solids,colliders:COLLIDERS.map(c=>({...c,rect:[...c.rect]})),
    get ready(){return ready;},height:(x,y,z)=>ready?gate.height(x,y,z):null,blocks:(p,r)=>ready&&gate.blocks(p,r),walk:(p,d)=>ready?gate.walk(p,d):null,surface:p=>inside(p)?surface(p[0],p[1]):null,place:p=>inside(p||here())?"Street":null,label:()=>inside(here())?"STREET":null,
    get sun(){return ready?{near:near.depth,nearMatrix:near.matrix,far:far.depth,farMatrix:far.matrix,body:shared.uBody.value,bodyMatrix:body.matrix,bodyOn:shared.uBodyOn,direction:sunDir,colour:shared.uSun.value,glsl:COMMON}:null;},
    get status(){return {ready,awake,calm,life:!!life,time,visible:group.visible,...gate.status};},wake:()=>wake(),sleep,get tune(){return shared;},get life(){return life;},
    get memory(){if(!ready)return null;const mips=4/3,n=info.layers.length,area=t=>t.image.width*t.image.height*4*mips,g=awake?shapes.reduce((s,q)=>s+Object.values(q.attributes).reduce((a,b)=>a+b.array.byteLength,q.index?.array.byteLength||0),0):0;
      return {surfaces:full?Math.round(S*S*6*n*mips):0,leaves:Math.round(lender?0:area(leaf)),crowns:Math.round(area(twig)),shapes:g,shadows:[near,far,body].reduce((s,q)=>s+q.now*q.now*2,0),reflections:11534304,packed:[...packed.values()].reduce((s,b)=>s+b.size,0),steps};},
    dispose(){veil.value=0;for(const o of theirs||[])o.visible=true;group.removeFromParent();turn++;life?.dispose();mirrors?.dispose();for(const q of [near,far,body,spot])gl.deleteFramebuffer(q.frame);for(const t of full||[])t.dispose();for(const o of trash)o.dispose?.();trash.length=0;}};
  return api;
}
