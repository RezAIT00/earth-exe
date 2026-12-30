/** Find nearby elevations and report the largest visible gaps. */
import { readFileSync } from 'node:fs'
import { prepareCity } from '../../src/core/city'
import { prepareHomes, homeSites } from '../../src/systems/homes/layout'
import { localAt } from '../../src/systems/homes/contract'
import { design } from '../../src/systems/shell/design'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
prepareHomes(map)
const city=prepareCity(map),homes=homeSites(city)
for(const arg of process.argv.slice(2)){
  const [x,z,limit=6]=arg.split(',').map(Number)
  const list=homes.map(h=>{
    const [a,b]=localAt(h,x,z)
    const dx=Math.abs(a)-h.w/2,dz=Math.abs(b)-h.d/2
    const side=dx>dz?(a>0?1:3):(b>0?0:2)
    return {h,d:Math.hypot(Math.max(dx,0),Math.max(dz,0)),side}
  }).sort((a,b)=>a.d-b.d)
  for(const {h,side} of list.slice(0,limit)){
    const info=design(h)
    console.log(h.seed,h.garage?'garage':h.street,h.x.toFixed(1),h.z.toFixed(1),
      'wall',h.wall,'side',side,'w/d',h.w.toFixed(1),h.d.toFixed(1),'margins',h.left.toFixed(1),h.right.toFixed(1),h.drive,
      info.elevations[side].floors.map(f=>f.openings.map(o=>o.kind==='window'?
        o.count+(o.oriel?'P':o.shutters?'S':''):'D').join('-')).join('/'),
      info.prairie,info.belt,info.detail)
  }
}
for(const garage of [false,true]){
  for(const side of [1,2,3]) {
    let exposed=0,blank=0,glazing=0,area=0,groups=0,widest=0,doors=0
    for(const h of homes) {
      if(h.garage!==garage)continue
      const e=design(h).elevations[side]
      for(const s of e.floors){
        exposed++
        if(!s.openings.length)blank++
        let cursor=-e.length*.5
        area+=e.length*(s.top-s.y)
        for(const o of s.openings){
          widest=Math.max(widest,o.l-cursor)
          cursor=o.r
          if(o.kind==='window'){
            glazing+=(o.r-o.l)*(o.t-o.b)
            groups++
          }else doors++
        }
        widest=Math.max(widest,e.length*.5-cursor)
      }
    }
    console.log(garage?'garage':'house','side',side,'rows',exposed,'blank',blank,
      'openings',groups,'glazing %',(glazing*100/area).toFixed(2),'widest gap',widest.toFixed(2),'doors',doors)
  }
}
