// Offline conversion. Grab3D GLBs are cached only in artifacts, never served.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { Matrix4, Quaternion, Vector3, DataUtils } from 'three'
import sharp from 'sharp'
import { MeshoptSimplifier, MeshoptEncoder } from 'meshoptimizer'
import { strict as assert } from 'node:assert'
import { names, readModel } from './source.mjs'

const v = (x,y,z) => new Vector3(x,y,z)
const ids = ['Left','Right']
const identity = new Matrix4()
const bytes = a=>new Uint8Array(a.buffer,a.byteOffset,a.byteLength)
const rotate = (a,b)=>new Quaternion().setFromUnitVectors(a.clone().normalize(),b.clone().normalize())

// Articulate a quiet weight shift and a protective crouch on each model's
// own pivots. Contact is corrected against the sole after all bones are posed.
function hold(model, duck, glance) {
  const {points:p}=model.transforms()
  const motions={}
  function pivot(key,to,rotation) {
    const target = to.clone().sub(p[key].clone().applyQuaternion(rotation))
    motions[key]=new Matrix4().makeRotationFromQuaternion(rotation).setPosition(target)
  }
  function direct(key,tip,aim,parent) {
    const point = p[key].clone().applyMatrix4(motions[parent] || identity)
    pivot(key,point,rotate(p[tip].clone().sub(p[key]),aim))
  }
  const bend = new Quaternion().setFromAxisAngle(v(1,0,0),duck?.55:.014)
  const offset = duck?v(0,-.203,-.125):v(.007*glance,0,.015)
  pivot('Hips', p.Hips.clone().add(offset), new Quaternion())
  pivot('Spine02',p.Spine02.clone().add(offset),bend)
  for (const k of ['Spine01','Spine','LeftShoulder','RightShoulder','neck']) motions[k] = motions.Spine02
  const head = p.Head.clone().applyMatrix4(motions.neck)
  pivot('Head',head,new Quaternion().setFromAxisAngle(v(1,0,0),duck?.85:.045)
    .multiply(new Quaternion().setFromAxisAngle(v(0,1,0),glance*.18)))
  motions.head_end = motions.headfront = motions.Head
  for (const side of ids) {
    const sign=side==='Left'?1:-1
    const thigh=side+'UpLeg', knee=side+'Leg', foot=side+'Foot', toe=side+'ToeBase'
    const upper=side+'Arm', lower=side+'ForeArm', hand=side+'Hand'
    direct(thigh,knee,duck?v(.11*sign,-.60,.807):v(.038*sign,-1,.12+sign*.052), 'Hips')
    direct(knee,foot,duck?v(-.04*sign,-.84,-.52):v(.036*sign,-1,-.16+sign*.082),thigh)
    pivot(foot,p[foot].clone().applyMatrix4(motions[knee]),
      new Quaternion().setFromAxisAngle(v(0,1,0),sign*.03))
    motions[toe]=motions[foot]
    direct(upper,lower,duck?v(.14*sign,-.22,.97):v(.141*sign,-1,-.13-sign*.044), side+'Shoulder')
    direct(lower,hand,duck?v(-.32*sign,.91,-.18):v(.034*sign,-1,.23-sign*.062),upper)
    motions[hand] = motions[lower]
  }
  return model.bones.map(b => motions[b.name].clone())
}

// The source autorig depresses the clavicles about five centimetres in
// the walk, and fans the forearms away from the waist. Rotate each chain at
// its own pivot. Keeping lengths and the recorded twist avoids a sliding cuff.
function moving(model,name,t) {
  const {frames,points:p}=model.transforms(name,t)
  const run = name==='run'
  const id = key=>model.bones.findIndex(b=>b.name===key)
  function correct(key,a,b,delta) {
    const q=rotate(a,b)
    const center=p[key]
    const shift=center.clone().add(delta).sub(center.clone().applyQuaternion(q))
    frames[id(key)].premultiply(new Matrix4().makeRotationFromQuaternion(q).setPosition(shift))
    return delta.clone().add(a.clone().applyQuaternion(q)).sub(a)
  }
  for (const side of ids) {
    const mirror=side==='Left'?1:-1, shoulder=side+'Shoulder', upper=side+'Arm', lower=side+'ForeArm', hand=side+'Hand'
    const arm=p[upper].clone().sub(p[shoulder])
    const up=arm.clone()
    up.y*=run?.59:.21
    const raised=correct(shoulder,arm,up,v(0,0,0))
    const elbow=p[lower].clone().sub(p[upper])
    const upperAim=elbow.clone()
    upperAim.x=elbow.x*(run?.59:.22)+mirror*(run?.023:.018)
    if(!run) upperAim.z*=.83
    const adjusted=correct(upper,elbow,upperAim,raised)
    const wrist=p[hand].clone().sub(p[lower])
    const forearm=wrist.clone()
    if(!run) {
      forearm.x*=.37
      forearm.z*=.85
    }
    correct(lower,wrist,forearm,adjusted)
    frames[id(hand)].premultiply(new Matrix4().makeRotationFromQuaternion(rotate(wrist,forearm))
      .setPosition(p[lower].clone().add(adjusted).sub(p[lower].clone().applyQuaternion(rotate(wrist,forearm)))))
  }
  return frames
}

