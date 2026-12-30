import {
  Color, DataTexture, DynamicDrawUsage, HalfFloatType, InstancedBufferAttribute, InstancedMesh,
  LinearFilter, Matrix4, MeshDepthMaterial, MeshStandardMaterial, Quaternion, RGBAFormat,
  RGBADepthPacking, SRGBColorSpace, Texture, Vector3, DataUtils, type BufferGeometry, type Group,
} from 'three'
import { readRider } from '../crowds/parts'
import { skinMaterial, unpack } from '../crowds/actors'
import { axle, bb, crank, tau } from './builder'
import { clamp } from '../../core/math'

const v = (x:number,y:number,z:number) => new Vector3(x,y,z)
const X = v(1,0,0), Y = v(0,1,0), Z = v(0,0,1)
const rotate = (axis:Vector3,radians:number) => new Quaternion().setFromAxisAngle(axis,radians)
const point = (pivot:Vector3,rest:Vector3,q:Quaternion) =>
  new Matrix4().makeRotationFromQuaternion(q).setPosition(pivot.clone().sub(rest.clone().applyQuaternion(q)))

// Bind pivots in metres recovered from the original CC0 inverse bind matrices.
// Joint indices and coordinate space match public/crowds/man-in-t-shirt/.
const rest = [
  v(-.00384,.980627,-.044657),
  v(.094031,.887234,-.044657),v(.138242,.513692,.021783),v(.157476,.148642,-.007337),v(.182333,.031706,.086512),
  v(-.101778,.886467,-.044658),v(-.145925,.509839,.021783),v(-.164917,.144993,-.002715),v(-.185781,.031095,.088033),
  v(-.003206,1.102148,-.053697),v(-.002573,1.223668,-.062736),v(-.00192,1.348871,-.072049),
  v(.038409,1.377691,-.074177),v(.195841,1.37769,-.059759),v(.311053,1.151119,-.072077),v(.472334,.947597,-.037571),
  v(-.00095,1.42861,-.07798),v(0,1.506689,-.083788),v(.019581,1.535,-.049967),v(0,1.50669,.091961),
  v(-.039929,1.377691,-.074207),v(-.19584,1.377691,-.059609),v(-.330247,1.147285,-.071724),v(-.47617,.947597,-.038785),
]

// Each limb is solved at its measured bone lengths. The pole controls which
// way the knee or elbow folds. The ankle and wrist have independent rotations.
function reach(pose:Matrix4[], joint:number, parent:number, end:Vector3, pole:Vector3) {
  const origin = rest[joint].clone().applyMatrix4(pose[parent])
  const a = rest[joint+1].clone().sub(rest[joint]), b = rest[joint+2].clone().sub(rest[joint+1])
  const line = end.clone().sub(origin), d = line.length()
  line.normalize()
  const x = (d*d + a.lengthSq() - b.lengthSq())/(2*d)
  const across = pole.addScaledVector(line,-pole.dot(line)).normalize()
  const pivot = origin.clone().addScaledVector(line,x).addScaledVector(across,Math.sqrt(Math.max(0,a.lengthSq()-x*x)))
  const aim = (from:Vector3,to:Vector3)=>new Quaternion().setFromUnitVectors(from.normalize(),to.normalize())
  pose[joint] = point(origin,rest[joint],aim(a,pivot.clone().sub(origin)))
  pose[joint+1] = point(pivot,rest[joint+1],aim(b,end.clone().sub(pivot)))
}

const handTilt = (k:number) => rotate(X,-1.38).multiply(rotate(Y,-k*Math.PI*.5)).multiply(rotate(Z,-k*.35))
export const wrist = (k:number) => v(.252*k,1.087,.302)
export const pedal = (k:number,t:number) => v(.133*k,axle+k*crank*Math.cos(t)+.011,bb+k*crank*Math.sin(t))
export const sole = (k:number) => v(k*.182,.002,.084)
export function cyclePose(t:number) {
  const pose:Matrix4[]=[]
  const sway = .009*Math.sin(t)
  pose[0]=point(v(sway,1.058,-.234),rest[0],rotate(X,.14))
  const spine=rest[9].clone().applyMatrix4(pose[0])
  pose[9]=pose[10]=pose[11]=point(spine,rest[9],rotate(X,.61))
  const neck=rest[16].clone().applyMatrix4(pose[11])
  pose[16]=point(neck,rest[16],rotate(X,.36))
  const head=rest[17].clone().applyMatrix4(pose[16])
  pose[17]=pose[18]=pose[19]=point(head,rest[17],rotate(X,.115))
  for(const k of [1,-1]) {
    const leg=k>0?1:5, arm=k>0?13:21
    const foot=pose[leg+2]=point(pedal(k,t),sole(k),rotate(X,.105-.155*k*Math.cos(t)))
    reach(pose,leg,0,rest[leg+2].clone().applyMatrix4(foot),v(.11*k,.19,1))
    // Shoes are rigid, so the toe slot is available to preserve knee volume.
    // Ordinary linear skinning flattens the joint on the deep upstroke.
    const thigh=new Quaternion().setFromRotationMatrix(pose[leg])
    const calf=new Quaternion().setFromRotationMatrix(pose[leg+1])
    const kneecap=rest[leg+1]
    pose[leg+3]=point(kneecap.clone().applyMatrix4(pose[leg]),kneecap,thigh.slerp(calf,.5))
    const collar=rest[arm-1].clone().applyMatrix4(pose[11])
    pose[arm-1]=point(collar,rest[arm-1],rotate(Y,-.335*k).multiply(rotate(X,.61)))
    reach(pose,arm,arm-1,wrist(k),v(.48*k,-1,-.84))
    pose[arm+2]=point(wrist(k),rest[arm+2],handTilt(k))
  }
  return pose
}

