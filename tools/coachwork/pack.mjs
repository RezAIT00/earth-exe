// node --import tsx tools/coachwork/pack.mjs
// Offline conversion only. No KTX2, GLTF, WASM or third-party requests in game.
import { mkdirSync,readFileSync,writeFileSync } from 'node:fs'
import { Color } from 'three'
import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js'
import { readModel,sources } from './source.mjs'
import { trim } from './trim.ts'
import { form } from './form.mjs'

const paint={
  paint:[1,0xffffff], chrome:[14,0xc2c6cc], trim_matte:[0,0x232629], trim_gloss:[10,0x171b20],
  rubber:[0,0x191c1e], glass:[11,0x11222c], mirror_glass:[14,0xb3c0cd], reflector:[3,0x9299a2],
  lens:[17,0x648196], lens_red:[18,0xab0909], light_front:[4,0xb4c8dc], light_rear:[5,0xcc1813],
  projector:[19,0x344457], lamp_amber:[8,0xfa8011], lamp_housing:[3,0x49525a],
  lamp_red_inner:[15,0x620707], lamp_red:[15,0x9a0d0f], panel_gap:[0,0x0e1012], caliper:[3,0x6c655f],
  screen:[20,0x101e27], belt:[13,0x252627], interior:[13,0x302f2f], leather:[13,0x625853],
  fabric:[13,0x898477], exhaust:[3,0x79858e], rim_paint:[3,0x74787d], rim_machined:[14,0xd8d6ce],
  brake_disc:[3,0x656668], tire:[12,0x232528], chassis:[0,0x212426], spring:[3,0x3e4146],
}
const scale=10000
const byte=v=>Math.min(255,Math.round(Math.max(0,v)*255))
const color=new Color()
await MeshoptSimplifier.ready
const verify=process.argv.includes('--verify')
if(!verify)mkdirSync('public/coachwork',{recursive:true})

for(const model of Object.keys(sources)) {
  const {parts,occlusion}=await readModel(model)
  const solid=[],glass=[],variant=[],verts=[]
  const stamp=form(model)
  function emit(p,n,c,f,y,z) {
    if(z===0||f===16)[p,n]=stamp(p,n)
    verts.push([p[0]*scale,p[1]*scale,p[2]*scale,n[0]*32767,n[1]*32767,n[2]*32767,y*scale,z*scale,byte(c.r),byte(c.g),byte(c.b),f])
  }
  for(const {geometry:g,mat,name,axle} of parts){
    // Remove hidden inner hood/trunk shells and replace the EU license plates.
    if(name==='plates'||mat==='interior'&&/^(boot|bonnet)_/.test(name))continue
    if(name==='headlamp_internals'&&(mat==='projector'||mat==='reflector'))continue
    const key=mat.replace(/_body$/,'').replace('.001','')
    const [finish,hex]=paint[key]
    const {position,normal,uv}=g.attributes
    let indices=g.index.array
    if(indices.length>900){
      const ratio=key==='paint'?(model==='sedan'?.57:.83):key==='glass'?.65:axle?.46:.43
      ;[indices]=MeshoptSimplifier.simplifyWithAttributes(indices,position.array,3,normal.array,3,[.003,.003,.003],null,
          3*Math.floor(indices.length*ratio/3),.0025,['LockBorder'])
    }
    const list=finish===11||finish===17||finish===18?glass:solid
    const seen=new Map()
    for(let i=0;i<indices.length;i+=3) {
      // Only keep the outer layer of the laminated windscreen. The inner and
      // outer panes otherwise alias in the traffic pass's 24-bit depth buffer.
      if(key==='glass'&&model==='sedan'&&name==='glass_windshield'&&normal.getY(indices[i])<0)continue
      if(name==='roof_fin'&&position.getY(indices[i])<1.33)continue
      if(name==='taillamp_internals'&&position.getY(indices[i])<.891)continue
      for(let k=i;k<i+3;k++){
        const j=indices[k]
        if(!seen.has(j)){
          seen.set(j,verts.length)
          const p=[position.getX(j),position.getY(j),position.getZ(j)]
          const n=[normal.getX(j),normal.getY(j),normal.getZ(j)]
          // The source's trunk floor and rear head restraints cross the outer skin.
          if(name==='bays')p[2]=Math.max(p[2],-2.299)
          if(name==='belts_headrests'&&p[2]<-1.15){p[1]-=.106;p[2]+=.075}
          if(name==='exhaust'&&p[2]<-2.25)p[2]+=.073
          const ao=mat.endsWith('_body')&&uv ? occlusion(uv.getX(j),uv.getY(j)) : 1
          const shade=.22+.78*ao
          if(key==='panel_gap') {
            // Bias the thin gasket toward the onlooker to prevent z fighting.
            for(let d=0;d<3;d++)p[d]+=.0015*n[d]
          }
          color.setHex(hex).multiplyScalar(shade).convertLinearToSRGB()
          emit(p,n,color,finish,axle?.y??0,axle?.z??0)
        }
        list.push(seen.get(j))
      }
    }
  }
  let baseCount=0
  for(const special of model==='compact'?[false]:[false,true]){
    const g=trim(model,parts,special)
    const {position:p,normal:n,livery:c,axle:a}=g.attributes
    const base=verts.length
    for(let i=0;i<p.count;i++){
      emit([p.getX(i),p.getY(i),p.getZ(i)],[n.getX(i),n.getY(i),n.getZ(i)],
        color.setRGB(c.getX(i),c.getY(i),c.getZ(i)).convertLinearToSRGB(),c.getW(i),a.getX(i),a.getY(i))
    }
    const list=special?variant:solid
    for(const j of g.index.array) list.push(j+base)
    if(!special)baseCount=verts.length
  }
  // Separate planes compress well. Signed 0.1mm positions, snorm16 normals,
  // two auxiliary shorts, 8-bit sRGB and one finish id. Glass draws last.
  const indices=solid.concat(variant,glass)
  const data=Buffer.alloc(24+verts.length*20+indices.length*4)
  data.write('CAR2')
  let cursor=4
  for(const n of [verts.length,solid.length,variant.length,glass.length,baseCount]){
    data.writeUInt32LE(n,cursor)
    cursor+=4
  }
  for(let k=0;k<12;k++)for(const v of verts){
    if(k<8) { data.writeInt16LE(Math.round(v[k]),cursor);cursor+=2 }
    else data[cursor++]=v[k]
  }
  let previous=0
  for(const j of indices){data.writeInt32LE(j-previous,cursor);cursor+=4;previous=j}
  console.log(model,verts.length,'vertices',indices.length/3,'tris',data.length,'bytes')
  const file='public/coachwork/'+model+'.bin'
  if(verify){
    if(!readFileSync(file).equals(data))throw Error('Regenerated vehicle differs from '+file)
  }else writeFileSync(file,data)
}
