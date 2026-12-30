import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import { test } from 'node:test'
import { prepareCity } from '../../src/core/city'
import { prepareHomes, homeSites } from '../../src/systems/homes/layout'
import { DetailKit } from '../../src/systems/homes/builder'
import { Finish as F, type Home, type Level } from '../../src/systems/homes/contract'
import { design } from '../../src/systems/shell/design'
import build from '../../src/systems/shell'
import { mean, peak } from '../../tools/shell/limits'

const map=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
prepareHomes(map)
const sites=homeSites(prepareCity(map))
const kit=new DetailKit()
function shell(h:Home,level:Level) {
  kit.level=level
  kit.start(h)
  build(kit,h)
  return kit.build()
}

test('district openings clear corners, paths, porch and each other',()=>{
  assert.ok(sites.length>1000)
  let bays=0
  for(const h of sites){
    const schedule=design(h)
    assert.match(schedule.streetNumber,/^\d{1,5}$/)
    assert.equal(schedule.elevations.length,4)
    for(const e of schedule.elevations) {
      assert.equal(e.floors.length,h.floors)
      for(const s of e.floors) {
        let next=-e.length*.5
        for(const o of s.openings) {
          assert.ok(o.l>=next&&o.r<=e.length*.5&&o.r>o.l&&o.t>o.b&&o.b>=s.y&&o.t<=s.top)
          next=o.r
          if(!o.bay)continue
          ++bays
          const room=Math.max(.94,h.porchWidth*.5+.21)
          assert.ok(o.r<=h.doorX-room||o.l>=h.doorX+room)
          assert.equal(e.side,0)
          assert.equal(s.y,h.foundation)
        }
      }
    }
    const openings=schedule.elevations[0].floors[0].openings
    if(h.garage){
      assert.ok(openings.length>0 && openings.every(o=>o.kind==='garage'))
    }else{
      const door=openings.find(o=>o.kind==='entry')!
      assert.ok(Math.abs(door.l-h.doorX+.56)<1e-6)
      assert.ok(Math.abs(door.r-h.doorX-.56)<1e-6)
      assert.equal(door.b,h.foundation)
      assert.equal(door.t,h.foundation+2.18)
    }
  }
  assert.ok(bays>50)
})

test('all shell layers stay in budget and emit finite, nondegenerate triangles in their own section',()=>{
  const totals=[0,0,0]
  for(const h of sites)for(const level of [0,1,2] as const) {
    const geometry=shell(h,level)
    const pos=geometry.getAttribute('position').array
    const uv=geometry.getAttribute('uv').array
    const sections=geometry.getAttribute('partIndex').array
    const finish=geometry.getAttribute('finish').array
    const faces=geometry.getIndex()!.array
    const label='seed '+h.seed+' level '+level
    assert.ok(faces.length>0 && faces.length%3===0,label)
    totals[level]+=faces.length/3
    assert.ok(faces.length/3<=peak[level],label+' exceeds budget at '+faces.length/3+' triangles')
    assert.ok(Number.isFinite(geometry.boundingSphere?.radius),label)
    for(let i=0;i<sections.length;i++) {
      const y=pos[i*3+1]
      if(!Number.isFinite(pos[i*3]+y+pos[i*3+2]+uv[i*2]+uv[i*2+1]))assert.fail(label+' invalid vertex '+i)
      if(y<.12999 || y>h.eave+.00001)assert.fail(label+' y '+y+' outside wall')
      const m=finish[i]
      if((m===F.Glass||m===F.Frosted||m===F.Vent||m===F.Shutter)&&
        (uv[2*i]<0||uv[2*i]>1||uv[2*i+1]<0||uv[2*i+1]>1))assert.fail(label+' invalid motif UV')
    }
    for(let i=0;i<faces.length;i+=3){
      const a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3
      if(a>=pos.length||b>=pos.length||c>=pos.length)assert.fail(label+' invalid index')
      const lx=pos[b]-pos[a],ly=pos[b+1]-pos[a+1],lz=pos[b+2]-pos[a+2]
      const rx=pos[c]-pos[a],ry=pos[c+1]-pos[a+1],rz=pos[c+2]-pos[a+2]
      const ux=ly*rz-lz*ry,uy=lz*rx-lx*rz,uz=lx*ry-ly*rx
      if(ux*ux+uy*uy+uz*uz<1e-18)assert.fail(label+' degenerate triangle '+i/3)
      if(sections[a/3]!==sections[b/3]||sections[b/3]!==sections[c/3])assert.fail(label+' mixed section')
      for(let s=0;s<h.b.sections.length-1;s++) {
        const y=h.b.sections[s].y1
        const low=Math.min(pos[a+1],pos[b+1],pos[c+1])
        const high=Math.max(pos[a+1],pos[b+1],pos[c+1])
        if(low<y-.00001 && high>y+.00001)assert.fail(label+' bridges two floors at y '+y)
      }
    }
    geometry.dispose()
  }
  totals.forEach((total,level)=>assert.ok(total/sites.length<=mean[level],
    'mean layer '+level+' cost '+(total/sites.length).toFixed(2)))
})

