import * as THREE from 'three'
import type { Context, Frame } from '../../core/types'
import { coastTexture, waveTexture } from '../water/textures'
import { reflectionSource } from '../water/reflections'
import { fragmentShader, vertexShader } from './shaders'
import { SEA, TILE, type Terrain } from './terrain'
import type { FloodField } from './solver'

function tileGeometry(capacity:number) {
  const geo=new THREE.InstancedBufferGeometry()
  const points:number[]=[],indices:number[]=[]
  for(let z=0;z<=TILE;z++) for(let x=0;x<=TILE;x++) {
    if (x<TILE && z<TILE) {
      const a=z*(TILE+1)+x,b=a+TILE+1
      indices.push(a,b,a+1,a+1,b,b+1)
    }
    points.push(x,0,z)
  }
  geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geo.setIndex(indices)
  const tiles=new THREE.InstancedBufferAttribute(new Float32Array(capacity*2),2)
  geo.setAttribute('tile',tiles.setUsage(THREE.DynamicDrawUsage))
  geo.instanceCount=0
  return {geo,tiles}
}

function snapshot(n:number) {
  const data=new Uint16Array(n*n*4)
  const texture=new THREE.DataTexture(data,n,n,THREE.RGBAIntegerFormat,THREE.UnsignedShortType)
  texture.name='Flood | depth, current and entrainment'
  texture.internalFormat='RGBA16UI'
  texture.needsUpdate=true
  return {texture,data}
}

