import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import sharp from 'sharp'
import { Group, Mesh, PerspectiveCamera, ShaderLib, Texture } from 'three'
import type { MeshStandardMaterial } from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Frame, MapData, Road, XZ } from '../../src/core/types'
import { Frontages, standing } from '../../src/systems/shops/frontage'
import { distance, highRange, lowRange, select } from '../../src/systems/shops/lod'
import { Writer, stride } from '../../src/systems/shops/geometry'
import { detailQuads, simpleQuads, Pool } from '../../src/systems/shops/pool'
import { Surface, shopMaterial } from '../../src/systems/shops/material'
import { loadPhotos, makeAtlas, paintAtlas, trades } from '../../src/systems/shops/atlas'
import create from '../../src/systems/shops'

function lot(left = -11, right = 11, z = 0): XZ[] {
  return [[left,z],[right,z],[right,z-12],[left,z-12]]
}
function street(z = 9): Road {
  return { kind: 'residential', width: 6, path: [[-150,z],[150,z]] }
}
function district(overrides: Partial<MapData> = {}) {
  return prepareCity({ id: 'shops', name: 'Test', lat: 0, lon: 0, country: '', radius: 1400,
    buildings: [{ outline: lot(), height: 59 }], areas: [], roads: [street()], attribution: '', ...overrides })
}

test('uses road-facing polygon edges, regardless of winding, redundant points and diagonal bearings', () => {
  for (const angle of [0, .41, 1.8, -2.2]) {
    const c = Math.cos(angle), s = Math.sin(angle)
    const rotate = ([x,z]: XZ): XZ => [c * x - s * z, s * x + c * z]
    const p = lot()
    p.splice(1, 0, [0,0])
    p.push(p[0])
    for (const outline of [p, p.slice().reverse()]) {
      const road = street()
      road.path = road.path.map(rotate)
      const city = district({ roads: [road], buildings: [{ outline: outline.map(rotate), height: 13 }] })
      const sampler = new Frontages(city)
      const bays = sampler.get(city.buildings[0])
      assert.equal(bays.length, 2)
      assert.equal(sampler.get(city.buildings[0]), bays)
      assert.equal(new Set(bays.map(b => b.sign)).size, bays.length)
      for (const bay of bays) {
        assert.ok(Math.abs(bay.nx + s) < 1e-6 && Math.abs(bay.nz - c) < 1e-6)
        assert.ok(Math.abs(bay.x * bay.nx + bay.z * bay.nz) < 1e-6)
        assert.ok(bay.depth <= 1.62 && bay.depth > 1)
      }
    }
  }
})

test('checks the whole wall for road clearance and rejects ineligible or inaccessible lots', () => {
  const bays = (options: Partial<MapData>) => {
    const city = district(options)
    return new Frontages(city).get(city.buildings[0])
  }
  assert.equal(bays({ roads: [] }).length, 0)
  assert.equal(bays({ roads: [{...street(), bridge: true}] }).length, 0)
  assert.equal(bays({ roads: [{...street(), kind: 'motorway'}] }).length, 0)
  assert.equal(bays({ roads: [street(3.72)] }).length, 0)
  const tight = bays({ roads: [street(4.2)] })
  assert.ok(tight.length && tight.every(b => Math.abs(b.depth - .96) < 1e-6))
  assert.equal(bays({ buildings: [{ outline: lot(), height: 3.9 }] }).length, 0)
  assert.equal(bays({ buildings: [{ outline: lot(), height: 16, minHeight: 5 }] }).length, 0)
  assert.equal(bays({ buildings: [{ outline: lot(), height: 16, kind: 'landmark:civic' }] }).length, 0)
  assert.equal(bays({ areas: [{kind: 'water', outline: [[-20,.4],[20,.4],[20,6],[-20,6]]}] }).length, 0)
  const inlet = bays({ areas: [{kind: 'water', outline: [[-3.9,.41],[-3.5,.51],[-3.6,1.1]]}] })
  assert.equal(inlet.length,1)
  assert.ok(inlet[0].x > 0)
  assert.equal(bays({ buildings: [{outline: lot(),height: 30},
    {outline: [[-20,.5],[20,.5],[20,4],[-20,4]],height: 18}] }).length, 0)
  const corner = bays({ roads: [street(),{ kind: 'motorway',width: 4,path: [[-10,0],[-10,20]] }] })
  assert.equal(corner.length, 1)
  assert.ok(corner[0].x > 0)
})