test('side and rear elevations have glazing even before trim streams in',()=>{
  let projections=0,recesses=0
  for(const site of sites){
    const h={...site,x:0,z:0,yaw:0}
    const geometry=shell(h,0)
    const pos=geometry.getAttribute('position')
    const finish=geometry.getAttribute('finish')
    const owner=geometry.getAttribute('partIndex')
    // All base panels are quads. Index the glass by its true projected centre.
    const panes:number[][]=[]
    for(let i=0;i<pos.count;i+=4){
      if(finish.getX(i)!==F.Glass && finish.getX(i)!==F.Frosted)continue
      const x=(pos.getX(i)+pos.getX(i+2))*.5,y=(pos.getY(i)+pos.getY(i+2))*.5,z=(pos.getZ(i)+pos.getZ(i+2))*.5
      panes.push([x,y,z])
      const section=h.b.sections.find(s=>s.y0<=y && s.y1>=y)
      assert.equal(owner.getX(i),section?.id)
    }
    for(const e of design(h).elevations.slice(1)){
      const offset=(e.side===2?h.d:h.w)*.5
      for(const s of e.floors){
        assert.ok(s.openings.some(o=>o.kind==='window'),h.seed+' blank wall '+e.side)
        let previous=-e.length/2
        for(const o of s.openings){
          assert.ok(o.l-previous<5.3,h.seed+' blank span')
          previous=o.r
          if(o.kind==='service'){
            ++recesses
            assert.equal(e.side,2)
            assert.equal(s.y,h.foundation)
          }
          if(o.kind!=='window')continue
          if(o.oriel){
            ++projections
            assert.ok(e.side===1||e.side===3)
            assert.ok(o.oriel+.137<e.clearance)
            if(s.y===h.foundation){
              assert.ok(o.oriel+.137<.28)
              assert.notEqual(e.side===1?1:-1,h.drive)
            }
          }
          const u=(o.r+o.l)*.5,v=(o.t+o.b)*.5,d=offset+(o.oriel??0)-.088
          const [a,b]=e.side===1?[d,-u]:e.side===2?[-u,-d]:[-d,u]
          assert.ok(panes.some(([x,y,z])=>Math.abs(a-x)+Math.abs(v-y)+Math.abs(b-z)<.00002),
            h.seed+' missing elevation glass '+[a,v,b].join(','))
        }
        assert.ok(e.length/2-previous<5.3,h.seed+' blank end panel')
      }
    }
    geometry.dispose()
  }
  assert.ok(projections>500&&recesses>1000)
})