export function surface(ctx:Context,grid:Terrain,low:boolean) {
  const {n,spacing,origin}=grid
  const side=(n-2)/TILE
  const {geo,tiles}=tileGeometry(side*side)
  const mask=new Uint8Array(side*side)
  const dry=new Uint16Array(n*n*4)
  let prior=snapshot(n), current=snapshot(n)
  // Reuse the existing water material's wave tile, roof atlas, sky and
  // captured city radiance. Borrowed resources remain owned by water.
  const sea=ctx.root.getObjectByName('Water | harbor') as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>|undefined
  const shared=sea?.material.uniforms
  const fallbackWaves=shared?.waves?undefined:waveTexture()
  const coast=shared?.district?undefined:coastTexture(ctx.city,low)
  // At street level the harbour pass often has no open sea in its
  // frustum. In that case alone, let visible floodwater reflect the city.
  const street=!low && shared ? reflectionSource(ctx,false,(x,z)=>{
    const col=grid.cell(x),row=grid.cell(z)
    if(col<1 || row<1 || col>=n-1 || row>=n-1) return false
    const h=current.data[(row*n+col)*4]
    return h>1 && h<65535
  }) : undefined
  const state={
    previousState:{value:prior.texture},nextState:{value:current.texture},
    blend:{value:0},spacing:{value:spacing},offset:{value:origin},
    seconds:{value:0},daylight:{value:1},storm:{value:0},sun:{value:new THREE.Vector3()},
    waves:shared?.waves??{value:fallbackWaves},
    district:shared?.district??{value:coast?.texture},
    mapScale:shared?.mapScale??{value:.5/(coast?.extent??1)},
    sky:shared?.sky??{value:null},hasSky:shared?.hasSky??{value:false},
    skyRotation:shared?.skyRotation??{value:new THREE.Matrix3()},
    flash:shared?.flash??{value:0},dusk:shared?.dusk??{value:0},
    horizon:shared?.horizon??{value:new THREE.Color(.486,.62,.754)},
    cityColour:{value:null as THREE.Texture|null},worldClip:{value:new THREE.Matrix4()},
    useCityColour:{value:false}
  }
  const material=new THREE.ShaderMaterial({
    name:'Street flood',vertexShader,fragmentShader,defines:low?{FLOOD_LOW:1}:{},
    uniforms:{...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),...state},
    fog:true,transparent:true,depthWrite:true,side:THREE.DoubleSide,forceSinglePass:true
  })
  const mesh=new THREE.Mesh(geo,material)
  mesh.name='Flood | street currents'
  mesh.raycast=()=>{}
  mesh.frustumCulled=false
  mesh.visible=false
  mesh.matrixAutoUpdate=false
  mesh.renderOrder=-3
  if(street && shared) mesh.onBeforeRender=(renderer,scene,camera)=>{
    const reuse=shared.useCityColour?.value
    if(!reuse) street.capture(renderer,scene,camera)
    const source=reuse ? shared : street.uniforms
    state.useCityColour.value=source.useCityColour.value
    state.cityColour.value=source.cityColour.value
    state.worldClip.value=source.worldClip.value
  }
  ctx.root.add(mesh)

  function walls() {
    for(let i=0;i<n*n;i++) dry[i*4]=grid.solid[i]?65535:grid.land[i]&SEA?1:0
    coast?.refresh()
  }
  function reset() {
    walls()
    prior.data.set(dry)
    current.data.set(dry)
    prior.texture.needsUpdate=current.texture.needsUpdate=true
    mesh.visible=false
    geo.instanceCount=0
  }
  reset()

  function capture(f:FloodField) {
    const old=prior
    prior=current
    current=old
    const out=current.data
    out.set(dry)
    mask.fill(0)
    for(let j=0;j<f.count;j++) {
      const i=f.wet[j],ptr=i*4
      const y=f.h[i]+grid.bed[i]
      out[ptr]=Math.min(65534,Math.max(2,Math.round((y+8)*512)))
      out[ptr+1]=32768+Math.round(f.u[i]*512)
      out[ptr+2]=32768+Math.round(f.v[i]*512)
      out[ptr+3]=(Math.min(255,Math.round(Math.sqrt(f.h[i])*55))<<8)|Math.round(f.air[i]*255)
      const row=(i/n)|0, col=i-row*n
      const tx=((col-1)/TILE)|0,tz=((row-1)/TILE)|0
      const ti=tz*side+tx
      mask[ti]=1
      // One-cell skirt on adjacent patches. A wet vertex on a tile seam
      // contributes to the neighbouring tile's triangles as well.
      const dx=(col-1)%TILE===0 && tx>0 ? -1 : col%TILE===0 && tx<side-1 ? 1 : 0
      const dz=(row-1)%TILE===0 && tz>0 ? -side : row%TILE===0 && tz<side-1 ? side : 0
      if (dx) mask[ti+dx]=1
      if (dz) mask[ti+dz]=1
      if (dx && dz) mask[ti+dx+dz]=1
    }
    let count=0
    for(let i=0;i<mask.length;i++) if(mask[i]) {
      tiles.setXY(count++,1+(i%side)*TILE,1+Math.floor(i/side)*TILE)
    }
    tiles.needsUpdate=true
    geo.instanceCount=count
    state.nextState.value=current.texture
    state.previousState.value=prior.texture
    current.texture.needsUpdate=true
  }
  function update(frame:Frame,blend:number) {
    mesh.visible=frame.mode!=='globe' && geo.instanceCount>0
    if(!mesh.visible) return
    state.blend.value=blend
    state.seconds.value=frame.time
    state.daylight.value=frame.daylight
    state.storm.value=frame.storm??0
    state.sun.value.copy(frame.sun)
  }
  // Sample the same snapshots and simulation-clock blend used for drawing.
  // Renormalising over unobstructed samples prevents a half-submerged car
  // from dipping into a fictitious trough whenever it scrapes a wall.
  function sample(x:number,z:number,blend:number,sea:number) {
    const a=(x-origin)/spacing-.5,b=(z-origin)/spacing-.5
    if (!(a>=0 && b>=0 && a<n-1 && b<n-1)) return sea
    const j=Math.floor(b),i=Math.floor(a),u=a-i,v=b-j
    let wet=0,total=0,y=0
    for(let k=0;k<4;k++) {
      const ptr=((j+(k>>1))*n+i+(k&1))*4
      const weight=(k&1?u:1-u)*(k&2?v:1-v)
      const next=current.data[ptr], prev=prior.data[ptr]
      if(next===65535 || next===1) continue
      const priorWet=prev>1 && prev!==65535, nextWet=next>1
      total+=weight
      wet+=weight*((priorWet ? 1-blend : 0)+(nextWet ? blend : 0))
      const from=priorWet?prev/512-8:.104
      const to=nextWet?next/512-8:.104
      y+=weight*(from+blend*(to-from))
    }
    return wet>.14*total ? Math.max(sea,y/total) : sea
  }
  function dispose() {
    mesh.removeFromParent()
    geo.dispose()
    material.dispose()
    current.texture.dispose()
    prior.texture.dispose()
    fallbackWaves?.dispose()
    coast?.texture.dispose()
    street?.dispose()
  }
  return {update,capture,sample,reset,walls,dispose}
}