test('overlapping building parts share a single retail frontage', () => {
  const city = district({buildings:[
    {outline:lot(),height:24},
    {outline:lot().reverse(),height:12},
    {outline:lot(11,23),height:13},
  ]})
  const registry = new Frontages(city)
  assert.equal(registry.get(city.buildings[0]).length, 2)
  assert.equal(registry.get(city.buildings[1]).length, 0)
  assert.equal(registry.get(city.buildings[2]).length, 1)
})

test('avoids reusing the same interior with another sign on a short block', () => {
  const city = district({buildings:[{outline:lot(-23,23),height:24}]})
  const bays = new Frontages(city).get(city.buildings[0])
  assert.ok(bays.length >= 4)
  const rooms = bays.map(({sign}) => Math.floor(sign / 6) + (sign % 6 >= 3 ? 8 : 0))
  assert.equal(new Set(rooms).size, bays.length)
})

test('draws finite right-handed geometry within the measured depth and first intact section', () => {
  const city = district()
  const bay = new Frontages(city).get(city.buildings[0])[0]
  const stream = new Writer(new Float32Array(detailQuads * 4 * stride))
  const [a,b,n] = [0,0,0].map(() => new Float64Array(3))
  for (let sign = 0; sign < 48; ++sign) {
    const model = {...bay, sign, seed: sign * 960033, width: sign % 2 ? 4.63 : 15.9,
      depth: sign % 3 ? 1.62 : .59 }
    for (const near of [true,false]) {
      const count = stream.write(model,near,0,near ? detailQuads : simpleQuads)
      const faces = new Set<number>()
      const v = stream.array
      for (let q = 0; q < count; ++q) {
        const i = q * stride * 4
        for (let j = 0; j < 3; ++j) {
          a[j] = v[i + stride + j] - v[i + j]
          b[j] = v[i + 3 * stride + j] - v[i + j]
          n[j] = v[i + 3 + j]
        }
        const dot = n[0]*(a[1]*b[2]-a[2]*b[1]) + n[1]*(a[2]*b[0]-a[0]*b[2]) + n[2]*(a[0]*b[1]-a[1]*b[0])
        assert.ok(dot > 0 && Math.abs(Math.hypot(...n) - 1) < 1e-5)
        faces.add(v[i+11])
        const eyeLevel = v[i+1] <= 1.9 && v[i+1] + b[1] >= 1.55
        for (let k = i; k < i + 4 * stride; k += stride) {
          assert.ok(v[k+2] > .012 && v[k+2] <= model.depth + .001)
          if (eyeLevel) assert.ok(v[k+2] < .25)
          assert.ok(v[k+1] > .02 && v[k+1] < model.building.sections[0].y1)
          assert.ok(v[k+1] <= 4.866)
          assert.ok(Math.abs(v[k]-bay.x) < model.width * .5 + .01)
        }
      }
      for (const face of [Surface.Display,Surface.Door,Surface.Sign,Surface.Upstairs,Surface.Metal]) {
        assert.ok(faces.has(face))
      }
    }
  }
})

