/** Exercise the near-camera fitting pass alone over all three raw city maps.
 * Run with node --import tsx tools/facades/fit.ts. No browser or GPU required. */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DataTexture, Group, PerspectiveCamera, type InstancedBufferGeometry, type Mesh } from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, MapData } from '../../src/core/types'
import { facadeMaterials } from '../../src/systems/facades/material'
import { relief } from '../../src/systems/facades/relief'

for(const id of ['nyc','chicago','sf']){
  const map:MapData=JSON.parse(readFileSync('public/geo/'+id+'.json','utf8'))
  const city=prepareCity(map)
  for(const tier of ['high','low'] as const) {
    const root=new Group(), camera=new PerspectiveCamera(55,1.77,.15,3000)
    const ctx={camera,city,root,tier,mobile:tier==='low'} as Context
    const table=new DataTexture()
    const materials=facadeMaterials(table,tier,city)
    const pass=relief(ctx,materials.uniforms)
    const meshes=root.children as Mesh<InstancedBufferGeometry>[]
    let peakDraws=0,peakTriangles=0,peakInstances=0,bytes=0
    const timings:number[]=[]
    for(const m of meshes){
      bytes+=m.geometry.index!.array.byteLength
      for(const a of Object.values(m.geometry.attributes))bytes+=a.array.byteLength
    }
    for(let j=0;j<160;j++){
      const a=j*.087
      camera.position.set(Math.cos(a)*117,3+(j%31)*2.1,Math.sin(a)*156)
      camera.lookAt(20*Math.sin(a),18+19*Math.sin(1.63*a),16*Math.cos(2*a))
      const start=performance.now()
      pass.update(true)
      timings.push(performance.now()-start)
      let draws=0,triangles=0,instances=0
      for(const mesh of meshes){
        const g=mesh.geometry
        assert.equal(mesh.visible,g.instanceCount>0)
        if(!mesh.visible)continue
        draws++
        triangles+=g.index!.count*g.instanceCount/3
        instances+=g.instanceCount
        const {iOrigin,iAxis,iJoint}=g.attributes
        assert.ok(g.instanceCount<=iOrigin.count)
        for(let k=0;k<g.instanceCount;k++) {
          const s=city.sections[iOrigin.getW(k)]
          assert.ok(s && !city.buildings[s.buildingId].landmark)
          assert.ok(Math.abs(iAxis.getX(k)**2+iAxis.getY(k)**2-1)<.0001)
          assert.ok(iAxis.getZ(k)>0&&iAxis.getW(k)>0)
          assert.ok(Number.isFinite(iJoint.getX(k)+iJoint.getY(k)))
        }
      }
      peakDraws=Math.max(peakDraws,draws)
      peakInstances=Math.max(peakInstances,instances)
      peakTriangles=Math.max(peakTriangles,triangles)
    }
    assert.ok(peakTriangles>0&&peakTriangles<(tier==='high'?185000:52000))
    assert.ok(peakDraws<=18)
    timings.sort((a,b)=>a-b)
    console.log({id,tier,bytes,peakDraws,peakInstances,peakTriangles,
      medianMs:+timings[80].toFixed(3),p95Ms:+timings[152].toFixed(3)})
    pass.dispose()
    materials.dispose()
    table.dispose()
    assert.equal(root.children.length,0)
  }
}
