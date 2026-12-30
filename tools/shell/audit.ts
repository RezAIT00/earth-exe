/** Run with node --import tsx tools/shell/audit.ts. Uses the live district
 * and assembler, without renderer state, browser startup or another server. */
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { prepareCity } from '../../src/core/city'
import { prepareHomes, homeSites } from '../../src/systems/homes/layout'
import { DetailKit } from '../../src/systems/homes/builder'
import { localAt, type Level } from '../../src/systems/homes/contract'
import { design } from '../../src/systems/shell/design'
import build from '../../src/systems/shell'
import { mean, peak } from './limits'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
prepareHomes(map)
const homes=homeSites(prepareCity(map))
const kit=new DetailKit()
let bays=0,arches=0,guards=0,shades=0,service=0,oriels=0,panels=0
for(const h of homes){
  for(const e of design(h).elevations){
    if(e.screen!==undefined)panels++
    for(const s of e.floors){
      let last=-e.length*.5
      for(const o of s.openings){
        assert.ok(o.l>=last&&o.r<=e.length*.5&&o.r>o.l&&o.t>o.b&&o.b>=s.y&&o.t<=s.top)
        last=o.r
        if(o.bay)bays++
        if(o.arch)arches++
        if(o.guard)guards++
        if(o.shade)shades++
        if(o.kind==='service')service++
        if(o.oriel)oriels++
      }
    }
  }
}
console.log(homes.length,'sites,',bays,'bay windows,',arches,'arches,',guards,'iron guards,',shades,'awnings')
console.log(service,'kitchen doors,',oriels,'side bays,',panels,'trellis/meter panels')
for(const arg of process.argv.filter(a=>a.startsWith('--eye='))){
  const [x,z]=arg.slice(6).split(',').map(Number)
  const nearby=homes.map(h=>{
    const [u,v]=localAt(h,x,z)
    return {h,u,v:v-h.d/2}
  }).filter(p=>p.v>0&&!p.h.garage).sort((a,b)=>Math.hypot(a.u,a.v)-Math.hypot(b.u,b.v))
  for(const {h,u,v} of nearby.slice(0,3)){
    const a=design(h)
    console.log(arg,h.seed,h.street,a.streetNumber,h.w.toFixed(1),h.wall,h.floors,a.prairie,
      a.detail,a.age.toFixed(2),'from',u.toFixed(1),v.toFixed(1))
  }
}
const total=[0,0,0]
for(const garage of [false,true]) {
  const sites=homes.filter(h=>h.garage===garage)
  for(let i=0;i<=2;i++){
    kit.level=i as Level
    const start=performance.now()
    const counts:number[]=[]
    for(const h of sites){
      kit.count=kit.used=0
      kit.start(h)
      build(kit,h)
      counts.push(kit.used/3)
      if(process.argv.includes('--large') && kit.used>3*peak[kit.level]){
        const s=design(h)
        console.log('high',i,h.seed,h.floors,h.w.toFixed(1),h.d.toFixed(1),s.detail,
          s.elevations.map(e=>e.floors[0].openings.length).join('/'),counts.at(-1),
          h.wall,s.elevations[0].floors.map(f=>f.openings.filter(o=>o.guard).length).join('/'))
      }
    }
    const elapsed=performance.now()-start
    counts.sort((a,b)=>a-b)
    const percentile=(p:number)=>counts[Math.floor((counts.length-1)*p)]
    const sum=counts.reduce((a,b)=>a+b,0)
    total[i]+=sum
    console.log(garage?'garages':'houses','level',i,JSON.stringify({
      count:sites.length,min:counts[0],median:percentile(.5),p90:percentile(.90),
      p99:percentile(.99),max:counts.at(-1),avg:Math.round(sum/counts.length),sum,elapsedMs:Math.round(elapsed)
    }))
  }
}
console.log('total by layer',total,'mean per site',total.map(n=>(n/homes.length).toFixed(2)),'target means',mean)
const byStreet=homes.filter(h=>!h.garage&&h.front>7&&h.front<19&&h.w>7&&h.w<14)
  .sort((a,b)=>a.x*a.x+a.z*a.z-b.x*b.x-b.z*b.z)
for(const h of [...byStreet.slice(0,3),...byStreet.filter(h=>design(h).elevations[0].floors[0].openings.some(o=>o.bay)).slice(0,3),
  ...byStreet.filter(h=>design(h).elevations[0].floors.some(f=>f.openings.some(o=>o.shade))).slice(0,3)]){
  const reach=h.d*.5+h.front+1.1
  console.log(h.b.id,h.street,h.wall,h.floors,h.seed,'street',
    [h.x+Math.sin(h.yaw)*reach,h.z+Math.cos(h.yaw)*reach,h.x,h.z].map(v=>v.toFixed(2)).join(','))
}