test('door and display panes share a continuous room, a single address and a stable layout at both LODs', () => {
  const city = district(), bay = new Frontages(city).get(city.buildings[0])[0]
  const stream = new Writer(new Float32Array(detailQuads * 4 * stride))
  for (let sign = 0; sign < 48; ++sign) {
    const model = {...bay, sign, seed: 9703 * sign, width: 16.025, depth: 1.62}
    const glass = (near: boolean) => {
      const n = stream.write(model, near, 0, near ? detailQuads : simpleQuads)
      const v = stream.array
      let address = 0, doors = 0, grades = 0, open = 0, displays = 0
      const intervals: number[] = []
      for (let q = 0; q < n; ++q) {
        const i = q * stride * 4
        const face = v[i + 11], id = v[i + 12]
        if (face === Surface.Plaque && id < 15) ++address
        if (face === Surface.Paper && id === 3) ++grades
        if (face !== Surface.Door && face !== Surface.Display) continue
        assert.equal(id % 8, Math.floor(sign / 6))
        if (id >= 8) ++displays
        if (!open) open = v[i + 16]
        for (let k = i; k < i + 4 * stride; k += stride) {
          assert.ok(Math.abs(v[k] - model.x - v[k + 15]) < .0001)
          assert.equal(v[k + 16], open)
          assert.equal(v[k + 17], model.seed % 4096)
          assert.equal(v[k + 18], sign)
        }
        if (face === Surface.Door) {
          ++doors
          assert.ok(Math.abs(v[i + 13] - 1.09) < .001 || Math.abs(v[i + 13] - 1.88) < .001)
          assert.ok(v[i + 2] < .09)
        } else assert.ok(v[i + 2] > .12)
        intervals.push(v[i + 15], v[i + 13])
      }
      assert.equal(doors, 1)
      assert.equal(displays, 1)
      assert.equal(address, near ? 1 : 0)
      assert.ok(grades <= 1)
      assert.ok(intervals.length >= 4)
      return intervals
    }
    assert.deepEqual(glass(true), glass(false))
  }
})

test('short first sections have no upper transoms', () => {
  const city = district({buildings:[{outline:lot(),height:4.5}]})
  const bay = new Frontages(city).get(city.buildings[0])[0]
  const stream = new Writer(new Float32Array(detailQuads * 4 * stride))
  const n = stream.write(bay,true,0,detailQuads)
  for (let i = 0; i < n * 4 * stride; i += stride) {
    assert.notEqual(stream.array[i + 11], Surface.Upstairs)
    assert.ok(stream.array[i + 1] < 4.1)
  }
})

test('the simple mesh is exactly the common part of the detailed mesh at every sign and slot', () => {
  const city = district(), bay = new Frontages(city).get(city.buildings[0])[0]
  const writer = new Writer(new Float32Array(detailQuads * 4 * stride))
  for (let sign = 0; sign < 48; ++sign) {
    const model = {...bay, sign, seed: 17760 * sign, width: 15.89, depth: 1.62 }
    const common = (near: boolean) => {
      const slot = near ? 15 : 67
      const count = writer.write(model, near, 0, near ? detailQuads : simpleQuads, slot)
      const out: number[] = []
      let extra = 0
      for (let i = 0; i < count * stride * 4; i += stride) {
        const code = writer.array[i+11]
        assert.equal(code >> 6,slot)
        if (code & 32) {
          ++extra
          continue
        }
        for (let j = 0; j < stride; ++j) out.push(j === 11 ? code & 31 : writer.array[i+j])
      }
      assert.equal(extra > 0,near)
      return out
    }
    assert.deepEqual(common(true),common(false))
  }
})

