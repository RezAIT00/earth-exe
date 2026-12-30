import {test} from 'node:test'
import {strict as assert} from 'node:assert'
import {PerspectiveCamera} from 'three'
import {prepareCity} from '../../src/core/city'
import {PropGrid} from '../../src/core/props'
import type {Context} from '../../src/core/types'
import walk from '../../src/systems/walk'

function crossLip(height:number,sprint:boolean,hz:number,release=false){
  const camera=new PerspectiveCamera(48,1.6,.15,2500)
  const win=new EventTarget(),doc=Object.assign(new EventTarget(),{defaultView:win})
  const canvas=Object.assign(new EventTarget(),{style:{},ownerDocument:doc})
  const city=prepareCity({id:'test',name:'T',country:'',attribution:'',lat:0,lon:0,
    radius:300,areas:[],buildings:[],roads:[]})
  const dt=1/hz
  const frame={mode:'street',time:0,realDt:dt,reducedMotion:true,shake:0,paused:false}
  const ctx={city,canvas,props:new PropGrid(),camera,frame,waterHeight:()=>-2,
    groundDamage:(x:number,z:number)=>z< -1?height:0} as unknown as Context
  const player=walk(ctx)
  const key=(code:string,down=true)=>win.dispatchEvent(Object.assign(new Event(down?'keydown':'keyup'),{code}))
  player.enter(0,0,0,-15)
  key('KeyW')
  if(sprint)key('ShiftLeft')
  let top=0
  for(let i=0;i<hz*2;i++){
    frame.time+=dt
    player.step(dt);player.update(ctx.frame)
    top=Math.max(top,camera.position.y-1.67)
    if(release&&i===Math.round(hz*.34))key('KeyW',false)
  }
  const name={z:camera.position.z,y:camera.position.y-1.67,grounded:player.grounded(),top}
  player.dispose()
  return name
}
test('a runner and a walker can step up fractured asphalt without repeatedly snapping to the lower side',()=>{
  for(const hz of [30,60,120])for(const sprint of [false,true])for(const rise of [.17,.25,.46,1.2]){
    const result=crossLip(rise,sprint,hz)
    assert.ok(result.z< -3&&result.grounded&&Math.abs(result.y-rise)<.001,JSON.stringify({hz,sprint,rise,result}))
    assert.ok(result.top<=rise+.005)
  }
})
test('stopping on a taller slope returns the player to stable ground',()=>{
  const r=crossLip(3,true,60,true)
  assert.ok(r.z>=-1&&r.grounded&&r.top>.1&&Math.abs(r.y)<.01,JSON.stringify(r))
})
