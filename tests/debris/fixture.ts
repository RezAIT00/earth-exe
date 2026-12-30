import { Group, Matrix4, PerspectiveCamera, Scene, Vector2, Vector3 } from 'three'
import type { InstancedMesh } from 'three'
import { prepareCity } from '../../src/core/city'
import type { Context, Frame, SimEvent, Tier, XZ } from '../../src/core/types'
import create from '../../src/systems/debris'

export function setup(tier: Tier = 'high', reverse = false, rows=1) {
  const shape: XZ[] = [[-14,-8],[12,-8],[12,1],[3,1],[3,8],[-14,8],[-14,-8]]
  const city = prepareCity({
    id:'test', name:'test', country:'', lat:0, lon:0, radius:500, attribution:'',
    buildings:Array.from({length:rows**2},(_,i)=>{
      const x=(i%rows-Math.floor(rows/2))*29, z=(Math.floor(i/rows)-Math.floor(rows/2))*19
      const outline:XZ[]=shape.map(([a,b])=>[a+x,b+z])
      return {outline:reverse ? outline.reverse() : outline,height:48}
    }),
    roads:[{width:9,path:[[45,-100],[45,100]],kind:'primary'}],
    areas:[{kind:'water',outline:[[120,-100],[240,-100],[240,100],[120,100]]}],
  })
  const frame = {
    dt:1/60, paused:false, time:0, wind:new Vector2(6,-2), disasters:[], reducedMotion:false,
  } as unknown as Frame
  const ctx = {
    root:new Group(), scene:new Scene(), camera:new PerspectiveCamera(), city, frame, tier, mobile:false,
    waterHeight:() => -1.8,
    hit() { throw new Error('debris requested damage') },
    emit() { throw new Error('debris echoed an event') },
  } as unknown as Context
  ctx.camera.position.set(10,26,53)
  const b = city.buildings[0], s = b.sections[1]
  b.style = 0
  const system = create(ctx)
  const group = ctx.root.getObjectByName('Debris')!
  const mesh = (k: string) => group.getObjectByName('debris/'+k) as InstancedMesh
  const matrix = (k: string, i = 0) => {
    const m = new Matrix4()
    mesh(k).getMatrixAt(i,m)
    return m
  }
  const pos = (k: string, i=0) => new Vector3().setFromMatrixPosition(matrix(k,i))
  const event = (kind: 'glass'|'break'|'settle', seed=98636): SimEvent =>
    ({kind, b,s,x:0,y:kind==='settle' ? .12 : 18,z:-8,force:1.2,seed})
  const send = (event: SimEvent) => system.onEvent!(event)
  const draw = () => system.update!(frame)
  const advance = (ticks: number) => {
    for (let i=0; i<ticks; i++) {
      frame.time += frame.dt
      system.step!(frame.dt)
      draw()
    }
  }
  return {ctx, b, s, send, draw, advance, system, group, mesh, matrix, pos, event}
}