test('Evanston 167 to 168 loads the bay with sub-percent coverage, then resolves smoothly', () => {
  const city = district(), sample = new Frontages(city).get(city.buildings[0])[0]
  const bay = {...sample, x:-676.75, z:474, nx:0, nz:1, width:13.825}
  const reveal = (x:number,y:number,z:number) => {
    bay.distance = distance(bay,x,z,(y-4.08)**2,highRange.far)
    const list = bay.distance < highRange.far ? [bay] : []
    select(list,1,16,68,highRange)
    return list[0]?.coverage ?? 0
  }
  const before = reveal(-775.924199,34.835523,513.611247)
  assert.ok(bay.distance>105)
  const after = reveal(-775.017413,34.629337,513.363167)
  assert.ok(bay.distance<105)
  assert.equal(before,0)
  assert.ok(after>0 && after<.01)
  assert.ok(reveal(-764.133243,32.196972,510.333859)>.5)
  assert.equal(reveal(-752.338372,29.649449,506.942962),1)
})

test('pool pressure fades both sets of faces before reusing a slot on either tier', () => {
  const city = district(), sample = new Frontages(city).get(city.buildings[0])[0]
  for (const low of [true,false]) {
    const pool = new Pool(low), range = low ? lowRange : highRange
    const bays = Array.from({length:pool.capacity+10},(_,i) =>
      ({...sample, seed:i, distance:10+i*.76}))
    // Two crossing rows force both detail and base slot changes while the
    // entire street stays inside the usual far radius.
    let previous: number[] | undefined
    for (let frame = 1; frame <= 180; ++frame) {
      for (const b of bays) b.distance = 10+b.seed*.76 + (b.seed%2 ? 1 : -1)*frame*.045
      const list = bays.slice()
      select(list,frame,pool.near,pool.capacity,range)
      assert.ok(list.length<=pool.capacity)
      assert.ok(list.filter(b=>b.close).length<=pool.near)
      assert.ok(list.filter(b=>!b.close).length<=pool.capacity-pool.near)
      const weights = bays.flatMap(b => b.selected===frame
        ? [b.coverage, b.close ? b.coverage*b.trim : 0] : [0,0])
      assert.ok(weights.every(v=>v>=0&&v<=1))
      if (previous) {
        for (let i=0;i<weights.length;i++) assert.ok(Math.abs(weights[i]-previous[i])<.04)
      }
      previous = weights
    }
    pool.geometry.dispose()
  }
})

test('apartment vestibules follow the wall grid and keep the flanking windows clear', () => {
  // The L-shaped block on the canopy route, translated to the origin.
  const outline: XZ[] = [[-7.15,0],[-7.05,-22.9],[.25,-22.9],[.35,-32.4],[7.35,-32.3],[7.15,0]]
  const city = district({buildings:[{outline,height:10.5,kind:'apartments',storeys:3}],
    roads:[street(),{...street(),path:[[-70,-30],[-3.4,-30]]}]})
  const b = city.buildings[0]
  b.style = 5
  b.seed = 4198353688
  const bay = new Frontages(city).get(b).find(p=>p.nz===1)!
  assert.ok(bay.portal && Math.abs(bay.portal-14.3/3)<1e-5)
  assert.equal(Math.floor(bay.sign/6),5)
  const writer = new Writer(new Float32Array(detailQuads * stride * 4))
  for (const near of [true,false]) {
    const count = writer.write(bay,near,0,near?detailQuads:simpleQuads)
    const tags = new Set<number>()
    for (let i=0; i<count*stride*4; i+=stride) {
      const v = writer.array
      assert.ok(Math.abs(v[i]-bay.x) <= bay.portal*.5+.001 && v[i+1] < 3.57)
      assert.ok(v[i+2] > 0 && v[i+2] < bay.depth)
      tags.add(v[i+11])
    }
    for (const tag of [Surface.Display,Surface.Door,Surface.Sign,Surface.Flute,Surface.Bulb]) {
      assert.ok(tags.has(tag))
    }
    assert.ok(!tags.has(Surface.Upstairs))
  }
})

