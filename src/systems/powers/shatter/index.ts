import {
  BufferGeometry, CubeTexture, DoubleSide, DynamicDrawUsage, Float32BufferAttribute,
  Frustum, Group, InstancedBufferGeometry, InstancedInterleavedBuffer, InterleavedBuffer,
  InterleavedBufferAttribute, Matrix3, Matrix4, Mesh, ShaderMaterial, Sphere,
  UniformsLib, UniformsUtils, Vector2, Vector3,
} from 'three'
import type { Context, Frame, Hit, System } from '../../../core/types'
import { budget, fracture } from './fracture'
import { pavement, surface, type Surface } from './surface'
import { webVertex, webFragment, shardVertex, shardFragment, sprayVertex, sprayFragment } from './shaders'

interface Break {
  site:Surface
  born:number
  marks?:Float32Array
  shards?:Float32Array
  mist?:Float32Array
  visible:boolean
}

// One triangular prism, plus a contact shadow. The three original corners
// are instance attributes, so the silhouettes agree with their holes.
function prism() {
  const v:number[] = []
  for (const side of [1,-1]) for (let j=0;j<3;j++) v.push(j,side,0)
  for (let i=0;i<3;i++) {
    const j = (i+1)%3
    v.push(i,1,1, i,-1,1, j,-1,1, i,1,1, j,-1,1, j,1,1)
  }
  for (let j=0;j<3;j++) v.push(j,0,2)
  return v
}

function renderer(ctx:Context, low:boolean) {
  const group = new Group()
  group.name = 'Shatter'
  ctx.root.add(group)
  const limits = budget(low)
  const uniforms = {
    ...UniformsUtils.clone(UniformsLib.fog),
    clockTime:{value:0}, sunlight:{value:new Vector3()}, lightLevel:{value:1},
    skyMap:{value:null as CubeTexture|null}, skyLevel:{value:0}, skyRotation:{value:new Matrix3()},
    sparkle:{value:1}, breeze:{value:new Vector2()},
  }
  const rotation = new Matrix4()
  function batch(field:'marks'|'shards'|'mist', name:string, capacity:number,
                 attributes:Record<string,number>, vertexShader:string, fragmentShader:string, template?:number[]) {
    const geometry = template ? new InstancedBufferGeometry() : new BufferGeometry()
    if (template) geometry.setAttribute('position', new Float32BufferAttribute(template,3))
    const stride = Object.values(attributes).reduce((a,b)=>a+b,0)
    const data = new Float32Array(capacity*stride)
    const buffer = (template ? new InstancedInterleavedBuffer(data,stride) :
      new InterleavedBuffer(data,stride)).setUsage(DynamicDrawUsage)
    let offset = 0
    for (const [attr,size] of Object.entries(attributes)) {
      geometry.setAttribute(attr,new InterleavedBufferAttribute(buffer,size,offset))
      offset += size
    }
    const material = new ShaderMaterial({
      uniforms, vertexShader, fragmentShader, fog:true, transparent:true, depthWrite:false, side:DoubleSide,
      polygonOffset:field==='marks', polygonOffsetFactor:-.5, polygonOffsetUnits:-1,
    })
    material.forceSinglePass = true
    const mesh = new Mesh(geometry,material)
    mesh.name = name
    mesh.renderOrder = field==='marks' ? 1 : field==='shards' ? 2 : 3
    mesh.visible = mesh.matrixAutoUpdate = mesh.frustumCulled = false
    group.add(mesh)
    return {
      upload(list:Break[]) {
        let used = 0
        for (const e of list) {
          const source = e[field]
          if (!e.visible || !source) continue
          data.set(source,used)
          used += source.length
        }
        if (geometry instanceof InstancedBufferGeometry) geometry.instanceCount = used/stride
        else geometry.setDrawRange(0,used/stride)
        mesh.visible = used>0
        buffer.clearUpdateRanges()
        if (used) {
          buffer.addUpdateRange(0,used)
          buffer.needsUpdate = true
        }
      },
      dispose(){ geometry.dispose(); material.dispose() },
    }
  }
  const web = batch('marks','Broken panes and spall',limits.vertices*(low?8:16),
    {position:3,uv:2,edgeMask:3,fracture:4},webVertex,webFragment)
  const glass = batch('shards','Tumbling plates',limits.shards*8,
    {cornerA:3,cornerB:3,cornerC:3,velocity:3,spin:4,launch:4},shardVertex,shardFragment,prism())
  const grit = batch('mist','Glass fines and grit',limits.spray*8,
    {startAt:3,drift:3,mote:4},sprayVertex,sprayFragment,
    [-1,-1,0, 1,-1,0, 1,1,0, -1,-1,0, 1,1,0, -1,1,0])
  return {
    upload(list:Break[]) { web.upload(list); glass.upload(list); grit.upload(list) },
    update(f: Frame) {
      uniforms.clockTime.value = f.time
      uniforms.sunlight.value.copy(f.sun)
      uniforms.lightLevel.value = .12+.88*f.daylight
      uniforms.sparkle.value = f.reducedMotion ? 0 : (.14+.86*f.daylight)*(1-.79*(f.storm??0))
      uniforms.breeze.value.copy(f.wind)
      const env = ctx.scene?.environment
      if (env instanceof CubeTexture) {
        uniforms.skyMap.value = env
        uniforms.skyLevel.value = ctx.scene.environmentIntensity*2.1
        uniforms.skyRotation.value.setFromMatrix4(rotation.makeRotationFromEuler(ctx.scene.environmentRotation)).transpose()
      } else {
        uniforms.skyLevel.value = 0
        uniforms.skyMap.value = null
      }
    },
    dispose() {
      group.removeFromParent()
      web.dispose(); glass.dispose(); grit.dispose()
      group.clear()
    },
  }
}