function simplify(g, count, source=false) {
  const pos=g.POSITION, uv=g.TEXCOORD_0, norm=g.NORMAL
  const props=new Float32Array(5*pos.length/3)
  for (let i=0; i<pos.length/3; i++) {
    // Preserve facial contours and individual finger shapes longer than
    // smooth expanses of clothing. Meshoptimizer also protects UV seams.
    const head = pos[i*3+1]>1.395
    const hand = Math.abs(pos[i*3])>.335 && pos[i*3+1]<1.13
    const importance = head||hand ? 1.9 : .86
    for (let j=0;j<3;j++) props[i*5+j]=norm[i*3+j]*importance
    props[i*5+3]=uv[i*2]
    props[i*5+4]=uv[i*2+1]
  }
  const flags = source ? ['Prune','Permissive'] : ['Prune']
  const uvWeight = source?0:.08
  const [indices]=MeshoptSimplifier.simplifyWithAttributes(
    g.index, pos, 3, props, 5, [.0035,.0035,.0035,uvWeight,uvWeight], null, count*3, .05, flags)
  if(source){
    const weld=MeshoptSimplifier.generatePositionRemap(pos,3)
    return indices.map(i=>weld[i])
  }
  return indices
}

function encode(g, indices) {
  const pos=g.POSITION, uv=g.TEXCOORD_0, norm=g.NORMAL
  const [remap,vertices]=MeshoptEncoder.reorderMesh(indices,true,true)
  assert(vertices<65535)
  const n=indices.length, output=new Uint8Array(8+n*2+vertices*21)
  new Uint32Array(output.buffer,0,2).set([n,vertices])
  new Uint16Array(output.buffer,8,n).set(indices)
  const pp=new Int16Array(output.buffer,8+n*2,3*vertices)
  const u=new Uint16Array(output.buffer,8+n*2+6*vertices,2*vertices)
  const normal=new Int8Array(output.buffer,8+n*2+10*vertices,3*vertices)
  const bones=new Uint8Array(output.buffer,8+n*2+13*vertices,4*vertices)
  const weights=new Uint8Array(output.buffer,8+n*2+17*vertices,4*vertices)
  for(let i=0;i<remap.length;i++) {
    const k=remap[i]; if(k>=vertices)continue
    for(let j=0; j<3; j++){
      pp[k*3+j] = Math.round(pos[i*3+j]*16384)
      normal[k*3+j] = Math.round(norm[i*3+j]*127)
    }
    for(let j=0;j<2;j++)u[k*2+j]=Math.max(0,Math.min(65535, Math.round(uv[i*2+j]*65535)))
    const a=[0,1,2,3].sort((a,b)=>g.WEIGHTS_0[i*4+b]-g.WEIGHTS_0[i*4+a])
    let sum=0
    for(let j=1; j<4; j++){
      const w=g.WEIGHTS_0[i*4+a[j]]
      const byte=w<.008?0:Math.round(w*255)
      weights[k*4+j]=byte
      sum+=byte
    }
    weights[k*4]=255-sum
    for(let j=0;j<4;j++) bones[k*4+j]=g.JOINTS_0[i*4+a[j]]
  }
  console.log(' ',n/3,'faces,',vertices,'vertices')
  return {output,pp,bones,weights}
}

