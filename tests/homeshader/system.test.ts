import assert from 'node:assert/strict'
import { stat } from 'node:fs/promises'
import test from 'node:test'
import sharp from 'sharp'
import * as T from 'three'
import type { Context } from '../../src/core/types'
import homeMaterial from '../../src/systems/homeshader'
import { sheets } from '../../src/systems/homeshader/arrays'
import { DetailKit } from '../../src/systems/homes/builder'
import { Finish, type Home } from '../../src/systems/homes/contract'
import { lotTexture } from '../../src/systems/homeshader/lots'
import { design } from '../../src/systems/shell/design'
import cap from '../../src/systems/cap'
import { transforms } from '../../src/systems/homes/deformation'

function house(x:number,seed:number) {
  return {
    x,z:-50,yaw:0,seed,w:8,d:12,foundation:.62,eave:6.62,ridge:9.1,doorX:1,
    roof:'gable',wall:Finish.Brick,paint:0xa86549,trim:0xeee6d3,accent:0x324c5c,
    left:4,right:4,drive:-1,garage:false,shingles:0x665451,street:'Maple',pathX:1,
    porchWidth:3,porchDepth:1.8,front:6,floorHeight:3,floors:2,
    b:{sections:[{id:0,y1:3.6}]},
  } as Home
}

function context(mobile:boolean) {
  return {
    mobile,tier:'high',
    city:{buildings:[{dwelling:house(15,4644)},{dwelling:house(32,4644+65536)}]},
    frame:{time:19,realTime:20,daylight:.53,storm:.3,wind:new T.Vector2(3,4)},
  } as unknown as Context
}

function compile(material:T.Material) {
  const shader={...T.ShaderLib.standard,uniforms:{}} as T.WebGLProgramParametersWithUniforms
  material.onBeforeCompile(shader,{} as T.WebGLRenderer)
  return shader
}

