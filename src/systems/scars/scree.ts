import { Color, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, Quaternion, Vector3,
  type BufferGeometry, type Material, type Vector4 } from 'three'
import { clamp, rng } from '../../core/math'
import type { Context } from '../../core/types'

// Chips smaller than a shoe are only needed at street height. Each four
// metre cell owns its own scatter seed. The camera can stream cells in either
// direction, and orbiting or replaying never changes a chip's location.
export function scree(ctx:Context,cuts:Vector4[],active:{value:number},geometry:BufferGeometry,material:Material){
  const low=ctx.mobile||ctx.tier==='low'
  const ring=low?5:8,extent=4*ring-1,perCell=low?13:19
  const capacity=perCell*(ring*2+1)**2
  const mesh=new InstancedMesh(geometry,material,capacity)
  mesh.name='Pavement spall'
  mesh.frustumCulled=false
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.count=0;mesh.visible=false;mesh.receiveShadow=true;mesh.castShadow=!low
  const m=new Matrix4(),size=new Vector3(),position=new Vector3(),rotation=new Quaternion(),turn=new Euler()
  const tint=new Color()
  let lastX=Infinity,lastZ=Infinity,lastY=Infinity
  function invalidate(){lastX=Infinity}
  function update(){
    const eye=ctx.camera.position
    if(!active.value||eye.y>extent+8){
      if(mesh.visible){mesh.visible=false;mesh.count=0;invalidate()}
      return
    }
    const cx=Math.round(eye.x/4),cz=Math.round(eye.z/4),cy=Math.round(eye.y/3)
    if(cx===lastX&&cz===lastZ&&cy===lastY)return
    lastX=cx;lastZ=cz;lastY=cy
    mesh.count=0
    for(let x=cx-ring;x<=cx+ring;x++)for(let z=cz-ring;z<=cz+ring;z++){
      const d2=((x-cx)**2+(z-cz)**2)*16+(3*cy)**2
      if(d2>=extent*extent)continue
      let closest=1
      for(let i=0;i<active.value;i++){
        const c=cuts[i],dx=4*x-c.x,dz=4*z-c.y
        closest=Math.min(closest,(dx*dx+dz*dz)*c.w*c.w)
      }
      if(closest>=.95)continue
      const fade=clamp(2.33*(1-d2/(extent*extent)),0,1)
      const field=clamp(1.16-1.28*closest,0,1)
      const random=rng(Math.imul(x+1504,0x54bcc9af)^Math.imul(z-287,0x1376e573))
      if(random()>field)continue
      const sx=x*4+random()*3-1.5,sz=z*4+random()*3-1.5
      const azimuth=random()*6.28318531,cs=Math.cos(azimuth),sn=Math.sin(azimuth)
      const mass=field*(.45+.96*random()**2),radius=.61+random()
      const n=Math.ceil(perCell*(.26+.74*random()))
      for(let k=0;k<n;k++){
        // Flakes in tight strings and a few larger pieces on the upwind end.
        const t=random(),u=radius*(2*t-1),v=(random()-.5)*(.4+1.51*t)
        const px=k%4?sx+u*cs-v*sn:x*4+random()*4-2
        const pz=k%4?sz+u*sn+v*cs:z*4+random()*4-2
        const a=fade*(.014+(.041+.163*(1-t)**2)*mass*random()**1.9)
        size.set(a*(.64+random()*1.28),a*(.21+random()*.52),a*(.37+random()*.74))
        rotation.setFromEuler(turn.set((random()-.5)*.81,azimuth+(random()-.5)*4.13,(random()-.5)*.67,'YXZ'))
        const hue=random(),light=.29+random()*.82
        if(hue<.2)tint.setRGB(.38,.195,.118)
        else if(hue<.45)tint.setRGB(.18,.164,.149)
        else if(hue<.71)tint.setRGB(.92,.867,.738)
        else tint.setRGB(.51,.51,.484)
        tint.multiplyScalar(light)
        const y=ctx.groundDamage?.(px,pz)??ctx.soilHeight?.(px,pz)??ctx.pavingHeight?.(px,pz)??0
        if(y< -1.52)continue
        position.set(px,y+.09*size.y,pz)
        mesh.setMatrixAt(mesh.count,m.compose(position,rotation,size))
        mesh.setColorAt(mesh.count++,tint)
      }
    }
    mesh.visible=mesh.count>0
    if(mesh.visible){
      mesh.instanceMatrix.needsUpdate=true
      mesh.instanceColor!.needsUpdate=true
    }
  }
  return {mesh,update,invalidate}
}