export default function create(ctx:Context):System {
  const low = ctx.mobile || ctx.tier==='low'
  const list:Break[] = []
  const clip = new Matrix4(), frustum = new Frustum(), bounds = new Sphere()
  // The interactive world compiles these materials alongside the district.
  // Keep simulated worlds without a GPU lazy.
  let draw=ctx.renderer?renderer(ctx,low):undefined, dirty = false
  function strike(hit: Hit) {
    const site = hit.shatterSurface??surface(ctx,hit), { center,normal } = site
    const born = ctx.frame.time
    // A sloping roof naturally occludes falling shards. Only flat decks can
    // support a horizontal bed of glass at the pick height.
    const floor = normal.y<.999 ? pavement(ctx,center.x+normal.x,center.z+normal.z) ?? 0 : center.y
    const data = fracture(site,hit,born,floor,low,ctx.frame.reducedMotion)
    // A second hit can release more glass, but never layer two dark rooms
    // on top of each other. Only the newest eight showers remain in flight.
    for (const e of list) {
      if (site.section===e.site.section && center.distanceToSquared(e.site.center)<.04)
        e.marks = undefined
    }
    if (list.length >= (low?8:16)) list.shift()
    if (list.length >= 8) {
      const oldest = list[list.length-8]
      oldest.shards = oldest.mist = undefined
    }
    const detail={site,born,...data,visible:false}
    list.push(detail)
    if(ctx.frame.mode==='orbit'&&site.kind!=='water'&&ctx.camera.position.distanceToSquared(center)>32**2)
      ctx.glassImpact={site,born}
    else ctx.glassImpact=undefined
    dirty = true
  }
  function clear() {
    list.length = 0
    ctx.glassImpact=undefined
    draw?.upload(list)
    dirty = false
  }
  return {
    onEvent(e) {
      if (e.kind==='ui' && e.action==='reset') clear()
      if (e.kind==='hit' && e.hit.type==='shatter') strike(e.hit)
    },
    update(f) {
      const close=ctx.glassImpact
      if(close&&(f.mode!=='orbit'||f.time-close.born>2.72||(close.site.section&&close.site.section.phase!=='intact')))
        ctx.glassImpact=undefined
      if (!list.length) return
      const camera = ctx.camera
      frustum.setFromProjectionMatrix(clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
      let any = false
      for (let i=list.length-1;i>=0;--i) {
        const e = list[i], s = e.site, age = f.time-e.born
        if (e.shards && age>=2.72) {
          e.shards = e.mist = undefined
          dirty = true
        }
        if (e.marks && (s.kind==='water' || (s.section && s.section.phase!=='intact') ||
          (s.kind==='ground' && Math.abs((ctx.groundDamage?.(s.center.x,s.center.z)??s.center.y)-s.center.y)>.05))) {
          e.marks = undefined
          dirty = true
        }
        if (!e.marks && !e.shards) { list.splice(i,1); dirty = true; continue }
        bounds.center.copy(s.center)
        bounds.radius = e.shards ? Math.min(46,6+age*age*5.5) : 2.5
        const visible = ctx.glassImpact?.site===s || (f.mode!=='globe' &&
          camera.position.distanceToSquared(s.center)<(low?156:318)**2 && frustum.intersectsSphere(bounds))
        if (visible!==e.visible) { e.visible = visible; dirty = true }
        any ||= visible
      }
      if (any) {
        draw ??= renderer(ctx,low)
        draw.update(f)
      }
      if (dirty) { draw?.upload(list); dirty = false }
    },
    dispose() { ctx.glassImpact=undefined; list.length = 0; draw?.dispose(); draw = undefined },
  }
}
