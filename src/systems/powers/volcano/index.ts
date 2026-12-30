import * as T from 'three'
import type { Context, Disaster, Frame, System } from '../../../core/types'
import { createThermalVolume } from '../../fire/thermalVolume'
import { crust, crustFragment, crustVertex } from './crust'
import { cloudFragment, clouds, cloudVertex, spatter, spatterFragment, spatterVertex } from './ejecta'
import { columnFragment, columnVertex } from './column'
import { lakeHeight, spread, strikeAngle } from './terrain'

const shared=/*glsl*/`
uniform float age, day, radius, phase, lake, storm, motion;
uniform vec3 sun;
uniform vec2 wind, lean;
float sat(float x){return clamp(x,0.,1.);}
`
const detail=/*glsl*/`
uniform highp sampler3D field;
vec4 eddy(vec3 p){return texture(field,p)-.5;}
`
const contactVertex=/*glsl*/`
varying vec2 point;
void main(){
  point=position.xz;
  vec4 mvPosition=modelViewMatrix*vec4(point.x,.174/radius,point.y,1.);
`
const contactFragment=/*glsl*/`
varying vec2 point;
void main(){
  vec4 grain=eddy(vec3(point*1.78,phase));
  vec4 dust=eddy(vec3(point*8.7,.12)+grain.xyz*.14);
  float d=length(point)+.21*grain.g+.073*dust.b;
  float edge=.67*smoothstep(.06,1.82,age);
  float shadow=1.-smoothstep(edge-.16,edge+.121,d);
  gl_FragColor=vec4(.012,.008,.007,shadow*(.72+.21*dust.r));
`

// Three owns these textures through the district lifetime. The untextured
// fallback also supports a headless replay without the browser image loader.
function stoneTexture(normal:boolean) {
  if(typeof document==='undefined') return new T.Texture()
  const name=normal ? 'stone-normal' : 'stone'
  const t=new T.TextureLoader().load(import.meta.env.BASE_URL+'lakeshore/'+name+'.webp')
  t.name='Volcano / '+name
  t.wrapS=t.wrapT=T.RepeatWrapping
  t.anisotropy=2
  return t
}

function resources(low:boolean) {
  const field=createThermalVolume()
  const basalt=stoneTexture(false), relief=low ? basalt : stoneTexture(true)
  const land=crust(), fragments=spatter(low), ash=clouds(low)
  const shade=new T.PlaneGeometry(1.92,1.92).rotateX(-Math.PI/2)
  const smoke=new T.BoxGeometry(2,2.16,2)
  smoke.boundingSphere=new T.Sphere(new T.Vector3(0,1.37,0),2.31)
  return { field,basalt,relief,land,fragments,ash,shade,smoke,dispose(){
    field.dispose()
    basalt.dispose()
    if(relief!==basalt) relief.dispose()
    for(const g of [land,fragments,ash,shade,smoke]) g.dispose()
  }}
}

