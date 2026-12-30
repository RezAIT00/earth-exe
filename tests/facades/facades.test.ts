import test from 'node:test'
import assert from 'node:assert/strict'
import {
  Group, Matrix4, Mesh, ShaderLib, Vector3,
  type Material, type WebGLRenderer, type WebGLProgramParametersWithUniforms,
} from 'three'
import { prepareCity, signedArea } from '../../src/core/city'
import type { Context, Footprint, Frame, XZ } from '../../src/core/types'
import create from '../../src/systems/facades/index'
import { buildBatches, Face } from '../../src/systems/facades/geometry'
import { sectionTable, STRIDE, PER_ROW } from '../../src/systems/facades/sections'

function fixture(buildings: Footprint[]) {
  return prepareCity({
    name: 'facade test', id: 'test', lat: 0, lon: 0, country: '', radius: 1900,
    roads: [], areas: [], attribution: '', buildings,
  })
}

function lot(x = 0, z = 0, height = 42): Footprint {
  return { outline: [[x,z],[x + 39,z],[x + 39,z + 27],[x,z + 27]], height }
}

for(const tier of ['high','low'] as const){
  test(tier+' draw list skips buried caps and replacement shells, keeping the original section and trim indices',()=>{
    const city=fixture([lot(18,32,99),lot(94,32,58)])
    const batches=buildBatches(city.buildings,city.map.radius,tier,true)
    assert.equal(batches.length,1)
    const {geometry,shell}=batches[0], g=geometry.index!, original=g.array.slice()
    const panel=geometry.getAttribute('aPanel').array
    const table=sectionTable(batches,city.sections.length)
    const state=table.texture.image.data
    const active=new Uint8Array(city.sections.length)
    const [a,b]=city.buildings
    // Mark all shells. The reduced undamaged wall strip must not apply here.
    for(const s of city.sections)s.integrity=.86
    for(let i=0;i<8;i++){
      const moving=a.sections[2]
      moving.phase=i===4?'gone':i>4?'settled':'falling'
      moving.integrity=[.99,.33,.32,.23,.22,.5,.8,1][i]
      moving.matrix.makeTranslation(i*1.29,12,-3)
      active[b.sections[1].id]=i%2
      table.update(active)
      const expected:number[]=[]
      for(let j=0;j<original.length;j+=3){
        const at=original[j]*4,id=panel[at],kind=panel[at+1]
        const flags=state[id*STRIDE+19],integrity=state[id*STRIDE+12]
        if(flags&20)continue
        if(kind===Face.fractureTop&&!(flags&2))continue
        if(kind===Face.fractureBottom&&!(flags&1))continue
        if(kind>=5&&((flags&8)||((flags&3)&&integrity<=Math.fround(.23))))continue
        if(kind>=7&&integrity<Math.fround(.33))continue
        expected.push(original[j],original[j+1],original[j+2])
      }
      assert.deepEqual(Array.from(g.array.slice(0,geometry.drawRange.count)),expected)
      const v=g.version
      table.update(active)
      assert.equal(g.version,v)
    }
    for(const s of city.sections){s.matrix.identity();s.integrity=1;s.phase='intact'}
    active.fill(0)
    table.update(active)
    assert.equal(batches[0].detailed,false)
    a.sections[0].integrity=.75
    table.update(active)
    assert.ok(batches[0].detailed)
    const subset=g.array.slice(0,geometry.drawRange.count)
    assert.ok(subset.length<original.length)
    let walls=0
    for(let i=0;i<subset.length;i+=3){
      const j=subset[i]*4
      if(panel[j]>=b.sections[0].id&&panel[j+1]===Face.wall)walls++
    }
    let expectedWalls=0
    const compact=shell!.index!.array
    for(let i=0;i<compact.length;i+=3){
      const j=compact[i]*4
      if(panel[j]>=b.sections[0].id&&panel[j+1]===Face.wall)expectedWalls++
    }
    assert.ok(expectedWalls>=8)
    assert.equal(walls,expectedWalls,'keep the intact silhouette, including any setbacks')
    shell!.dispose();geometry.dispose();table.texture.dispose()
  })
}