test('recessed back stairs keep every tread inside the footprint and below the back door',()=>{
  for(const site of sites.filter((h,i)=>!h.garage&&i%11===0)){
    const h={...site,x:0,z:0,yaw:0}
    const door=design(h).elevations[2].floors[0].openings.find(o=>o.kind==='service')
    if(!door)continue
    const geometry=shell(h,1)
    const pos=geometry.getAttribute('position')
    const normal=geometry.getAttribute('normal')
    const index=geometry.getIndex()!
    let last=.162,steps=0
    for(let j=0;j<index.count;j+=3){
      const i=index.getX(j)
      if(index.getX(j+1)!==i+1 || index.getX(j+2)!==i+2)continue
      if(normal.getY(i)<.99||pos.getY(i)>h.foundation+.0001)continue
      if(Math.abs(pos.getX(i)+door.l)>.0001||Math.abs(pos.getX(i+1)+door.r)>.0001)continue
      if(pos.getZ(i)>0)continue
      assert.ok(pos.getZ(i)>=-h.d/2-.0001&&pos.getZ(i+2)>pos.getZ(i))
      const rise=pos.getY(i)-last
      assert.ok(rise>0&&rise<=.1801)
      last=pos.getY(i)
      steps++
    }
    assert.ok(steps>=2&&Math.abs(last-h.foundation)<.0001,h.seed+' incomplete steps')
    geometry.dispose()
  }
})

test('architectural variants use the correct elevation and clear their floor lines',()=>{
  let arches=0,guards=0,shades=0
  for(const h of sites)for(const e of design(h).elevations)for(const s of e.floors){
    for(const o of s.openings){
      if(!o.arch&&!o.guard&&!o.shade)continue
      assert.equal(e.side,0)
      assert.equal(o.kind,'window')
      assert.equal(Number(!!o.guard)+Number(!!o.arch)+Number(!!o.shade)+Number(o.bay),1)
      if(o.arch){
        ++arches
        assert.ok(Math.abs(o.r+o.l-2*h.doorX)<1e-6)
        assert.equal(s.top,h.eave)
        assert.ok(o.t+.153<h.eave-.15)
      }
      if(o.guard){
        ++guards
        assert.ok(s.y>h.foundation && o.b-.14>s.y && o.b+.76<o.t)
      }
      if(o.shade){
        ++shades
        assert.ok(o.t+.25<s.top && h.front>5)
        assert.ok(s.y>h.foundation || Math.abs((o.l+o.r)/2-h.doorX)>(h.porchWidth+o.r-o.l)/2+.47)
      }
    }
  }
  assert.ok(arches>0 && guards>0 && shades>0)
})

test('the street wall is cut around physical recessed glass and entries',()=>{
  for(const site of sites.filter((_,i)=>i%41===0)){
    const h={...site,x:0,z:0,yaw:0}
    const geometry=shell(h,0)
    const pos=geometry.getAttribute('position')
    for(const s of design(h).elevations[0].floors)for(const o of s.openings){
      const x=(o.l+o.r)*.5,y=(o.b+o.t)*.5
      let found=false
      for(let i=0;i<pos.count;i+=4){
        if(pos.getX(i)>x+1e-5 || pos.getX(i+1)<x-1e-5 || pos.getY(i)>y || pos.getY(i+2)<y)continue
        const depth=h.d*.5-pos.getZ(i)
        assert.ok(depth>.08,'cladding obscures an opening on '+h.seed)
        if(depth<.11)found=true
      }
      assert.ok(found)
    }
    geometry.dispose()
  }
})

test('streaming the layers out of order reproduces geometry byte for byte',()=>{
  for(const site of sites.filter((_,i)=>i%131===0)) {
    const a={...site},b={...site}
    const early=shell(a,2)
    const far=shell(b,0)
    shell(b,1).dispose()
    const late=shell(b,2)
    const farAgain=shell(a,0)
    for(const [first,second] of [[early,late],[far,farAgain]]){
      assert.deepEqual(first.index?.array,second.index?.array)
      for(const name of Object.keys(first.attributes)){
        assert.deepEqual(first.getAttribute(name).array,second.getAttribute(name).array)
      }
      first.dispose();second.dispose()
    }
  }
})