test('shipped WebP sheets fit the room and material samplers', async () => {
  let bytes = 0
  for (const [file,width,height,channels] of [['rooms',2496,1248,3],['finish',2048,1024,3],['goods',2048,512,4]] as const) {
    const packed = readFileSync(new URL('../../public/shops/' + file + '.webp', import.meta.url))
    const meta = await sharp(packed).metadata()
    assert.deepEqual([meta.format,meta.width,meta.height,meta.channels], ['webp',width,height,channels])
    bytes += packed.length
  }
  assert.ok(bytes < 2 * 1024 * 1024)
})

test('fixed storage reuses unchanged slices, drops released indices, and bounds pending uploads', () => {
  const city = district()
  const bay = new Frontages(city).get(city.buildings[0])[0]
  for (const low of [false,true]) {
    const pool = new Pool(low)
    assert.equal(pool.capacity, low ? 32 : 68)
    const all = Array.from({length:pool.capacity}, (_,i)=>({...bay,seed:173*i,sign:i%48,close:i<pool.near,selected:1}))
    pool.update(all,1)
    const g = pool.geometry
    const data = g.attributes.position
    const index = g.getIndex()!
    const count = g.drawRange.count
    const v = index.version
    assert.ok(count > 0 && data.count < 65535)
    assert.ok(index.array.subarray(0,count).every(i=>i<data.count))
    pool.update(all,1)
    assert.equal(index.version,v)
    for (let e = 2; e < 12; ++e) {
      pool.update(all.map(b=>({...b,selected:e})),e)
      assert.equal(g.attributes.position,data)
      assert.equal(g.drawRange.count,count)
      assert.ok('data' in data && data.data.updateRanges.length <= pool.capacity)
    }
    pool.update([],12)
    assert.equal(g.drawRange.count,0)
    g.dispose()
  }
})

function mockCanvas() {
  const labels = new Set<string>()
  let clips = 0
  const grad = {addColorStop(){}}
  const g = new Proxy({
    fillText(t: string) { labels.add(t) }, clip() { ++clips },
    createLinearGradient() { return grad }, createRadialGradient() { return grad },
  }, { get: (obj, key) => Reflect.get(obj,key) ?? (()=>{}) })
  return { g: g as unknown as CanvasRenderingContext2D, labels, clips: () => clips }
}

test('sub-metre camera moves change only coverage, with no movement on pause or reversal', t => {
  const prior = Object.getOwnPropertyDescriptor(globalThis,'document')
  const {g} = mockCanvas()
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>g})}})
  t.after(()=>{
    if (prior) Object.defineProperty(globalThis,'document',prior)
    else Reflect.deleteProperty(globalThis,'document')
  })
  for (const low of [false,true]) {
    const root = new Group(), camera = new PerspectiveCamera()
    const frame = {mode:'street',daylight:1,time:0} as Frame
    const system = create({root,camera,city:district(),frame,mobile:low,tier:low?'low':'high'} as Context)
    const mesh = root.children[0] as Mesh
    const geo = mesh.geometry
    const shader = {...ShaderLib.standard,uniforms:{}}
    ;(mesh.material as MeshStandardMaterial).onBeforeCompile(shader as never,undefined as never)
    const weights = Reflect.get(shader.uniforms,'shopVisibility').value as Float32Array
    assert.equal(weights.length,low?64:136)
    system.resize!(960,540,2)
    assert.equal(Reflect.get(shader.uniforms,'shopPixels').value,1920)
    const range = low ? lowRange : highRange
    for (const trim of [false,true]) {
      const z = trim ? range.near - range.trim/2 : range.far - range.fade/2
      const at = (distance:number) => {
        camera.position.set(0,1.7,distance)
        system.update!(frame)
        const vertex = geo.index!.getX(0)
        const slot = geo.attributes.shopFace.getX(vertex) >> 6
        return weights[2*slot+Number(trim)]
      }
      const start = at(z)
      assert.ok(start>.49 && start<.51)
      const version = geo.index!.version, data = geo.attributes.position
      assert.ok('data' in data)
      const vertices = data.data.version
      const next = at(z-.2)
      assert.ok(next>start && next-start < .05)
      frame.paused = true
      frame.realTime = 32
      assert.equal(at(z-.2),next)
      assert.equal(at(z),start)
      assert.equal(geo.index!.version,version)
      assert.equal(data.data.version,vertices)
      frame.paused = false
    }
    system.dispose()
  }
})

