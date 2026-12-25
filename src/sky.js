import * as T from '../vendor/three.module.min.js'
import { globals } from './particles.js'
import { picture } from './resources.js'

const vertex=`
  varying vec2 vUv;
  void main(){
    vUv=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`
// A still painting of a Caribbean evening. Only the water moves, and light from the tree falls on the sand.
// All custom passes use display-referred RGB, preserving very fine blue and gold sparks.
const sky=globals+`
  varying vec2 vUv;
  uniform sampler2D plate;
  uniform float portrait, intensity;
  uniform vec2 floorPoint;
  uniform vec3 flareA,flareB;

  void main(){
    vec2 p=vUv;
    vec2 tc=p;
    float aspect=screen.x/screen.y;
    float wide=portrait>.5?.4865:1.778;
    // Never stretch: on tall or narrow windows the sides are cropped instead.
    tc.x=.5+(tc.x-.5)*min(1.,aspect/wide);
    float ground=portrait>.5?.348:.26;
    tc.y=p.y<floorPoint.y?p.y*ground/floorPoint.y:
      ground+(p.y-floorPoint.y)*(1.-ground)/(1.-floorPoint.y);
    float skyline=portrait>.5?.445:.415;
    float beach=portrait>.5?.4:.312;
    float sea=smoothstep(beach,beach+.012,tc.y)*(1.-smoothstep(skyline-.006,skyline,tc.y));
    // Only blue water moves: the hut, trunks, lights and foam in front of it stay put.
    vec3 still=texture2D(plate,tc).rgb;
    sea*=smoothstep(.06,.2,still.b-still.r);
    float near=clamp((skyline-tc.y)/(skyline-beach),0.,1.);
    vec2 swell=vec2(sin(tc.y*mix(1900.,620.,near)+wind*1.5+sin(tc.x*23.)*2.),
      sin(tc.x*41.+wind*.9+tc.y*300.))*vec2(.0016,.0011)*(.25+near)*sea;
    vec3 col=texture2D(plate,tc+swell).rgb;
    float bright=smoothstep(.42,.85,min(col.r,col.b));
    col*=1.+sea*bright*.5*sin(wind*2.6+tc.x*310.+tc.y*970.);
    // Evening exposure, darker right behind the tree so that it carries the light.
    // Moon and string lights keep their full glow.
    float shine=smoothstep(.83,1.,col.g)*smoothstep(beach,beach+.02,tc.y);
    col*=mix(vec3(.7,.69,.75),vec3(1.12,1.08,1.),shine);
    vec2 uv=(p-.5)*vec2(aspect,1.);
    vec2 base=(p-floorPoint)*vec2(aspect,1.);
    vec2 axis=base-vec2(0.,.29);
    col*=1.-.5*exp(-7.5*dot(axis*vec2(1.5,.86),axis*vec2(1.5,.86)));
    col*=.56+.44*smoothstep(0.,.34,p.y);
    col*=1.-.25*smoothstep(.86,1.,p.y);
    float d=length(base*vec2(1.,5.5));
    float energy=smoothstep(.02,.48,grow)*(1.-spread);
    vec3 lamp=mix(vec3(1.,.72,.4),vec3(.86,.86,1.),silver*.55);
    col+=lamp*(.24*exp(-d*7.5)+.05*exp(-abs(d-.19)*20.))*energy;
    col+=lamp*.3*exp(-d*9.)*(rise+flash);
    if(spread>.002){
      float dist=length(axis);
      col*=1.-.34*spread;
      col+=spread*(vec3(.17,.08,.2)*exp(-dist*5.)+vec3(1.,.67,.36)*exp(-dist*17.)*.3);
    }
    vec2 qA=(p-flareA.xy)*vec2(aspect,1.);
    vec2 qB=(p-flareB.xy)*vec2(aspect,1.);
    col+=vec3(.3,.21,.15)*flareA.z*exp(-length(qA)*6.78);
    col+=vec3(.22,.25,.31)*flareB.z*exp(-length(qB)*6.45);
    gl_FragColor=vec4(col*intensity,1.);
  }
`
export function scenicBackdrop(scene, uniforms) {
  const mapLoader=new T.TextureLoader()
  const cache=new Map()
  const mesh=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms,depthTest:false,depthWrite:false,vertexShader:vertex,fragmentShader:sky
  }))
  mesh.frustumCulled=false
  mesh.renderOrder=-100
  scene.add(mesh)
  const load=(phone,look)=>{
    const url=picture(phone?'beach-phone':'beach-wide')
    if(!cache.has(url))cache.set(url,mapLoader.loadAsync(url).catch(e=>{cache.delete(url);throw e}))
    return cache.get(url)
  }
  load.dispose=()=>{
    for(const pending of cache.values())pending.then(tex=>tex.dispose(),()=>{})
    cache.clear()
  }
  return load
}

