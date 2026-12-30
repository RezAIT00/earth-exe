import {Group,Mesh} from 'three'
import type {Context,System} from '../../core/types'
import {homeSites} from '../homes/layout'
import {parcels} from './parcels'
import {Edges} from './field'
import {Finish} from './finish'
import {Blades} from './blades'
import {surfaceCulling} from '../../core/surfaceCulling'

export default function create(ctx:Context):System {
  if(ctx.city.map.id!=='evanston')return {dispose(){}}
  const lite=ctx.mobile||ctx.tier==='low'
  const group=new Group()
  group.name='Lawns'
  const {grass,paving}=parcels(ctx.city.map,homeSites(ctx.city),ctx.props)
  const edges=new Edges(grass)
  const cull=surfaceCulling(ctx.camera,[grass,paving])
  const materials=new Finish(ctx.city,edges,lite,ctx.landforms)
  const grassMesh=new Mesh(grass,materials.lawn)
  const pavingMesh=new Mesh(paving,materials.paving)
  for(const mesh of [grassMesh,pavingMesh]){
    mesh.name=mesh.material.name
    mesh.receiveShadow=true
    group.add(mesh)
  }
  const blades=[new Blades(edges,materials,lite,true)]
  if(!lite)blades.push(new Blades(edges,materials,false,false))
  for(const batch of blades)group.add(batch.mesh)
  ctx.root.add(group)
  let disposed=false
  return {
    update(frame){
      cull()
      materials.update(frame)
      const {x,y,z}=ctx.camera.position
      if(y<14)edges.update(x,z)
      for(const batch of blades)batch.update(ctx.camera)
    },
    onEvent(e){materials.event(e)},
    dispose(){
      if(disposed)return
      disposed=true
      group.removeFromParent()
      group.clear()
      grass.dispose()
      paving.dispose()
      edges.dispose()
      materials.dispose()
      for(const batch of blades)batch.dispose()
    },
  }
}