// The source rig has one bone per hand. Shape the last two phalanges around
// the bar in bind space once. Preserve the skin's own UVs and knuckle detail.
export function fit(g:BufferGeometry) {
  const {position:p, normal:n, jointId:j, jointWeight:w}=g.attributes
  const pos=new Vector3(), normal=new Vector3()
  for(const k of [1,-1]) {
    const id=k>0?15:23, q=handTilt(k), inv=q.clone().invert(),leg=k>0?1:5
    for(let i=0;i<p.count;i++) {
      if(p.getX(i)*k<0)continue
      const y=p.getY(i), dy=y-rest[leg+1].y
      if(y<.21) {
        // Keep the shoe rigid as the ankle rolls through the upstroke.
        const t=clamp((y-.111)/.096,0,1)
        j.setXYZW(i,leg+2,leg+1,0,0)
        w.setXYZW(i,1-t,t,0,0)
      } else if(Math.abs(dy)<.15) {
        const t=clamp(Math.abs(dy)/.105,0,1)
        const above=dy>0?leg:leg+1
        j.setXYZW(i,above,leg+3,0,0)
        w.setXYZW(i,t,1-t,0,0)
      }
      if(j.getX(i)!==id)continue
      pos.fromBufferAttribute(p,i).sub(rest[id]).applyQuaternion(q)
      if(pos.z<.079)continue
      const a=clamp((pos.z-.079)/.046,0,2.92)
      const radius=clamp(.035+.72*(pos.y+.015),.017,.056)
      pos.set(pos.x,Math.cos(a)*radius-.051,.079+Math.sin(a)*radius)
      pos.applyQuaternion(inv).add(rest[id])
      p.setXYZ(i,pos.x,pos.y,pos.z)
      normal.fromBufferAttribute(n,i).applyQuaternion(q).applyAxisAngle(X,a).applyQuaternion(inv)
      n.setXYZ(i,normal.x,normal.y,normal.z)
    }
  }
}

function cadence() {
  const data=new Uint16Array(69*288)
  for(let i=0;i<=64;i++) {
    const pose=cyclePose((i%64)*tau/64)
    for (let j=0;j<24;j++) {
      const m=pose[j].elements
      for(let r=0;r<3;r++)for(let c=0;c<4;c++)
        data[i*288+j*12+r*4+c]=DataUtils.toHalfFloat(m[c*4+r])
    }
  }
  const tex=new DataTexture(data,72,69,RGBAFormat,HalfFloatType)
  tex.minFilter=tex.magFilter=LinearFilter
  tex.needsUpdate=true
  return tex
}

const shirts=[0x345a64,0xc77e3c,0x963f3d,0x30465a,0x495942,0x625e6f,0x733d37].map(x=>new Color(x))
export function commuters(group:Group,low:boolean,stream?:import('../../core/detail').DetailStream) {
  const loading=new AbortController()
  const cap=low?1:3
  let mesh:InstancedMesh<BufferGeometry,MeshStandardMaterial>|undefined
  let cloth:Texture|undefined, cycle:DataTexture|undefined
  const outfit=new InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(DynamicDrawUsage)
  const passage=new InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(DynamicDrawUsage)
  async function load(){
    const signal=loading.signal
    const data=await readRider(low,signal,stream)
    signal.throwIfAborted()
    const bitmap=await createImageBitmap(new Blob([data.color],{type:'image/webp'}),
      {colorSpaceConversion:'none',premultiplyAlpha:'none',...(low?{resizeWidth:576,resizeHeight:576}:{})})
    if(signal.aborted){bitmap.close();return}
    cloth=new Texture(bitmap)
    cloth.colorSpace=SRGBColorSpace
    cloth.flipY=false
    cloth.needsUpdate=true
    cloth.addEventListener('dispose',()=>bitmap.close())
    const body=unpack(data.mesh)
    fit(body)
    body.setAttribute('passage',passage)
    body.setAttribute('outfit',outfit)
    cycle=cadence()
    const mat=new MeshStandardMaterial({roughness:.83,map:cloth})
    const depth=new MeshDepthMaterial({depthPacking:RGBADepthPacking})
    skinMaterial(mat,cycle,0)
    skinMaterial(depth,cycle,0)
    mesh=new InstancedMesh(body,mat,cap)
    mesh.customDepthMaterial=depth
    mesh.name='cycling/commuters'
    mesh.count=0
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.receiveShadow=true; mesh.castShadow=!low
    mesh.frustumCulled=false
    mesh.raycast=()=>{}
    group.add(mesh)
  }
  if(typeof document!=='undefined'&&typeof createImageBitmap!=='undefined')load().catch(e=>{
    if(!loading.signal.aborted)console.warn('Commuter unavailable',e)
  })
  return {
    begin(){if(mesh)mesh.count=0},
    add(frame:Matrix4,id:number,angle:number) {
      if(!mesh||mesh.count===cap)return false
      const i=mesh.count++, tint=shirts[id%shirts.length]
      const row=(angle%tau)/tau*64
      passage.setXYZW(i,row,row,0,0)
      outfit.setXYZW(i,tint.r,tint.g,tint.b,.53+(id*37%45)/100)
      mesh.setMatrixAt(i,frame)
      return true
    },
    flush(){
      if(!mesh?.count)return
      mesh.instanceMatrix.needsUpdate=passage.needsUpdate=outfit.needsUpdate=true
    },
    dispose(){
      loading.abort()
      mesh?.removeFromParent()
      mesh?.geometry.dispose()
      mesh?.customDepthMaterial?.dispose()
      mesh?.material.dispose()
      mesh?.dispose()
      cycle?.dispose()
      cloth?.dispose()
    }
  }
}
