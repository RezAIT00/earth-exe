import * as THREE from 'three'
import type { Context } from '../../core/types'
import {waterfront} from './planar'

// The city post pass has already drawn its opaque objects by the time the
// harbor is reached. Borrow that colour once on desktop for ordinary towers.
// The separate under-bridge view includes open trusses and moving sections.
export function reflectionSource(ctx:Context,low:boolean,navigable:(x:number,z:number)=>boolean) {
  const mirror=waterfront(ctx,low,waterInView)
  const uniforms={
    ...mirror.uniforms,
    cityColour:{value:null as THREE.FramebufferTexture|null},
    useCityColour:{value:false},worldClip:{value:new THREE.Matrix4()},
    lowCloud:{value:null as THREE.Texture|null},stormCloud:{value:null as THREE.Texture|null},
    weatherReady:{value:new THREE.Vector2()},horizon:{value:new THREE.Color(.486,.62,.754)}
  }
  const sky=ctx.root.children.find(obj=>(obj as THREE.Mesh<THREE.BufferGeometry,THREE.Material>).material?.name==='City sky') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>|undefined
  const skyData=sky?.material.uniforms
  function update() {
    if(ctx.scene.fog)uniforms.horizon.value.copy(ctx.scene.fog.color)
    // The dome's two log-radiance hemispheres are optional. Use the authored
    // sky environment when they are unavailable, including stripped-down tests.
    if (low || !skyData?.status || !skyData.golden || !skyData.rain) return
    const ready=skyData.status.value
    uniforms.weatherReady.value.copy(ready)
    uniforms.lowCloud.value=ready.x>0 ? skyData.golden.value : null
    uniforms.stormCloud.value=ready.y>0 ? skyData.rain.value : null
  }
  function waterInView(camera:THREE.PerspectiveCamera) {
    const p=camera.position,m=camera.matrixWorld.elements,proj=camera.projectionMatrix.elements
    if(p.y>780 || p.y< -1.5 || m[9]>.86) return false
    // A few ray/sea intersections reject street interiors and dry districts.
    for(let row=0;row<4;row++) {
      const y=(-.9+.38*row)/proj[5]
      for(let column=0;column<7;column++){
        const x=(column-3)*.314/proj[0]
        const rise=m[1]*x+m[5]*y-m[9]
        if(rise>=-.001) continue
        const d=-(p.y+1.8)/rise
        if(d<3000 && navigable(p.x+d*(m[0]*x+m[4]*y-m[8]),p.z+d*(m[2]*x+m[6]*y-m[10]))) return true
      }
    }
    return false
  }
  function capture(renderer:THREE.WebGLRenderer,scene:THREE.Scene,camera:THREE.Camera) {
    uniforms.useCityColour.value=false
    if(low || camera!==ctx.camera || scene!==ctx.scene) return
    const target=renderer.getRenderTarget()
    if(!target || target.samples || !target.depthTexture || target.texture.type!==THREE.HalfFloatType ||
      target.width*target.height>3_000_000 || !waterInView(ctx.camera)) return
    let tex=uniforms.cityColour.value
    if(!tex || tex.image.width!==target.width || tex.image.height!==target.height) {
      tex?.dispose()
      tex=new THREE.FramebufferTexture(target.width,target.height)
      tex.type=THREE.HalfFloatType
      tex.colorSpace=THREE.LinearSRGBColorSpace
      tex.minFilter=tex.magFilter=THREE.LinearFilter
      tex.name='Water | reflected city radiance'
      uniforms.cityColour.value=tex
    }
    renderer.copyFramebufferToTexture(tex)
    uniforms.worldClip.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    uniforms.useCityColour.value=true
  }
  return {uniforms,capture,update,reflect:mirror.render,restoreGraphics:mirror.restoreGraphics,dispose(){
    mirror.dispose()
    uniforms.cityColour.value?.dispose()
    uniforms.cityColour.value=null
    uniforms.lowCloud.value=null
    uniforms.stormCloud.value=null
  }}
}

