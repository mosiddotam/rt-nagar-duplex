import * as THREE from "three";

// x and z from the middle of the bowl, width, height as a share of the tallest, seed. The tall one stands in the middle.
const TONGUES=[[0,0,.46,1,.13],[-.11,.05,.36,.74,2.41],[.12,.03,.36,.8,5.17],[.02,-.12,.38,.7,7.93],[-.02,.13,.34,.62,11.37]];

// One fire: sheets that turn towards whoever looks, overlap, and add up where they do.
export function createFlames(center,height){
  const sheet=new THREE.PlaneGeometry(1,1).translate(0,.5,0),geometry=new THREE.InstancedBufferGeometry();
  geometry.index=sheet.index;geometry.setAttribute("position",sheet.getAttribute("position"));
  geometry.setAttribute("place",new THREE.InstancedBufferAttribute(new Float32Array(TONGUES.flatMap(t=>[t[0],t[1]])),2));
  geometry.setAttribute("shape",new THREE.InstancedBufferAttribute(new Float32Array(TONGUES.flatMap(t=>[t[2],t[3]*height,t[4]])),3));
  geometry.instanceCount=TONGUES.length;
  geometry.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,height/2,0),height);
  geometry.boundingBox=geometry.boundingSphere.getBoundingBox(new THREE.Box3()); // the sheets turn: room-culling has to know their whole reach
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,
    blending:THREE.CustomBlending,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    uniforms:{clock:{value:0}},
    vertexShader:`attribute vec2 place;attribute vec3 shape;varying vec2 at;varying float seed;
      void main(){
        at=vec2(position.x,position.y);seed=shape.z;
        vec4 foot=modelMatrix*vec4(place.x,0.,place.y,1.);
        vec2 aside=normalize(vec2(viewMatrix[0][0],viewMatrix[2][0]));
        // Seen from above they lean back, otherwise only their upper edges would be left.
        vec3 up=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
        up=normalize(mix(vec3(0.,1.,0.),up,.75*smoothstep(.25,.9,1.-up.y)));
        foot.xz+=aside*position.x*shape.x;foot.xyz+=up*position.y*shape.y;
        gl_Position=projectionMatrix*viewMatrix*foot;
      }`,
    fragmentShader:`varying vec2 at;varying float seed;uniform float clock;
      // The pattern repeats after 32 cells, so it can rise for ever without losing precision.
      float hash(vec2 p){p=mod(p,32.);p=fract(p*vec2(.1031,.1130));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
      float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
      float cloud(vec2 p,float rise){return noise(p-vec2(0.,mod(rise,32.)))*.55
        +noise(p*2.+7.3-vec2(0.,mod(rise*2.3,32.)))*.3+noise(p*4.+1.7-vec2(0.,mod(rise*5.,32.)))*.15;}
      void main(){
        float y=at.y;
        float sway=(cloud(vec2(seed*3.1,y*1.4),clock*1.1)-.5)*.75*y;
        float x=at.x+sway;
        float body=.40*pow(max(0.,1.-y),.62)*smoothstep(-.22,.20,y);
        float lick=cloud(vec2(at.x*5.+seed*17.,y*2.4),clock*2.2);
        float dense=1.-abs(x)/max(body,.001)-(1.-lick)*(.25+1.15*y)+.32;
        float soft=smoothstep(0.,.65,dense)*smoothstep(.0,.24,y)*(1.-smoothstep(.6,1.,y));
        float heat=clamp(dense*(1.15-y),0.,1.)*smoothstep(.0,.9,soft);
        vec3 color=mix(vec3(.75,.045,.002),vec3(1.,.20,.008),smoothstep(.0,.38,heat));
        color=mix(color,vec3(1.15,.50,.07),smoothstep(.35,.9,heat));
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor=vec4(gl_FragColor.rgb*soft*.66,soft*.42);
      }`});
  const flames=new THREE.Mesh(geometry,material);flames.position.set(...center);flames.renderOrder=2;
  return flames;
}
