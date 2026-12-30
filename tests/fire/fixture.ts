import * as THREE from 'three'
import type { Building, Context, Frame, Hit, Section } from '../../src/core/types'
import create from '../../src/systems/fire'

export const impact: Hit = {type:'meteor', x:0,y:0,z:0,radius:210,energy:2.42,seed:17891}

export function fixture(low = false) {
  const section: Section = {id:0,buildingId:0,index:0,y0:0,y1:13,matrix:new THREE.Matrix4(),
    integrity:1,heat:0,phase:'intact'}
  const building: Building = {id:0,x:0,z:0,w:32,d:22,yaw:0,height:13,style:1,
    outline:[[-16, -11],[16,-11],[16,11],[-16,11]],seed:119,sections:[section],
    integrity:1,collapsed:false}
  const root = new THREE.Group(), scene = new THREE.Scene()
  scene.add(root)
  const camera = new THREE.PerspectiveCamera(48,16/9,.15,14000)
  const aim = (x: number,y: number,z: number,lookY: number,lookX = 0,lookZ = 0) => {
    camera.position.set(x,y,z)
    camera.lookAt(lookX,lookY,lookZ)
    camera.updateMatrixWorld()
  }
  aim(88,171,392,52)
  const frame: Frame = {
    dt:1/60, time:0, realDt:1/60, realTime:0, paused:false, speed:1, mode:'orbit',
    disasters:[],daylight:1,wind:new THREE.Vector2(6,-2),sun:new THREE.Vector3(-.56,.52,.65).normalize(),
    shake:0,reducedMotion:false,muted:false,volume:1,
  }
  function forbidden() { throw new Error('fire must be a passive consumer of events') }
  const ctx: Context = {
    root,scene,camera,frame,tier:low ? 'low' : 'high',mobile:false,
    renderer: {} as THREE.WebGLRenderer, canvas: {} as HTMLCanvasElement,
    city:{sections:[section],buildings:[building],waterAt:()=>false,map:{} as Context['city']['map'],
      nearby:()=>[building],at:()=>building},
    waterHeight:()=>-1.8, emit:forbidden, hit:forbidden, shake:forbidden,
  }
  const system = create(ctx)
  const meshes = root.children as THREE.Mesh<THREE.InstancedBufferGeometry,THREE.ShaderMaterial>[]
  const [puffs,fronts] = meshes
  const event = system.onEvent!
  function step(frames = 1, dt = 1/60) {
    frame.dt = dt
    frame.paused = !dt
    for (let i = 0; i < frames; i++) {
      frame.time += dt
      frame.realTime += frame.realDt
      system.update!(frame)
    }
  }
  return {root,camera,ctx,building,section,frame,puffs,fronts,meshes,event,step,aim,dispose:system.dispose}
}
