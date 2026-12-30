import { Mesh,MeshDepthMaterial } from 'three'
import type { Context, System } from '../../core/types'
import { buildBatches } from './geometry'
import { facadeMaterials } from './material'
import { sectionTable } from './sections'
import { relief } from './relief'
import { wreckage } from './wreck'

export default function create(ctx: Context): System {
  const { city, root, tier } = ctx
  const batches = buildBatches(city.buildings, city.map.radius, tier,!!ctx.renderer)
  const table = sectionTable(batches, city.sections.length)
  const materials = facadeMaterials(table.texture, tier,city,ctx.windowLight)
  const fittings = ctx.renderer && ctx.camera ? relief(ctx,materials.uniforms) : undefined
  const wreck = ctx.renderer && ctx.camera ? wreckage(ctx,materials.uniforms) : undefined
  materials.update(ctx.frame)
  // Pre-fill opaque depth in the colour camera. It rejects the multiple
  // overdrawn layers of glass, roads, crowds and rooftops behind each block.
  const staticZ=new MeshDepthMaterial({colorWrite:false})
  const opaque=materials.depth.clone()
  opaque.onBeforeCompile=materials.depth.onBeforeCompile
  opaque.customProgramCacheKey=()=>'solid facades'
  opaque.colorWrite=false
  const occluders=ctx.renderer?batches.map(({geometry},i)=>{
    const z=new Mesh(geometry,opaque)
    z.name='Z only '+i
    z.visible=ctx.frame.mode!=='globe'
    z.renderOrder=-500
    z.matrixAutoUpdate=false
    root.add(z)
    return z
  }):[]
  let visible = ctx.frame.mode !== 'globe'
  const meshes = batches.map(({ geometry }, index) => {
    const mesh = new Mesh(geometry, materials.standard)
    mesh.name = 'Facades ' + index
    mesh.customDepthMaterial = materials.depth
    mesh.customDistanceMaterial = materials.distance
    mesh.castShadow = mesh.receiveShadow = true
    mesh.visible = visible
    mesh.matrixAutoUpdate = false
    root.add(mesh)
    return mesh
  })
  return {
    update(frame) {
      if (visible !== (frame.mode !== 'globe')) {
        visible = frame.mode !== 'globe'
        for (const z of occluders)z.visible=visible
        for (let i = 0; i < meshes.length; i++) meshes[i].visible = visible
      }
      fittings?.update(visible)
      wreck?.update(visible)
      if (!visible) return
      table.update(wreck?.active)
      for(let i=0;i<occluders.length;i++){
        const b=batches[i],z=occluders[i],mesh=meshes[i]
        const binary=b.detailed||!b.shell
        if(!binary){
          const hull=b.shell!,radius=hull.boundingSphere!
          const far=radius.distanceToPoint(ctx.camera.position)>(tier==='high'?640:378)
          hull.setDrawRange(0,far?b.coarseCount!:hull.index!.count)
        }
        z.geometry=mesh.geometry=binary?b.geometry:b.shell!
        z.material=binary?opaque:staticZ
        mesh.customDepthMaterial=binary?materials.depth:undefined
      }
      materials.update(frame)
    },
    onEvent(e) {
      if(e.kind==='break')materials.detail.mark(e.b.id)
      if(e.kind==='ui'&&e.action==='reset'){
        materials.detail.reset()
        wreck?.reset()
      }
    },
    dispose() {
      for (const mesh of meshes) mesh.removeFromParent()
      for(const z of occluders)z.removeFromParent()
      for(const b of batches){b.geometry.dispose();b.shell?.dispose()}
      staticZ.dispose();opaque.dispose()
      fittings?.dispose()
      wreck?.dispose()
      materials.dispose()
      table.texture.dispose()
    },
  }
}