for (const reverse of [true, false]) {
  test('closed concave tapered lot, duplicate points, winding reversed = ' + reverse, () => {
    const corners: XZ[] = [[0,0],[19,0],[41,0],[41,0],[40,24],[14,24],[14,37],[0,37],[0,0]]
    const outline = corners.map(([x,z]): XZ => [564.5 + .6*x - .8*z, -176 + .8*x + .6*z])
    if (reverse) outline.reverse()
    const snapshot = structuredClone(outline)
    const city = fixture([{ outline, height: 58, minHeight: 6 }])
    city.buildings[0].style = 1
    const [{ geometry: g, exteriorCount }] = buildBatches(city.buildings, city.map.radius, 'high')
    assert.deepEqual(outline, snapshot)
    assert.ok(exteriorCount < g.index!.count)
    const { position, normal, aPanel } = g.attributes
    const index = g.index!.array
    const area = Math.abs(signedArea(outline))
    let perimeter = 0
    for (let i = 1; i < outline.length; i++) {
      perimeter += Math.hypot(outline[i][0] - outline[i-1][0], outline[i][1] - outline[i-1][1])
    }
    const faces = city.sections.map(() => ({ walls: 0, top: 0, bottom: 0 }))
    for (let i = 0; i < index.length; i += 3) {
      const a = index[i], b = index[i+1], c = index[i+2]
      const id = aPanel.getX(a), tag = aPanel.getY(a)
      const section = city.sections[id]
      for (const vertex of [a,b,c]) {
        assert.equal(aPanel.getX(vertex), id)
        assert.equal(aPanel.getY(vertex), tag)
        assert.ok(position.getY(vertex) >= section.y0 && position.getY(vertex) <= section.y1)
      }
      const v = new Vector3().fromBufferAttribute(position,a)
      const ab = new Vector3().fromBufferAttribute(position,b).sub(v)
      const ac = new Vector3().fromBufferAttribute(position,c).sub(v)
      const cross = ab.cross(ac)
      assert.ok(cross.dot(new Vector3().fromBufferAttribute(normal,a)) > .0, 'front-facing nondegenerate triangle')
      if (i >= exteriorCount) assert.ok(tag === Face.fractureTop || tag === Face.fractureBottom)
      const f = faces[id]
      if (tag === Face.wall) f.walls += cross.length()/2
      if (tag === Face.roof || tag === Face.fractureTop) f.top += cross.length()/2
      if (tag === Face.soffit || tag === Face.fractureBottom) f.bottom += cross.length()/2
    }
    for (const s of city.sections) {
      const f = faces[s.id]
      assert.ok(Math.abs(f.top - area) < .01 && Math.abs(f.bottom - area) < .01)
      assert.ok(Math.abs(f.walls - perimeter * (s.y1 - s.y0)) < .02)
    }
    g.dispose()
  })
}

test('world delta, shared hinge, break caps, hidden sections, reset and culling', () => {
  const city = fixture([lot(),lot(120)])
  city.buildings[1].landmark = 'replace-me'
  const batches = buildBatches(city.buildings,city.map.radius,'high')
  assert.equal(batches.length,1)
  assert.deepEqual(batches[0].buildings,[city.buildings[0]])
  const { geometry, exteriorCount } = batches[0]
  const intact = geometry.boundingSphere!.clone()
  const table = sectionTable(batches,city.sections.length)
  const tex = table.texture, data = tex.image.data!
  const [lower, middle, upper] = city.buildings[0].sections
  const flags = () => city.buildings[0].sections.map(s => data[s.id * STRIDE + 19])
  const version = tex.version
  table.update()
  assert.equal(tex.version, version)
  assert.equal(geometry.drawRange.count, exteriorCount)
  const hinge = new Matrix4().makeRotationZ(.4).scale(new Vector3(.92,.7,.94)).setPosition(1200,32,-34)
  middle.phase = upper.phase = 'falling'
  middle.matrix.copy(hinge)
  upper.matrix.copy(hinge)
  middle.integrity = .257
  middle.heat = .86
  table.update()
  assert.deepEqual(flags(), [2,1,0])
  assert.equal(geometry.drawRange.count,geometry.index!.count)
  assert.equal(data[STRIDE + 12],Math.fround(middle.integrity))
  assert.equal(data[STRIDE + 13],Math.fround(middle.heat))
  const rest = new Vector3(39,middle.y1,27)
  const expected = rest.clone().applyMatrix4(hinge)
  const actual = new Vector3()
  for (let j = 0; j < 3; j++) {
    const offset = STRIDE + j * 4
    actual.setComponent(j,rest.x * data[offset] + rest.y * data[offset+1] + rest.z * data[offset+2] + data[offset+3])
  }
  assert.ok(expected.distanceTo(actual) < 1e-4)
  assert.ok(geometry.boundingSphere!.containsPoint(actual))
  const previous = tex.version
  table.update()
  assert.equal(tex.version, previous)
  middle.phase = 'gone'
  upper.phase = 'settled'
  table.update()
  assert.deepEqual(flags(),[2,7,9])
  for (const s of [lower,middle,upper]) {
    s.matrix.identity()
    s.integrity = 1
    s.heat = 0
    s.phase = 'intact'
  }
  table.update()
  assert.deepEqual(flags(),[0,0,0])
  assert.equal(geometry.drawRange.count, exteriorCount)
  assert.ok(geometry.boundingSphere!.equals(intact))
  assert.equal(data[STRIDE + 3],0)
  geometry.dispose()
  tex.dispose()
})