const reduce=`
  varying vec2 vUv;
  uniform sampler2D source;
  uniform vec2 texel;
  uniform float threshold;
  vec3 fetchGlow(vec2 p){
    vec3 c=texture2D(source,p).rgb;
    float b=dot(c,vec3(.276,.55,.174));
    return c*smoothstep(threshold-.08,threshold+.24,b);
  }
  void main(){
    vec2 xy=texel*.726;
    vec3 sum=fetchGlow(vUv+xy)+fetchGlow(vUv-xy)
      +fetchGlow(vUv+vec2(xy.x,-xy.y))+fetchGlow(vUv+vec2(-xy.x,xy.y));
    gl_FragColor=vec4(sum*.25,1.);
  }
`
const finish=`
  varying vec2 vUv;
  uniform sampler2D source,l1,l2,l3,l4,l5;
  uniform float strength;
  void main(){
    vec3 base=texture2D(source,vUv).rgb;
    vec3 g=texture2D(l1,vUv).rgb*.22+texture2D(l2,vUv).rgb*.34+
      texture2D(l3,vUv).rgb*.54+texture2D(l4,vUv).rgb*.56+texture2D(l5,vUv).rgb*.57;
    vec3 color=base+g*strength*(1.-base*.71);
    color+=(fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5)*.004;
    gl_FragColor=vec4(color,1.);
  }
`

// A five-octave bloom pyramid. No multisample target or full-resolution blur.
export class Glow {
  constructor(renderer) {
    this.renderer=renderer
    this.main=new T.WebGLRenderTarget(4,4,{depthBuffer:true})
    this.mips=Array.from({length:5},()=>new T.WebGLRenderTarget(2,2,{depthBuffer:false}))
    this.camera=new T.OrthographicCamera(-1,1,1,-1,0,1)
    this.screen=new T.Scene()
    const opts={vertexShader:vertex,depthTest:false,depthWrite:false}
    this.pass=new T.ShaderMaterial({...opts,fragmentShader:reduce,uniforms:{
      source:{value:null},threshold:{value:0},texel:{value:new T.Vector2()}
    }})
    this.composite=new T.ShaderMaterial({...opts,fragmentShader:finish,uniforms:{
      source:{value:this.main.texture},strength:{value:1},
      ...Object.fromEntries(this.mips.map((m,i)=>['l'+(i+1),{value:m.texture}]))
    }})
    this.plane=new T.Mesh(new T.PlaneGeometry(2,2),this.pass)
    this.plane.frustumCulled=false
    this.screen.add(this.plane)
  }
  resize(w,h) {
    this.main.setSize(w,h)
    this.mips.forEach((m,i)=>m.setSize(Math.max(1,Math.round(w/2**(i+1))),Math.max(1,Math.round(h/2**(i+1)))))
  }
  draw(scene,camera,strength) {
    const gpu=this.renderer
    gpu.setRenderTarget(this.main)
    gpu.render(scene,camera)
    this.plane.material=this.pass
    let src=this.main
    const u=this.pass.uniforms
    for (let i=0;i<this.mips.length;i++) {
      u.source.value=src.texture
      u.texel.value.set(1/src.width,1/src.height)
      u.threshold.value=i===0?.56:-.3
      const target=this.mips[i]
      gpu.setRenderTarget(target)
      gpu.render(this.screen,this.camera)
      src=target
    }
    this.composite.uniforms.strength.value=strength
    this.plane.material=this.composite
    gpu.setRenderTarget(null)
    gpu.render(this.screen,this.camera)
  }
}