test('photo loading reduces low-tier textures, cleans up errors and ignores late decodes', t => {
  const prior = ['document','Image'].map(k => [k,Object.getOwnPropertyDescriptor(globalThis,k)] as const)
  const {g} = mockCanvas()
  const pending: Photo[] = []
  class Photo {
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    width = 2496
    height = 1248
    src = ''
    constructor() { pending.push(this) }
  }
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>g})}})
  Object.defineProperty(globalThis,'Image',{configurable:true,value:Photo})
  t.after(()=>{
    for (const [key,d] of prior) {
      if (d) Object.defineProperty(globalThis,key,d)
      else Reflect.deleteProperty(globalThis,key)
    }
  })
  const canvas = makeAtlas(true)
  const photos = loadPhotos(true,canvas)
  assert.equal(pending.length,3)
  assert.ok(pending.every(image=>image.src.startsWith('/shops/')))
  assert.deepEqual(photos.ready.toArray(),[0,0])
  pending[0].onload!()
  const scaled = photos.rooms.image as HTMLCanvasElement
  assert.deepEqual([scaled.width,scaled.height],[1248,624])
  pending[1].onerror!()
  assert.deepEqual(photos.ready.toArray(),[1,0])
  const version = canvas.version
  const late = pending[2].onload!
  photos.dispose()
  late()
  assert.equal(canvas.version,version)
  assert.ok(pending.every(p=>!p.onload && !p.onerror))
  canvas.dispose()
})

test('shopfront bitmaps flip at decode, survive graphics loss and close on district exit',async t=>{
  const prior=['Image','createImageBitmap'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const)
  const pending:Photo[]=[],decodes:((bitmap:ImageBitmap)=>void)[]=[]
  let closed=0
  class Photo {
    width=2496
    height=1248
    onload:(()=>Promise<void>)|null=null
    constructor(){pending.push(this)}
  }
  const bitmap=()=>({close:()=>{closed++}} as ImageBitmap)
  Object.defineProperty(globalThis,'Image',{configurable:true,value:Photo})
  Object.defineProperty(globalThis,'createImageBitmap',{configurable:true,value:(_img:Photo,o:ImageBitmapOptions)=>{
    assert.deepEqual([o.imageOrientation,o.resizeWidth,o.resizeHeight],['flipY',1248,624])
    return new Promise<ImageBitmap>(resolve=>decodes.push(resolve))
  }})
  t.after(()=>{
    for(const [k,d] of prior){
      if(d)Object.defineProperty(globalThis,k,d)
      else Reflect.deleteProperty(globalThis,k)
    }
  })
  const atlas=new Texture() as any
  const photos=loadPhotos(true,atlas)
  const first=pending[0].onload!(),late=pending[1].onload!()
  const resident=bitmap()
  decodes[0](resident)
  await first
  assert.equal(photos.rooms.flipY,false)
  assert.equal(photos.rooms.image,resident)
  assert.deepEqual(photos.ready.toArray(),[1,0])
  assert.equal(closed,0)
  photos.dispose()
  assert.equal(closed,1)
  decodes[1](bitmap())
  await late
  assert.equal(closed,2)
  assert.deepEqual(photos.ready.toArray(),[1,0])
  atlas.dispose()
})