test('12,000 sections stay bounded, lookup crosses texture rows, uploads coalesce', () => {
  const city = fixture(Array.from({ length: 3000 }, (_,i) => lot((i%60-30)*49, (Math.floor(i/60)-25)*38,52)))
  assert.equal(city.sections.length,12000)
  const batches = buildBatches(city.buildings,city.map.radius,'high')
  assert.ok(batches.length <= 12)
  const table = sectionTable(batches,city.sections.length)
  const tex = table.texture, data = tex.image.data!
  assert.ok(tex.image.width <= 2048 && tex.image.height <= 2048)
  tex.onUpdate!(tex)
  const s = city.sections[PER_ROW * 4 + 11]
  s.heat = .32
  table.update()
  assert.equal(data[s.id * STRIDE + 13], Math.fround(s.heat))
  assert.deepEqual(tex.updateRanges,[{ start: 4 * STRIDE * PER_ROW, count: STRIDE * PER_ROW }])
  city.sections.at(-1)!.integrity = .61
  table.update()
  assert.equal(tex.updateRanges.length,0)
  assert.equal(data[(city.sections.length - 1) * STRIDE + 12],Math.fround(.61))
  for (const batch of batches) batch.geometry.dispose()
  tex.dispose()
})

function patch(m: Material, name: 'standard' | 'depth' | 'distance') {
  const shader = { ...ShaderLib[name], uniforms: {} } as WebGLProgramParametersWithUniforms
  m.onBeforeCompile(shader, {} as WebGLRenderer)
  return shader
}

test('standard, depth and point shadow use a single table, globe hides them, disposal cleans up', () => {
  for (const tier of ['low','high'] as const) {
    const root = new Group()
    const frame = { daylight: 1, time: 0, sun: new Vector3(-.56,.52,.65), mode: 'orbit' } as Frame
    const city = fixture([lot()])
    const system = create({root, city, frame, tier} as Context)
    assert.equal(root.children.length,1)
    const mesh = root.children[0] as Mesh
    assert.ok(mesh.castShadow && mesh.receiveShadow)
    const standard = patch(mesh.material as Material,'standard')
    const depth = patch(mesh.customDepthMaterial!, 'depth')
    const point = patch(mesh.customDistanceMaterial!, 'distance')
    for (const shader of [standard,depth,point]) {
      assert.equal(shader.uniforms.fSections.value,standard.uniforms.fSections.value)
      assert.match(shader.vertexShader,/vec3 transformed = fPosition/)
      assert.match(shader.vertexShader,/fHidden/)
    }
    assert.match(standard.vertexShader,/#include <shadowmap_vertex>/)
    assert.match(standard.fragmentShader,/#include <fog_fragment>/)
    assert.match(standard.fragmentShader,/#include <lights_fragment_maps>/)
    assert.equal(standard.fragmentShader.includes('#define FACADE_HIGH'), tier === 'high')
    system.update!({...frame,mode:'globe'})
    assert.equal(mesh.visible,false)
    system.update!({...frame,daylight:.25})
    assert.equal(mesh.visible,true)
    assert.equal(standard.uniforms.fDay.value,.25)
    let disposed = 0
    for (const resource of [mesh.geometry,mesh.material,mesh.customDepthMaterial,mesh.customDistanceMaterial,
      standard.uniforms.fSections.value,standard.uniforms.fWeather.value]) {
      resource.addEventListener('dispose', () => { disposed++ })
    }
    system.dispose()
    assert.equal(disposed,6)
    assert.equal(root.children.length,0)
  }
})