test('one standard material preserves lights, floor deformation and rest coordinates',()=>{
  const ctx=context(false)
  const {material,dispose}=homeMaterial(ctx)
  const motion=transforms([],0)
  assert.ok(material.isMeshStandardMaterial)
  assert.equal(material.side,T.DoubleSide)
  assert.equal(material.vertexColors,true)
  assert.equal(material.transparent,false)
  const standalone=compile(material)
  assert.match(standalone.vertexShader,/attribute vec2 damage;/)
  motion.bind(material)
  const {vertexShader:vs,fragmentShader:fs,uniforms:u}=compile(material)
  assert.doesNotMatch(vs,/attribute vec2 damage;/)
  assert.ok(vs.includes('damage=meta.xy;') && vs.indexOf('damage=meta.xy;')<vs.indexOf('vHousePart=vec4('))
  assert.ok(vs.indexOf('vHouseRest=position;')<vs.indexOf('vec4 homeRest=vec4('))
  for (const name of ['lights_physical_fragment','lights_fragment_begin','fog_fragment','tonemapping_fragment'])
    assert.ok(fs.includes('#include <'+name+'>'),name)
  assert.match(fs,/#define HOUSE_LOTS/)
  const table=u.hLots.value.image.data as Float32Array
  const duplicate=-table[4644]
  assert.ok(duplicate>0)
  const a=table[4*duplicate],b=table[4*duplicate+1]
  assert.equal(table[a*4],15)
  assert.equal(table[b*4],32)
  assert.equal(table[(a+2)*4+3],-2)
  assert.equal(table[(b+2)*4+3],-1)
  assert.ok(table.every(Number.isFinite))
  motion.dispose()
  dispose()
})

test('phone mode shares the lot table, filters three arrays and releases each resource once',()=>{
  const ctx=context(true)
  const sys=homeMaterial(ctx)
  const {fragmentShader,uniforms:u}=compile(sys.material)
  assert.match(fragmentShader,/#define HOUSE_LOW/)
  assert.match(fragmentShader,/#define HOUSE_LOTS/)
  assert.ok(u.hLots.value.isDataTexture)
  assert.deepEqual(u.hWeather.value.toArray(),[.53,.3,19])
  assert.equal(u.hWind.value.length(),1)
  sys.update!({...ctx.frame,paused:true,realTime:95,storm:1.7,daylight:-2})
  assert.deepEqual(u.hWeather.value.toArray(),[0,1,19])
  sys.update!({...ctx.frame,reducedMotion:true})
  assert.deepEqual(u.hWeather.value.toArray(),[.53,.3,0])
  const maps=[u.hFinishes.value,u.hRelief.value,u.hViews.value] as T.DataArrayTexture[]
  assert.deepEqual(maps.map(m=>m.image.depth),[9,12,6])
  assert.ok(maps.every(m=>m.generateMipmaps&&m.anisotropy===1))
  let released=0
  for(const m of maps) m.addEventListener('dispose',()=>released++)
  u.hLots.value.addEventListener('dispose',()=>released++)
  sys.material.addEventListener('dispose',()=>released++)
  sys.dispose()
  sys.dispose()
  assert.equal(released,5)
})

test('contract fixture covers every finish with face or metric UVs and linear colours',()=>{
  const builder=new DetailKit()
  builder.start(house(0,4644+65536))
  for(let f=Finish.Paint;f<=Finish.Broken;f++) {
    // A roof normally receives slope UVs from the cap builder. Supply them
    // explicitly for this vertical display board.
    builder.quad([0,0,0],[2,0,0],[2,3,0],[0,3,0],f,0x808080,
      f===Finish.Roof?[[0,0],[2,0],[2,3],[0,3]]:undefined)
  }
  const geometry=builder.build()
  const {position,normal,uv,finish,seed,color,partIndex}=geometry.attributes
  assert.equal(position.count,(Finish.Broken+1)*4)
  for (let i=2;i<position.count;i+=4) {
    const f=finish.getX(i)
    const face=[Finish.Glass,Finish.Frosted,Finish.Vent,Finish.Shutter].includes(f)
    assert.equal(f,Math.floor(i/4))
    assert.equal(partIndex.getX(i),0)
    assert.equal(normal.getZ(i),1)
    assert.equal(Math.round(seed.getX(i)*65535),4644)
    assert.ok(Math.abs(color.getX(i)-.216)<.003)
    assert.deepEqual([uv.getX(i),uv.getY(i)],face?[1,1]:[2,3])
  }
  geometry.dispose()
})

test('all shipped tiles have detail, correct layout and a combined budget below 4 MB',async()=>{
  let bytes=0
  for (const [name,{size,layers}] of Object.entries(sheets)) {
    const path='public/homeshader/'+name+'.webp'
    bytes+=(await stat(path)).size
    const {data,info:{width,height,channels}}=await sharp(path).raw().toBuffer({resolveWithObject:true})
    const tileHeight=name==='views'?size/2:size
    assert.deepEqual([width,height,channels],[3*size,tileHeight*layers/3,3])
    for (let i=0;i<layers;i++) {
      const start=(i%3)*size+Math.floor(i/3)*tileHeight*width
      let n=0,sum=0,squares=0
      for (let y=0;y<tileHeight;y+=4) for(let x=0;x<size;x+=4) {
        const v=data[3*(start+y*width+x)]
        n++;sum+=v;squares+=v*v
      }
      const mean=sum/n
      assert.ok(squares/n-mean*mean>2,name+' layer '+i+' has too little detail')
      if(name==='relief' && i<9) assert.ok(Math.abs(mean-127.5)<12,'normal bias on layer '+i)
    }
  }
  assert.ok(bytes<4_000_000)
})

test('lot map follows the real openings and chimney through roof and driveway variants',()=>{
  const sites=Array.from({length:48},(_,i)=>{
    const h=house(i*20,902+i)
    h.roof=(['hip','side','gable'] as const)[i%3]
    h.drive=i%4===0?-1:i%4===1?1:0
    h.garage=i%9===0
    return h
  })
  const map=lotTexture(sites)
  const data=map.image.data as Float32Array
  let chimneys=0,clear=0
  for(const h of sites) {
    const slot=data[h.seed&65535]
    const [x,z,rx,rz]=data.slice((slot+3)*4,(slot+4)*4)
    // Compare with the world-space brick shaft, independently of the
    // coping used by the material's roof probe.
    const kit=new DetailKit()
    kit.start(h)
    cap(kit,h)
    const geo=kit.build()
    const {position,finish}=geo.attributes
    const X:number[]=[],Z:number[]=[]
    for(let i=0;i<position.count;i++) {
      if(finish.getX(i)!==Finish.Brick || position.getY(i)<=h.ridge+.12) continue
      X.push(position.getX(i)-h.x);Z.push(position.getZ(i)-h.z)
    }
    geo.dispose()
    if(!X.length) {
      assert.deepEqual([x,z,rx,rz],[0,0,0,0])
      clear++
    } else {
      for(const [a,b] of [[x-Math.abs(rx),Math.min(...X)],[x+Math.abs(rx),Math.max(...X)],
        [z-rz,Math.min(...Z)],[z+rz,Math.max(...Z)]])
        assert.ok(Math.abs(a-b)<.0001,'apron must meet the brick at '+h.seed)
      chimneys++
    }
    for(const e of design(h).elevations) for(const [j,floor] of e.floors.entries()) {
      const row=data[(slot+5+j)*4+e.side]
      assert.equal(row&15,floor.openings.length)
      for(const [i,o] of floor.openings.entries()) {
        const at=((row>>4)+i)*4
        assert.deepEqual([...data.slice(at,at+4)],[o.l,o.b,o.r,o.t].map(Math.fround))
      }
    }
  }
  assert.ok(chimneys>20&&clear>4)
  map.dispose()
})

test('standalone shader needs no city records and retains physical surface shading',()=>{
  const ctx=context(true)
  ctx.city.buildings.length=0
  const sys=homeMaterial(ctx)
  const {fragmentShader,uniforms}=compile(sys.material)
  assert.doesNotMatch(fragmentShader,/#define HOUSE_LOTS/)
  assert.ok(!uniforms.hLots)
  assert.ok(fragmentShader.includes('homeSash('))
  assert.ok(fragmentShader.includes('textureGrad(hRubble'))
  sys.dispose()
})

test('filtered weather layers retain downhill streaks and the debris layer retains oxide chips',async()=>{
  const size=sheets.relief.size
  const width=128
  for(let layer=9;layer<=11;layer++){
    const data=await sharp('public/homeshader/relief.webp')
      .extract({left:layer%3*size,top:Math.floor(layer/3)*size,width:size,height:size})
      .resize(width).removeAlpha().raw().toBuffer()
    let dx=0,dy=0,oxide=0
    for(let y=1;y<width;y++) for(let x=1;x<width;x++){
      const i=3*(y*width+x)
      dx+=Math.abs(data[i+1]-data[i+1-3])
      dy+=Math.abs(data[i+1]-data[i+1-3*width])
      if(data[i]>data[i+1]+52) oxide++
    }
    if(layer<11) assert.ok(dx>1.5*dy,'runoff should follow the slope')
    else assert.ok(oxide>40,'the grit lost its warm fragments')
  }
})