test('an overhead sign does not trigger interior downloads before the first playable frame',async t=>{
  const prior=['document','Image'].map(k=>[k,Object.getOwnPropertyDescriptor(globalThis,k)] as const)
  const {g}=mockCanvas()
  let requests=0
  class Photo {set src(url:string){assert.ok(url.startsWith('/shops/'));requests++}}
  Object.defineProperty(globalThis,'Image',{configurable:true,value:Photo})
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>g})}})
  t.after(()=>{
    for(const [k,d] of prior)if(d)Object.defineProperty(globalThis,k,d)
    else Reflect.deleteProperty(globalThis,k)
  })
  for(const low of [false,true]){
    const root=new Group(),camera=new PerspectiveCamera()
    const frame={mode:'orbit',daylight:1,time:0} as Frame
    let release!:()=>void
    const ready=new Promise<void>(resolve=>release=resolve)
    const shops=create({root,camera,frame,city:district(),mobile:low,tier:low?'low':'high',detail:{ready}} as Context)
    requests=0
    camera.position.set(0,59,9)
    shops.update!(frame)
    assert.ok(root.children[0].visible,'a sign is already in range')
    assert.equal(requests,0)
    camera.position.set(0,5,9)
    shops.update!(frame)
    assert.equal(requests,3)
    release()
    await ready
    assert.equal(requests,3)
    shops.dispose()
  }
})

test('street details start only once and unloading before the queue opens skips all photos',async t=>{
  const previous=Object.getOwnPropertyDescriptor(globalThis,'Image')
  let requests=0,release!:()=>void
  const detail=new Promise<void>(resolve=>release=resolve)
  class Photo {set src(url:string){assert.ok(url.startsWith('/shops/'));requests++}}
  Object.defineProperty(globalThis,'Image',{configurable:true,value:Photo})
  t.after(()=>{if(previous)Object.defineProperty(globalThis,'Image',previous);else Reflect.deleteProperty(globalThis,'Image')})
  const atlas=new Texture() as any
  const aborted=loadPhotos(false,atlas,detail)
  const visible=loadPhotos(false,atlas,detail)
  const deferred=loadPhotos(false,atlas,detail)
  assert.equal(requests,0)
  aborted.dispose()
  visible.open();visible.open()
  assert.equal(requests,3)
  release()
  await detail
  assert.equal(requests,6)
  visible.open();deferred.open()
  assert.equal(requests,6)
  deferred.dispose();visible.dispose();atlas.dispose()
})

