import {Mesh} from 'three'
import {landmarkDepth} from './pinnae'
import type { Context, System } from '../../core/types'
import { origin, sites } from './sites'
import { Model } from './model'
import { promenade, promenadeLot } from './promenade'
import { createGirderBatch } from './framing'
import {applySkylight,type Skylight} from './skylight'
import { materialKit } from './material'
import { oculus, oneWorld, threeWorld } from './trade-center'
import { wallStreet, woolworth } from './masonry'
import { marina, riverTower, willis } from './chicago'
import { pyramid, salesforce } from './san-francisco'

import { buildTower as buildNyc } from './nyc-models'
import { buildTower as buildChicago } from './chicago-models'
import { buildTower as buildSf } from './sf-models'
import { buildWorldTower } from './world-models'

export { prepareLandmarks } from './sites'

export default function create(ctx:Context,light?:Skylight):System {
  if(!ctx.city.buildings.some(b=>b.landmark&&b.landmark!=='residence'&&b.landmark!=='steeple'))return {dispose(){}}
  const {material,palms,time,day,sun,storm,district,dispose}=materialKit(ctx.city,ctx.tier,ctx.windowLight)
  const towers:ReturnType<Model['build']>[]=[]
  // An intact tower is also a large occluder. Prime the same depth buffer
  // as the rest of the skyline before shading the surrounding glass. As
  // soon as glass breaks, let the cutout shader expose the rooms behind it.
  const zMaterial=landmarkDepth(false,palms),cast=landmarkDepth(true,palms)
  const depth:{mesh:Mesh; intact:()=>boolean}[]=[]
  const framing=createGirderBatch(ctx.root,ctx.tier==='low'||ctx.mobile)
  function install(m:Model,id:string){
    const b=m.b
    const tower=m.build(material)
    tower.mesh.userData.skylightId=id
    tower.mesh.userData.traced=applySkylight(tower.mesh.geometry,id,light)
    tower.mesh.customDepthMaterial=cast
    if(/^(sands-|artscience|bay-|flower-dome|cloud-forest|grove-|belfast|marina-|khalifa|address-downtown|al-bahar|terrace-)/.test(id))tower.mesh.userData.harborReflection=true
    towers.push(tower)
    ctx.root.add(tower.mesh)
    if(ctx.renderer){
      const mesh=new Mesh(tower.mesh.geometry,zMaterial)
      mesh.name='Z only landmark '+b.id
      mesh.matrixAutoUpdate=false
      mesh.renderOrder=-501
      mesh.raycast=()=>{}
      depth.push({mesh,intact:()=>tower.mesh.visible&&!b.collapsed&&b.integrity>.99999})
      ctx.root.add(mesh)
    }
  }
  const mall=ctx.city.map.id==='g292223'&&palms
  for(const b of ctx.city.buildings){
    if(!b.landmark){
      const wing=mall?promenadeLot(b):-1
      if(wing>=0){
        const front=new Model(b,ctx.tier==='high',0,0,0,'promenade')
        promenade(front,wing)
        install(front,'terrace-'+wing)
      }
      continue
    }
    const site=sites.find(s=>s.id===b.landmark)
    if(!site) continue
    const [x,z]=origin(ctx.city.map,site)
    const m=new Model(b,ctx.tier==='high',x,z,site.angle)
    switch(site.id) {
      case 'one-wtc': oneWorld(m); break
      case 'three-wtc': threeWorld(m,site.plan); break
      case 'oculus': oculus(m); break
      case 'wall-40': wallStreet(m); break
      case 'woolworth': woolworth(m); break
      case 'willis': willis(m); break
      case 'river-tower': riverTower(m); break
      case 'marina-east':
      case 'marina-west': marina(m); break
      case 'pyramid': pyramid(m); break
      case 'salesforce': salesforce(m); break
      default:
        if(!buildNyc(m,site)&&!buildChicago(m,site)&&!buildSf(m,site)&&!buildWorldTower(m,site))continue
    }
    install(m,site.id)
  }
  return {
    update(frame) {
      day.value=frame.daylight
      time.value=frame.time
      if(frame.sun)sun.value.copy(frame.sun)
      storm.value=frame.storm??0
      district.update()
      for(const tower of towers) tower.update(ctx.camera?.position,day.value)
      for(const z of depth)z.mesh.visible=z.intact()
      framing.update(towers)
    },
    onEvent(e){
      if(e.kind==='break'||e.kind==='settle')district.mark(e.b)
      if(e.kind==='ui'&&e.action==='reset')district.reset()
    },
    dispose(){
      for(const {mesh} of towers){
        mesh.removeFromParent()
        mesh.geometry.dispose()
      }
      for(const z of depth)z.mesh.removeFromParent()
      zMaterial.dispose()
      cast.dispose()
      depth.length=0
      framing.dispose()
      towers.length=0
      dispose()
    },
  }
}
