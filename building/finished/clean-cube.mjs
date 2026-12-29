// A captured cube without invalid or excessive numbers, before it is blurred (PMREMGenerator) or gets its coarse levels.
// One NaN or infinite point in a capture spoils every blurred level, and with them everything rough that is lit by it. Values above 65,504 become infinite in a half-float cube.
//   const clean=createCubeCleaner({THREE,renderer});   capture.update(renderer,scene);   const env=pmrem.fromCubemap(clean(cube).texture);
// cube: a WebGLCubeRenderTarget, half float or float. Without a second argument the result lies in a cube of the cleaner's own (same size and type, with coarse levels); it holds until the next call.
export const SHADER={vertexShader:"varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*viewMatrix*modelMatrix*vec4(d,1.);}",
  fragmentShader:"uniform samplerCube u;uniform float top;varying vec3 d;void main(){vec3 c=textureLod(u,d,0.).rgb;gl_FragColor=vec4(mix(clamp(c,0.,top),vec3(0.),greaterThan(floatBitsToUint(c)&0x7fffffffu,uvec3(0x7f800000u))),1.);}"};
export function createCubeCleaner({THREE,renderer,top=200}){
  const own=new Map(),cameras=new Map(),geometry=new THREE.BoxGeometry(),material=new THREE.ShaderMaterial({name:"clean cube",...SHADER,uniforms:{u:{value:null},top:{value:top}},side:THREE.BackSide,depthTest:false,depthWrite:false}),scene=new THREE.Scene();scene.add(new THREE.Mesh(geometry,material));
  function clean(source,target=null){
    const {width,texture:{type}}=source,key=width+"/"+type;if(!target){target=own.get(key);if(!target)own.set(key,target=new THREE.WebGLCubeRenderTarget(width,{type,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,depthBuffer:false}));}
    if(target===source)throw Error("a cube cannot be cleaned into itself");let camera=cameras.get(target);if(!camera)cameras.set(target,camera=new THREE.CubeCamera(.1,9,target));
    material.uniforms.u.value=source.texture;try{camera.update(renderer,scene);}finally{material.uniforms.u.value=null;}return target;
  }
  clean.dispose=()=>{for(const t of own.values())t.dispose();own.clear();cameras.clear();geometry.dispose();material.dispose();};return clean;
}
