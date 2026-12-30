import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DataTexture, DataUtils, MeshDepthMaterial, MeshStandardMaterial, ShaderLib } from 'three'
import { actorPath, type ActorPart } from '../../src/systems/crowds/parts'
import { action, cast, skinMaterial, unpack } from '../../src/systems/crowds/actors'

for (const name of cast) test(name + ' has two complete skins, closed gait cycles and grounded soles', () => {
  const read = (part: ActorPart) => Uint8Array.from(readFileSync('public/' + actorPath(name,part)))
  const parts = {mid:read('mid'), near:read('near'), color:read('color'), normal:read('normal'),
    poses:read('poses'), soles:read('soles')}
  assert.ok(parts.color.length + parts.poses.length + parts.soles.length + parts.mid.length < 485000)
  assert.ok(Object.values(parts).reduce((n,bytes)=>n+bytes.length,0) < 950000)
  for (const image of [parts.color, parts.normal]) {
    assert.equal(Buffer.from(image.subarray(8, 12)).toString(), 'WEBP')
  }
  assert.equal(parts.poses.byteLength, 69 * 288 * 2)
  const half = new Uint16Array(parts.poses.buffer, parts.poses.byteOffset, 69 * 288)
  const pose = Float32Array.from(half, DataUtils.fromHalfFloat)
  assert.ok(pose.every(Number.isFinite))
  const contacts = new Float32Array(parts.soles.buffer, parts.soles.byteOffset, 69 * 6)
  assert.ok(contacts.every(Number.isFinite))
  for (const start of [3, 36]) {
    const row = (i: number) => pose.subarray(i * 288, (i + 1) * 288)
    assert.deepEqual(row(start), row(start + 32))
    assert.notDeepEqual(row(start), row(start + 16))
  }
  for (const tier of ['near', 'mid'] as const) {
    const mesh = unpack(parts[tier])
    const { position: p, jointWeight: w, jointId: j, uv, normal } = mesh.attributes
    mesh.computeBoundingBox()
    assert.ok(mesh.boundingBox!.max.y > 1.56 && mesh.boundingBox!.max.y < 1.9)
    assert.equal(p.count, uv.count)
    assert.equal(p.count, normal.count)
    assert.ok(mesh.index!.array.every(i => i < p.count))
    assert.ok(mesh.index!.count / 3 <= (tier === 'near' ? 14800 : 6000))
    assert.ok(j.array.every(i => i < 24))
    const sole = new Float32Array(69).fill(Infinity)
    for (let v = 0; v < p.count; v++) {
      assert.ok(Math.abs(w.getX(v) + w.getY(v) + w.getZ(v) + w.getW(v) - 1) < 1e-6)
      const x = p.getX(v), y = p.getY(v), z = p.getZ(v)
      if (y > .28) continue
      for (let row = 0; row < 69; row++) {
        let height = 0
        for (let k = 0; k < 4; k++) {
          const weight = w.getComponent(v, k)
          if (!weight) break
          // Match the shader's weighted affine transform in RGBA16F.
          const i = row * 288 + j.getComponent(v, k) * 12 + 4
          height += weight * (x * pose[i] + y * pose[i + 1] + z * pose[i + 2] + pose[i + 3])
        }
        sole[row] = Math.min(sole[row], height)
      }
    }
    for (const [row, y] of sole.entries()) {
      assert.ok(y > -.004 && y < (row < 36 ? .018 : .085), tier + ' pose ' + row + ' floor ' + y)
      const contact = Math.min(contacts[6 * row + 1], contacts[6 * row + 4])
      assert.ok(Math.abs(y - contact) < .018)
    }
    mesh.dispose()
  }
})

test('motion stays within the intended clip and depth receives the same deformation', () => {
  const a = new Float32Array(4)
  for (let phase = -.44; phase <= 1; phase += .012) {
    action(a, 0, phase, 1.4, 0, 25)
    assert.ok(a[0] >= 3 && a[0] <= 35 && a[2] === 0)
    action(a, 0, phase, 4.2, 0, 25)
    assert.ok(a[0] >= 36 && a[0] <= 68 && a[2] === 0)
    action(a, 0, phase, 0, 1, 25)
    assert.ok(a[0] >= 0 && a[0] <= 1)
    assert.deepEqual(Array.from(a.slice(1, 3)), [2, 1])
  }
  const texture = new DataTexture()
  for (const material of [new MeshDepthMaterial(), new MeshStandardMaterial()]) {
    skinMaterial(material, texture, 2)
    const source = material instanceof MeshDepthMaterial ? ShaderLib.depth : ShaderLib.standard
    const shader = { ...source, uniforms: {} }
    material.onBeforeCompile(shader as never, null as never)
    assert.ok('cycleMap' in shader.uniforms)
    assert.match(shader.vertexShader, /transformed = vec4\(transformed,1\.\) \* human/)
    assert.match(shader.vertexShader, /transformJoint\(jointId.w\) \* jointWeight.w/)
    assert.equal(shader.fragmentShader.includes('vTailor'), material instanceof MeshStandardMaterial)
    material.dispose()
  }
  texture.dispose()
})