test('canvas atlas paints each identity once and material keeps physical lighting and fog', () => {
  const canvas = mockCanvas()
  paintAtlas(canvas.g)
  const titles = new Set(trades.flat())
  assert.equal(titles.size,48)
  assert.equal(canvas.clips(),72)
  for (const title of titles) assert.ok(canvas.labels.has(title))
  const atlas = new Texture(), day = {value:.7}
  const material = shopMaterial(atlas,day)
  const shader = {...ShaderLib.standard, uniforms:{}}
  material.onBeforeCompile(shader as never,undefined as never)
  assert.match(shader.vertexShader,/attribute vec4 shopFace;/)
  assert.match(shader.vertexShader,/attribute vec4 shopLot;/)
  assert.match(shader.fragmentShader,/vec3 shopRoom/)
  assert.match(shader.fragmentShader,/vec3 shopGoods/)
  assert.match(shader.fragmentShader,/vec3 shopReflection/)
  assert.match(shader.fragmentShader,/vShopMask\.x\) discard;/)
  assert.match(shader.vertexShader,/projectionMatrix\[2\]\.x/)
  assert.ok(!material.transparent && material.depthWrite && material.depthTest)
  assert.match(shader.fragmentShader,/#include <lights_physical_fragment>/)
  assert.match(shader.fragmentShader,/#include <fog_fragment>/)
  assert.equal(Reflect.get(shader.uniforms,'shopDay'),day)
  assert.equal(Reflect.get(shader.uniforms,'shopAtlas').value,atlas)
  material.dispose()
  atlas.dispose()
})

test('system tracks daylight, camera LOD, ground hits and silent fractures, resets, and releases resources', t => {
  const prior = Object.getOwnPropertyDescriptor(globalThis,'document')
  const {g} = mockCanvas()
  Object.defineProperty(globalThis,'document',{configurable:true,value:{createElement:()=>({getContext:()=>g})}})
  t.after(()=>{
    if (prior) Object.defineProperty(globalThis,'document',prior)
    else Reflect.deleteProperty(globalThis,'document')
  })
  const city = district()
  const b = city.buildings[0]
  const root = new Group(), camera = new PerspectiveCamera()
  const frame = {mode:'street',daylight:1,time:0,storm:0} as Frame
  const system = create({root,camera,city,frame,mobile:false,tier:'high'} as Context)
  assert.equal(root.children.length,1)
  const mesh = root.children[0] as Mesh
  const material = mesh.material as MeshStandardMaterial
  const shader = {...ShaderLib.standard,uniforms:{}}
  material.onBeforeCompile(shader as never,undefined as never)
  const tick = () => system.update!(frame)
  const reset = () => {system.onEvent!({kind:'ui',action:'reset'});tick()}
  camera.position.set(0,1.7,8)
  tick()
  assert.ok(mesh.visible && !mesh.castShadow && mesh.receiveShadow)
  const detail = mesh.geometry.drawRange.count
  const version = mesh.geometry.index!.version
  frame.daylight = 0
  frame.time = 8.5
  frame.storm = .8
  tick()
  assert.equal(Reflect.get(shader.uniforms,'shopDay').value,0)
  const weather = Reflect.get(shader.uniforms,'shopWeather').value
  assert.deepEqual(weather.toArray(), [.8,8.5])
  frame.paused = true
  frame.realTime = 16
  tick()
  assert.deepEqual(weather.toArray(), [.8,8.5])
  frame.paused = false
  frame.reducedMotion = true
  tick()
  assert.deepEqual(weather.toArray(), [.8,0])
  assert.equal(mesh.geometry.index!.version,version)
  camera.position.z = 62
  tick()
  assert.ok(mesh.visible && mesh.geometry.drawRange.count < detail)
  camera.position.y = 150
  tick()
  assert.equal(mesh.visible,false)
  camera.position.set(0,1.7,8)
  tick()
  assert.ok(mesh.visible)
  const hit = {type:'meteor' as const,x:2,z:1,y:45,energy:1.2,radius:3,seed:9}
  system.onEvent!({kind:'hit',hit})
  tick()
  assert.ok(mesh.visible)
  system.onEvent!({kind:'hit',hit:{...hit,y:1.7}})
  tick()
  assert.equal(mesh.visible,false)
  assert.equal(b.integrity,1)
  reset()
  assert.ok(mesh.visible)
  const glass = {kind:'glass' as const,b,s:b.sections[1],x:0,y:18,z:0,force:.4,seed:87}
  system.onEvent!(glass)
  tick()
  assert.ok(mesh.visible)
  system.onEvent!({...glass,s:b.sections[0],y:1})
  tick()
  assert.equal(mesh.visible,false)
  reset()
  b.sections[0].phase='falling'
  tick()
  assert.equal(standing(b),false)
  assert.equal(mesh.visible,false)
  b.sections[0].phase='intact'
  reset()
  assert.ok(mesh.visible)
  frame.mode='globe'
  tick()
  assert.equal(mesh.visible,false)
  const atlas = Reflect.get(shader.uniforms,'shopAtlas').value as Texture
  const rooms = Reflect.get(shader.uniforms,'shopRooms').value as Texture
  const finish = Reflect.get(shader.uniforms,'shopFinish').value as Texture
  assert.notEqual(rooms.colorSpace, finish.colorSpace)
  let disposed = 0
  for (const resource of [mesh.geometry, material, atlas, rooms, finish]) resource.addEventListener('dispose',()=>{ ++disposed })
  system.dispose()
  assert.equal(root.children.length,0)
  assert.equal(disposed,5)
})
