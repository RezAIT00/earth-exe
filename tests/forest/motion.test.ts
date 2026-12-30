import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {readFileSync} from 'node:fs'
import {Group,Mesh,PerspectiveCamera,Quaternion,Texture,Vector2,Vector3} from 'three'
import {PropGrid} from '../../src/core/props'
import type {Context} from '../../src/core/types'
import {avenues} from '../../src/systems/meadow'
import {readLibrary} from '../../src/systems/meadow/atlas'
import {woodland} from '../../src/systems/forest'
import {fallenBodies} from '../../src/systems/forest/fallen'
import type {Site} from '../../src/systems/streets/layout'

const bytes=(file:string)=>Uint8Array.from(readFileSync('public/'+file)).buffer

test('a resting tree follows the scanned trunk across cell boundaries and can be removed independently',()=>{
  const grid=new PropGrid(),q=new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-Math.PI*.427)
  const lamp=grid.put(13,0,0,.6,.6,4,()=>true)
  for(let species=0;species<6;species++){
    const bodies=fallenBodies(grid,species,new Vector3(10,.22,0),q,12,14)
    assert.ok(bodies.length>=4)
    for(const b of bodies){
      assert.ok(b.top>b.bottom)
      assert.ok(grid.at(b.x,b.z).includes(b))
      assert.ok(b.outline.every(([x,z])=>grid.at(x,z).includes(b)))
    }
    assert.ok(bodies.at(-1)!.top>bodies[0].top)
    assert.ok(bodies.at(-1)!.x>15)
    for(const b of bodies)grid.remove(b)
    assert.deepEqual(grid.at(12,0),[lamp])
    assert.deepEqual(grid.at(11,0),[lamp])
  }
})

test('a street tree keeps its orientation through fall, ground changes, a second strike and replay reset',()=>{
  const root=new Group(),street=new Group(),props=new PropGrid()
  const tree:Site={kind:'tree',x:5,z:6,yaw:1.3,width:1,height:1,seed:861,park:false,phase:0,street:'Lake',curbYaw:0}
  const camera=new PerspectiveCamera(64,1.7,.15,5000)
  camera.position.set(6,1.7,12);camera.lookAt(5,4,6)
  street.name='streets';street.userData.sites=[tree];root.add(street)
  let active=true
  const post=props.put(5,6,tree.yaw,.4,.4,6,()=>active)
  const frame={mode:'street',time:0,wind:new Vector2(),disasters:[],daylight:1}
  const ctx={root,camera,props,frame,tier:'high',mobile:false} as unknown as Context
  const specimens=readLibrary(bytes('wood/specimens.bin'))
  const bank=avenues(ctx,{specimens,textures:Array.from({length:6},()=>new Texture()),
    dispose(){for(const s of specimens.values())s.dispose()}})
  const field=woodland(ctx,{width:256,images:Array.from({length:4},()=>new Texture()),
    tips:bytes('forest/branchlets.bin'),dispose(){}},bank.timber)
  const draw=(time:number)=>{ctx.frame.time=time;field.update!(ctx.frame)}
  const strike=()=>field.onEvent!({kind:'hit',hit:{type:'meteor',x:5,y:1,z:6,radius:30,energy:1,seed:5}})
  draw(0)
  const survey=root.getObjectByName('Woodland / crown survey') as Mesh
  const attr=(s:string)=>survey.geometry.getAttribute(s)
  const spin=attr('orientation'),state=attr('state'),stem=attr('stem')
  const upright=spin.array.slice()
  const shade=()=>{
    const dots:{x:number;z:number;r:number;channel:number;gain:number}[]=[]
    ctx.treeField!.groundShade!(-32,-32,64,(x,z,r,channel,gain=1)=>dots.push({x,z,r,channel,gain}))
    return dots
  }
  const original=shade()
  assert.equal(original.length,2)
  assert.ok(original.some(p=>p.x===tree.x&&p.z===tree.z&&p.channel===1&&p.r>3))
  assert.ok(ctx.treeField!.blocked!(tree.x,.41,tree.z,.6))
  assert.ok(!ctx.treeField!.blocked!(3,1.6,45,.6))
  assert.ok(!ctx.treeField!.blocked!(3,-Infinity,15,1))
  let bottom=.17
  active=false
  assert.ok(ctx.treeField!.move!(tree,.51,2,(out,time)=>{
    out.makeRotationZ(-Math.min(1.25,time)).setPosition(5+Math.min(time,2),bottom,6)
  }))
  strike();draw(.3)
  assert.notDeepEqual(spin.array,upright)
  assert.equal(state.getX(0),1)
  assert.equal(state.getY(0),Math.fround(.51))
  assert.ok(Math.abs(stem.getX(0)-5.3)<.0001)
  draw(2.1)
  const count=props.at(7,6).length
  assert.ok(count>1)
  const after=shade()
  assert.ok(after.some(p=>p.x>11&&p.channel===1&&p.gain<.4))
  assert.ok(after.filter(p=>p.channel===2).length>4)
  const pose=spin.array.slice()
  draw(4)
  assert.deepEqual(pose,spin.array)
  bottom=.8
  strike();draw(5)
  assert.equal(props.at(7,6).length,count)
  assert.ok(state.getZ(0)>.7)
  ctx.treeField!.remove!(tree)
  strike();draw(6)
  assert.deepEqual(props.at(7,6),[post])
  assert.equal(state.getX(0),0)
  assert.deepEqual(shade(),[])
  assert.ok(state.array.every(Number.isFinite))
  active=true
  field.onEvent!({kind:'ui',action:'reset'})
  draw(0)
  assert.deepEqual(spin.array,upright)
  assert.deepEqual(shade(),original)
  assert.equal(stem.getX(0),5)
  assert.equal(state.getX(0),1)
  assert.equal(state.getY(0),0)
  field.dispose();bank.dispose()
  assert.deepEqual(root.children,[street])
})
