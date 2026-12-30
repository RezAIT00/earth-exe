import {
  HalfFloatType, LinearSRGBColorSpace, Mesh, MeshBasicMaterial, OrthographicCamera,
  PerspectiveCamera, PlaneGeometry, Vector3, Vector4, WebGLRenderTarget, type Object3D,
} from 'three'
import type {Context} from '../core/types'

// Only draw the selected architecture, glass and its surroundings. The
// original camera, shadow maps and post history must keep following the player.
const layer=23
const shells=/^(Facades \d|Homes |Roof |Ground \/ |streets\/|Street shops|Residential ground)/
const materials=/^(City sky|Landmarks \/ architectural cladding|District facades)/

export function glassView(ctx:Context,element:HTMLElement){
  const {scene}=ctx
  const lens=new PerspectiveCamera(38,1.62,.08,68)
  const target=new Vector3(),eye=new Vector3()
  const viewport=new Vector4(),scissor=new Vector4()
  const subscribed:Object3D[]=[]
  // Match the main city's linear render target. Drawing the city directly
  // to the display would compile a second sRGB shader for every material.
  const hdr=ctx.renderer.extensions.has('EXT_color_buffer_float')
  const buffer=new WebGLRenderTarget(1,1,{type:HalfFloatType,colorSpace:LinearSRGBColorSpace})
  const flat=new OrthographicCamera(-1,1,1,-1,0,2)
  const card=new Mesh(new PlaneGeometry(2,2),new MeshBasicMaterial({
    map:buffer.texture,depthTest:false,depthWrite:false,
  }))
  card.frustumCulled=false
  card.position.z=-1
  lens.layers.set(layer)
  let current:Context['glassImpact']
  const label=element.querySelector('span')!
  function release(){
    if(!current)return
    for(const o of subscribed)o.layers.disable(layer)
    subscribed.length=0
    current=undefined
    element.hidden=true
  }
  function setup(shot:NonNullable<Context['glassImpact']>){
    release()
    current=shot
    const {normal,right,center,up,height,width}=shot.site
    const distance=Math.max(2.16,height*1.94,width*1.23)
    const away=eye.copy(ctx.camera.position).sub(center)
    const sign=away.dot(right)<0?-1:1
    lens.position.copy(center).addScaledVector(normal,distance)
      .addScaledVector(right,sign*distance*.325).addScaledVector(up,.16*distance)
    lens.up.copy(up)
    lens.lookAt(target.copy(center).addScaledVector(up,-.13*height))
    element.classList.toggle('right',target.copy(center).project(ctx.camera).x<0)
    label.textContent=Math.round(away.length()).toLocaleString()+' m'
    element.hidden=false
    scene.traverse(o=>{
      if(o.layers.isEnabled(layer))return
      const material=(o as Mesh).material
      if((o as Object3D&{isLight?:boolean}).isLight||
        (material&&!Array.isArray(material)&&(o.parent?.name==='Shatter'||
        shells.test(o.name)||materials.test(material.name)))){
        o.layers.enable(layer)
        subscribed.push(o)
      }
    })
  }
  function draw(hidden:boolean){
    const renderer=ctx.renderer
    const shot=ctx.glassImpact
    if(hidden||!shot||ctx.frame.mode!=='orbit')return release()
    if(current!==shot)setup(shot)
    const rect=element.getBoundingClientRect()
    if(rect.width<1||rect.height<1||renderer.getRenderTarget())return
    const canvas=ctx.canvas.getBoundingClientRect()
    const x=rect.left-canvas.left,y=canvas.bottom-rect.bottom
    const w=rect.width,h=rect.height
    if(lens.aspect!==w/h){
      lens.aspect=w/h
      lens.updateProjectionMatrix()
    }
    renderer.getViewport(viewport);renderer.getScissor(scissor)
    const test=renderer.getScissorTest(),clear=renderer.autoClear
    const shadows=renderer.shadowMap,auto=shadows.autoUpdate,needs=shadows.needsUpdate
    try{
      shadows.autoUpdate=shadows.needsUpdate=false
      renderer.autoClear=true
      if(hdr){
        const scale=ctx.mobile?1.34:1.28
        buffer.setSize(Math.ceil(w*scale),Math.ceil(h*scale))
        renderer.setRenderTarget(buffer)
        renderer.render(scene,lens)
        renderer.setRenderTarget(null)
      }
      renderer.setViewport(x,y,w,h)
      renderer.setScissor(x,y,w,h)
      renderer.setScissorTest(true)
      if(hdr)renderer.render(card,flat)
      else renderer.render(scene,lens)
    }finally{
      if(renderer.getRenderTarget())renderer.setRenderTarget(null)
      renderer.autoClear=clear
      renderer.setScissorTest(test)
      renderer.setScissor(scissor)
      renderer.setViewport(viewport)
      shadows.autoUpdate=auto
      shadows.needsUpdate=needs
    }
  }
  return {draw,dispose(){release();buffer.dispose();card.geometry.dispose();card.material.dispose()}}
}
