import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import * as THREE from 'three'
import { createBatches } from '../../src/systems/fire/render'
import { createThermalVolume } from '../../src/systems/fire/thermalVolume'

function batches(low: boolean) {
  const root = new THREE.Group()
  const batch = createBatches(root,low,32,3)
  const mesh = root.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>
  return { root, batch, mesh }
}

test('smoke attenuates the background and its post mask in one sorted batch', () => {
  for (const low of [true,false]) {
    const { root, batch, mesh } = batches(low)
    const { geometry, material } = mesh
    assert.equal(root.children.length,2)
    assert.equal(material.blending, THREE.CustomBlending)
    assert.equal(material.blendSrc, THREE.SrcAlphaFactor)
    assert.equal(material.blendDst, THREE.OneMinusSrcAlphaFactor)
    assert.equal(material.blendSrcAlpha, THREE.ZeroFactor)
    assert.equal(material.blendDstAlpha, THREE.OneMinusSrcAlphaFactor)
    assert.equal(material.depthWrite,false)
    assert.equal(material.premultipliedAlpha,false)
    for (const [i,key] of ['centerRadius','appearance','evolution','medium'].entries()) {
      const field = geometry.getAttribute(key) as THREE.InterleavedBufferAttribute
      assert.equal(field.data.array,batch.puffs.array)
      assert.deepEqual([field.itemSize,field.offset,field.data.stride],[4,i*4,16])
    }
    batch.puffs.upload(7)
    assert.equal(geometry.instanceCount,7)
    batch.dispose()
    assert.equal(root.children.length,0)
  }
})

test('caps face the lens, with a single fan and no 3D texture on low tier', () => {
  for (const low of [true,false]) {
    const {batch,mesh} = batches(low)
    const {index,attributes} = mesh.geometry
    assert.ok(index)
    if (low) assert.equal(index.count,8*3)
    const point = (j: number) => new THREE.Vector3().fromBufferAttribute(attributes.position,index.getX(j))
    for (let i = 0; i < index.count; i += 3) {
      const a = point(i), b = point(i+1), c = point(i+2)
      assert.ok(b.sub(a).cross(c.sub(a)).z > 0)
    }
    const volume = mesh.material.uniforms.eddies?.value as THREE.Data3DTexture | undefined
    assert.equal(!!volume,!low)
    assert.equal(!!mesh.material.defines.FIRE_VOLUME,!low)
    let releases = 0
    volume?.addEventListener('dispose', () => releases++)
    batch.dispose()
    assert.equal(releases,low ? 0 : 1)
  }
})

test('the periodic volume shares CPU data and filters across every axis and mip', () => {
  const a = createThermalVolume(), b = createThermalVolume()
  assert.notEqual(a,b)
  assert.equal(a.image.data,b.image.data)
  const {width:n,data} = a.image
  assert.ok(data instanceof Uint8Array)
  assert.equal(data.byteLength,128*1024)
  assert.equal(a.generateMipmaps,true)
  assert.equal(a.minFilter,THREE.LinearMipmapLinearFilter)
  for (const wrap of [a.wrapS,a.wrapT,a.wrapR]) assert.equal(wrap,THREE.RepeatWrapping)
  // A seam should have similar variation to an ordinary interior slice.
  for (const stride of [1,n,n*n]) {
    let seam = 0, middle = 0
    for (let i = 0; i < n*n*n; i++) {
      if (Math.floor(i/stride)%n !== 0) continue
      for (let c = 0; c < 4; c++) {
        const at = (k: number) => data[4*(i+k*stride)+c]
        seam += Math.abs(at(0)-at(n-1))
        middle += Math.abs(at(n/2)-at(n/2-1))
      }
    }
    assert.ok(middle > 0 && seam/middle > .7 && seam/middle < 1.3)
  }
  a.dispose()
  b.dispose()
})