function reproject(model,path) {
  const g=model.geom
  if(!process.argv.includes('--reuse')) {
    for(const key of ['POSITION','TEXCOORD_0','NORMAL','index'])writeFileSync(path+key,bytes(g[key]))
    writeFileSync(path+'base.jpg',model.base)
    writeFileSync(path+'normal.jpg',model.normal)
    writeFileSync(path+'coarse',bytes(simplify(g,14700,true)))
    execFileSync('python',['tools/crowds/reproject.py',path],{stdio:'inherit'})
  }
  const read=(key,Data=Uint32Array)=>new Data(Uint8Array.from(readFileSync(path+key)).buffer)
  const map=read('newMap')
  const out={index:read('newIndex'),TEXCOORD_0:read('newUV',Float32Array)}
  for (const key of ['POSITION','NORMAL','JOINTS_0','WEIGHTS_0']) {
    const stride = key.endsWith('_0')?4:3
    const buf=out[key]=new g[key].constructor(map.length*stride)
    for(let i=0; i<map.length; i++) for(let j=0;j<stride;j++)buf[i*stride+j]=g[key][map[i]*stride+j]
  }
  return out
}

function atlas(model,geo) {
  const frames = [hold(model,false,-1),hold(model,false,1),hold(model,true,0)]
  // Include the start again at the end for filtered wraparound with no bleed.
  for (const name of ['walk','run']) for (let i=0;i<=32;i++) {
    frames.push(moving(model,name,(i%32)/32))
  }
  const {pp,bones,weights}=geo
  const texels=new Uint16Array(frames.length*24*12)
  const soles=new Float32Array(frames.length*6)
  for (let i=0;i<frames.length;i++) {
    const pose=frames[i]
    let floor=Infinity
    const feet=[[],[]]
    for(let k=0;k<pp.length/3;k++){
      if(pp[k*3+1]>4600) continue
      const point=v(pp[k*3],pp[k*3+1],pp[k*3+2]).divideScalar(16384)
      const skinned=v(0,0,0)
      for(let j=0;j<4;j++) {
        const w=weights[k*4+j]/255
        if (!w)break
        skinned.addScaledVector(point.clone().applyMatrix4(pose[bones[k*4+j]]),w)
      }
      feet[point.x>0?1:0].push(skinned)
      floor=Math.min(floor,skinned.y)
    }
    // Preserve a short flight phase during a run.
    const correction = i>=36 ? floor-Math.min(.068,Math.max(0,floor-.041)) : floor
    assert(Number.isFinite(correction) && Math.abs(correction)<.25)
    // Track the actual contact patch under each shoe, including heel strike
    // and toe-off. These small CPU tracks reuse the same sampling as the rig.
    for(const [side,points] of feet.entries()) {
      const height=Math.min(...points.map(p=>p.y))
      const center=v(0,0,0)
      let total=0
      for(const p of points) {
        const weight=Math.exp((height-p.y)*48)
        center.addScaledVector(p,weight)
        total+=weight
      }
      center.divideScalar(total)
      soles.set([center.x,height-correction,center.z],6*i+side*3)
    }
    for (let j=0;j<24;j++) {
      const m=pose[j].elements
      m[13]-=correction
      for(let row=0;row<3;row++)for(let col=0;col<4;col++){
        texels[i*288 + j*12 + row*4+col]=DataUtils.toHalfFloat(m[col*4+row])
      }
    }
  }
  return {poses:bytes(texels),soles:bytes(soles)}
}

await Promise.all([MeshoptSimplifier.ready,MeshoptEncoder.ready])
mkdirSync('public/crowds',{recursive:true})
sharp.concurrency(1)
for (const slug of names) {
  if (process.env.ACTOR && slug !== process.env.ACTOR) continue
  console.log(slug)
  const model=await readModel(slug)
  const path='artifacts/crowds/ref/'+slug+'-'
  const g=reproject(model,path)
  const mid=encode(g,simplify(g,slug==='woman-in-sweater'?5900:3500))
  const near=encode(g,g.index)
  const {poses,soles}=atlas(model,near)
  const base=await sharp(path+'base.png').resize(1024).webp({quality:85,effort:5}).toBuffer()
  const normals=await sharp(path+'normal.png').resize(512).webp({quality:76,effort:5}).toBuffer()
  const folder='public/crowds/'+slug+'/'
  mkdirSync(folder,{recursive:true})
  const parts={'near.bin':near.output,'mid.bin':mid.output,'poses.bin':poses,'soles.bin':soles,
    'color.webp':base,'normal.webp':normals}
  for(const [file,data] of Object.entries(parts))writeFileSync(folder+file,data)
  console.log(' ',Object.values(parts).reduce((n,p)=>n+p.length,0),'bytes, color',base.length,'normal',normals.length)
}