function vent(low:boolean,data:ReturnType<typeof resources>) {
  const root=new T.Group()
  root.name='Volcanic vent'
  root.visible=false
  const u={
    age:{value:0}, day:{value:1}, radius:{value:1}, phase:{value:0}, lake:{value:0},
    storm:{value:0}, motion:{value:1}, samples:{value:0}, sun:{value:new T.Vector3()},
    sunView:{value:new T.Vector3()}, wind:{value:new T.Vector2()}, lean:{value:new T.Vector2()},
    field:{value:data.field}, basalt:{value:data.basalt}, relief:{value:data.relief}
  }
  function layer(name:string,geometry:T.BufferGeometry,vertex:string,fragment:string,order=0) {
    const material=new T.ShaderMaterial({
      name,defines:low ? { VENT_LOW:1 } : {},
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...u},
      fog:true,transparent:order!==0,depthWrite:order===0,
      // The HDR colour target carries remaining optical transmittance in
      // alpha. Prevent the distant skyline from fogging the ash a second time.
      blending:order===0?T.NoBlending:T.CustomBlending,
      blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
      side:geometry===data.smoke ? T.BackSide : T.FrontSide,
      vertexShader:'#include <fog_pars_vertex>\n'+shared+vertex+`
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
      fragmentShader:'#include <fog_pars_fragment>\n'+shared+detail+fragment+`
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        ${geometry===data.smoke?'':'#include <fog_fragment>'}
      }`
    })
    const mesh=new T.Mesh(geometry,material)
    mesh.name=name
    mesh.renderOrder=order
    root.add(mesh)
    return mesh
  }
  layer('Basalt and overflows',data.land,crustVertex,crustFragment)
  layer('Basalt contact',data.shade,contactVertex,contactFragment,1)
  const spray=layer('Strombolian jets',data.fragments,spatterVertex,spatterFragment)
  const smoke=layer('Convecting ash',data.smoke,columnVertex,columnFragment,2)
  const clouds=layer('Pyroclastic dust',data.ash,cloudVertex,cloudFragment,3)
  let c=1,s=0, scale=1
  return {
    root, current:undefined as Disaster|undefined, sequence:0, live:false,
    start(d:Disaster,order:number) {
      this.current=d
      this.sequence=order
      root.position.set(d.x,d.y,d.z)
      root.rotation.y=u.phase.value=strikeAngle(d.seed)
      c=Math.cos(root.rotation.y)
      s=Math.sin(root.rotation.y)
      scale=spread(d.seed)
      root.scale.set(d.radius*scale,d.radius,d.radius)
      u.radius.value=d.radius
    },
    update(f:Frame,camera:T.PerspectiveCamera,recent:boolean) {
      const d=this.current
      if(!d) return
      if(!this.live && !recent) {
        this.current=undefined
        root.visible=false
        return
      }
      const age=u.age.value=this.live ? d.age : d.duration
      root.visible=age>=.1
      spray.visible=age>.27 && age<18.94
      smoke.visible=age>.36 && age<18.96
      clouds.visible=age>.13 && age<18.98
      u.day.value=f.daylight
      u.motion.value=f.reducedMotion ? .21 : 1
      u.storm.value=f.storm??0
      u.sun.value.set(c*f.sun.x-s*f.sun.z,f.sun.y,s*f.sun.x+c*f.sun.z)
      if(!this.live) return
      u.sunView.value.copy(f.sun).transformDirection(camera.matrixWorldInverse)
      u.lake.value=lakeHeight(age)
      u.wind.value.set((c*f.wind.x-s*f.wind.y)/scale,s*f.wind.x+c*f.wind.y).multiplyScalar(1/d.radius)
      u.lean.value.copy(u.wind.value).multiplyScalar(4.3)
      u.lean.value.x+=.085*(c*d.dx-s*d.dz)
      u.lean.value.y+=.085*(s*d.dx+c*d.dz)
      u.lean.value.clampLength(0,.41)
      const distance=camera.position.distanceTo(root.position)/d.radius
      u.samples.value=low ? (recent ? 15 : 10) : (!recent || distance>8 ? 17 : 30)
    }
  }
}

export default function create(ctx:Context):System {
  const low=ctx.mobile || ctx.tier==='low'
  const data=resources(low)
  const group=new T.Group()
  group.name='Volcanoes'
  ctx.root.add(group)
  const slots:ReturnType<typeof vent>[]=[]
  function allocate() {
    const slot=vent(low,data)
    slots.push(slot)
    group.add(slot.root)
    return slot
  }
  // Warm one material set. Additional simultaneous events reuse all geometry
  // and programs. The director caps live disasters at eight.
  allocate()
  let order=0
  function begin(d:Disaster) {
    if(d.type!=='volcano') return
    let free:typeof slots[number]|undefined
    for(const slot of slots) {
      if(slot.current?.id===d.id) {
        slot.current=d
        slot.live=true
        return
      }
      if(!slot.current) free=slot
    }
    let slot=free
    if(!slot && slots.length>=3) {
      const oldest=slots.reduce((a,b)=>a.sequence<b.sequence ? a : b)
      if(slots.length>=8 || (oldest.current && oldest.current.age>=oldest.current.duration)) slot=oldest
    }
    slot??=allocate()
    slot.start(d,++order)
    slot.live=true
  }
  function reset() {
    order=0
    for(const slot of slots) {
      slot.root.visible=slot.live=false
      slot.current=undefined
    }
  }
  return {
    onEvent(e) {
      if(e.kind==='ui' && e.action==='reset') reset()
      if(e.kind==='start') begin(e.disaster)
    },
    update(f) {
      for(const slot of slots) slot.live=false
      for(const d of f.disasters) begin(d)
      for(const slot of slots) slot.update(f,ctx.camera,slot.sequence>order-3)
    },
    dispose() {
      reset()
      group.removeFromParent()
      group.traverse(o=>{if(o instanceof T.Mesh) o.material.dispose()})
      data.dispose()
    }
  }
}
