// Export actual instance buffers and shaders for browser-free GL inspection.
import { mkdirSync, writeFileSync } from 'node:fs'
import { ShaderChunk } from 'three'
import type { InterleavedBufferAttribute } from 'three'
import { fixture, impact } from '../../tests/fire/fixture'

const low = process.argv.includes('--low')
const {puffs,meshes,camera,aim,section,building,event,step,dispose} = fixture(low)
const dir = low ? 'artifacts/fire/low' : 'artifacts/fire'
mkdirSync(dir,{recursive:true})
writeFileSync(dir+'/flow.bin',puffs.material.uniforms.turbulence.value.image.data)
const expand = (code: string) => code.replace(/#include <(\w+)>/g,
  (_,key: keyof typeof ShaderChunk) => ShaderChunk[key])
const materials = meshes.map(m => ({
  positions: Array.from(m.geometry.getAttribute('position').array),
  indices: Array.from(m.geometry.index!.array),
  vs: expand(m.material.vertexShader),
  fs: expand(m.material.fragmentShader),
}))
const tone = ShaderChunk.tonemapping_pars_fragment+ShaderChunk.colorspace_pars_fragment
function snapshot(name: string) {
  const buffers = meshes.map(m => {
    const buffer = (m.geometry.getAttribute('centerRadius') as InterleavedBufferAttribute).data
    return Array.from(buffer.array.slice(0,m.geometry.instanceCount*buffer.stride))
  })
  return {name,buffers,view:camera.matrixWorldInverse.elements.slice(),proj:camera.projectionMatrix.elements.slice()}
}
function reset() {
  event({kind:'ui',action:'reset'})
  section.heat = 0
}
const shots: ReturnType<typeof snapshot>[] = []
aim(80,126,325,53)
event({kind:'hit',hit:impact})
let prev = 0
for (const n of [10,27,58,101,156,257]) {
  step(n-prev)
  shots.push(snapshot('impact-'+n))
  prev = n
}
reset()
aim(17,2,146,39)
event({kind:'hit',hit:impact})
step(42)
shots.push(snapshot('street'))
reset()
aim(135,504,182,40)
event({kind:'hit',hit:impact})
step(37)
shots.push(snapshot('pressure'))
reset()
aim(18,15,38,11)
event({kind:'settle',x:0,y:.1,z:0,b:building,s:section,force:1.31,seed:3951})
step(58)
shots.push(snapshot('dust'))
reset()
aim(9,6,18,4.8)
event({kind:'vehicle',x:0,y:.4,z:0,force:1.34,seed:1286})
step(37)
shots.push(snapshot('vehicle'))
reset()
section.heat = .98
aim(24,17,56,20)
step(306)
shots.push(snapshot('building'))
writeFileSync(dir+'/batches.json',JSON.stringify({materials,tone,shots}))
dispose()
