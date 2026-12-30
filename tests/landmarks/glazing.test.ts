import assert from 'node:assert/strict'
import test from 'node:test'
import * as T from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context } from '../../src/core/types'
import { districtOptics } from '../../src/systems/landmarks/optics'
import { rect } from '../../src/systems/landmarks/sites'
import { skylineCapture, windowLight } from '../../src/systems/sky/glass'

function waterfront(){
  return prepareCity({
    id:'glazing', name:'Pier', country:'', lat:0, lon:0, radius:1200,
    attribution:'', roads:[],
    areas:[
      {kind:'water',outline:rect(740,450),holes:[rect(95,100,192),rect(80,64,-136)]},
      {kind:'water',outline:rect(90,70,180,0)},
      {kind:'park',outline:rect(60,60,0,-310)},
    ],
    buildings:[
      {kind:'landmark:khalifa',outline:rect(48,54),height:828},
      {outline:[[-280,31],[-240,71],[-280,111],[-320,71]],height:79},
    ],
  })
}

for(const tier of ['high','low'] as const)test(tier+' reflection grid resolves islands, water and pier buildings in the same two channels',()=>{
  const city=waterfront(),optics=districtOptics(city,tier)
  const {landExtent,landGrid,landWater,landBoxes}=optics.uniforms
  const {x,y,z,w}=landExtent.value
  const {width,height,data}=landGrid.value.image
  assert.equal(w,828)
  assert.equal(data!.byteLength,width*height*2)
  assert.ok(landWater.value>city.buildings.length)
  // Test at texel centres, since map edges snap differently on mobile.
  for(let i=0;i<width;i+=9)for(let j=0;j<height;j+=11){
    const u=x+(i+.5)/(z*width),v=y+(j+.5)/(z*height)
    const lot=city.at(u,v)
    const expected=lot?lot.id+1:city.waterAt(u,v)?landWater.value:0
    const k=2*(i+j*width)
    assert.equal(data![k]+256*data![k+1],expected)
  }
  const tower=city.buildings[0],gridVersion=landGrid.value.version
  tower.sections[0].phase='gone'
  optics.mark(tower)
  optics.update()
  assert.equal(landBoxes.value.image.data![14],0)
  tower.sections[0].phase='intact'
  optics.reset()
  assert.equal(landBoxes.value.image.data![14],828)
  assert.equal(landGrid.value.version,gridVersion)
  optics.dispose()
})

test('graphics restoration discards partial skyline faces and captures on the replacement renderer',()=>{
  const light=windowLight(),scene=new T.Scene(),root=new T.Group()
  const wall=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial())
  wall.material.name='Landmarks / architectural cladding'
  root.add(wall);scene.add(root)
  const frame={mode:'orbit',realTime:0,daylight:1,storm:0}
  const buffers=new Set<T.WebGLCubeRenderTarget>()
  function renderer(){
    const faces:number[]=[]
    return {
      faces,extensions:{has:()=>true},shadowMap:{autoUpdate:true,needsUpdate:false},
      getActiveCubeFace:()=>0,getActiveMipmapLevel:()=>0,getRenderTarget:()=>null,
      setRenderTarget(target:T.WebGLCubeRenderTarget|null,face:number){
        if(target){buffers.add(target);faces.push(face)}
      },
      render(){assert.equal(light.distantWeight.value,0)}
    }
  }
  const first=renderer(),second=renderer()
  const ctx={renderer:first,root,scene,frame,windowLight:light,tier:'high',mobile:false,city:waterfront()} as unknown as Context
  const probe=skylineCapture(ctx)
  function run(n:number){
    for(let i=0;i<n;i++){
      frame.realTime+=.1
      probe.update!(ctx.frame)
      probe.capture()
    }
  }
  run(20)
  assert.equal(light.distantWeight.value,1)
  frame.storm=.9
  run(2)
  ctx.renderer=second as unknown as T.WebGLRenderer
  probe.restoreGraphics!()
  run(5)
  assert.equal(light.distantLight.value,null)
  assert.equal(light.distantWeight.value,0)
  run(5)
  assert.equal(light.distantWeight.value,1)
  assert.deepEqual(first.faces,[0,1,2,3,4,5,0,1])
  assert.deepEqual(second.faces,[0,1,2,3,4,5])
  assert.equal(buffers.size,2)
  let disposed=0
  for(const buffer of buffers)buffer.addEventListener('dispose',()=>disposed++)
  probe.dispose()
  assert.equal(disposed,2)
  assert.equal(light.distantLight.value,null)
  assert.equal(wall.layers.isEnabled(22),false)
  wall.geometry.dispose()
  wall.material.dispose()
})
