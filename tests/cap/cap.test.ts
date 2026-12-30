import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { prepareCity } from '../../src/core/city'
import type { MapData } from '../../src/core/types'
import { DetailKit } from '../../src/systems/homes/builder'
import { Finish as F, localAt, type Home, type Level } from '../../src/systems/homes/contract'
import { homeSites, prepareHomes } from '../../src/systems/homes/layout'
import build, { surveyRoof } from '../../src/systems/cap'
import { faces } from '../../src/systems/cap/face'
import { slope } from '../../src/systems/cap/courses'
import { profile } from '../../src/systems/cap/cross'

const map:MapData=JSON.parse(readFileSync('public/geo/evanston.json','utf8'))
prepareHomes(map)
const homes=homeSites(prepareCity(map))
const levels:Level[]=[0,1,2]
const kit=new DetailKit()
function assemble(h:Home,level:Level) {
  kit.start(h)
  kit.level=level
  build(kit,h)
  return kit.build()
}

// The support height is the lowest of the planes extended inwards from
// each sloped eave. This works for both constant-pitch and Dutch hips.
function support(sides:ReturnType<typeof faces>,x:number,z:number) {
  let y=Infinity
  for(const f of sides) if(f.sloped) {
    const v=f.dir===0?z:f.dir===1?x:f.dir===2?-z:-x
    y=Math.min(y,f.at(v))
  }
  return y
}

test('Evanston roof planes share the right ridge, cover the footprint and meet the wall',()=>{
  const kit=new DetailKit()
  const roofs=new Set<string>()
  for(const home of homes) {
    const h={...home,yaw:0,x:0,z:0}
    roofs.add(h.roof)
    kit.start(h)
    kit.level=0
    const sides=faces(kit,h)
    const front=sides[0]
    const seams=new Map<string,number>()
    for(const f of sides) {
      if (!f.sloped) continue
      assert.ok(f.pitch>0 && f.run>0 && f.x>=f.end)
      for (const sign of [-1,1]) {
        const top=f.s(f.end*sign,f.stop)
        assert.ok(Math.abs(top[1]-h.ridge)<1e-6)
        if (h.roof==='gable') assert.ok(top[0]===0)
        if (h.roof==='side') assert.ok(top[2]===0)
        const key=top.map(x=>x.toFixed(4)).join(',')
        seams.set(key,(seams.get(key)??0)+1)
      }
      slope(f)
    }
    assert.equal(seams.size,2)
    assert.deepEqual([...seams.values()],h.roof==='hip'?[4,4]:[2,2])
    const mesh=kit.build()
    const a=mesh.attributes.position,n=mesh.attributes.normal
    let area=0
    for(let i=0;i<mesh.index!.count;i+=3) {
      const ids=[0,1,2].map(k=>mesh.index!.getX(i+k))
      const [p,q,t]=ids
      if (mesh.attributes.finish.getX(p)!==F.Roof) continue
      // Include all courses up to the ridge, excluding folded cap strips.
      if (!ids.every(k=>Math.abs(a.getY(k)-support(sides,a.getX(k),a.getZ(k)))<.00001)) continue
      assert.ok(n.getY(p)>.4)
      area+=((a.getZ(q)-a.getZ(p))*(a.getX(t)-a.getX(p))-(a.getX(q)-a.getX(p))*(a.getZ(t)-a.getZ(p)))*.5
    }
    assert.ok(Math.abs(area-4*front.x*front.z)<.0002,h.seed+' roof coverage')
    mesh.dispose()
  }
  assert.deepEqual([...roofs].sort(),['gable','hip','side'])
})

test('cross gables meet both valleys and leave a free service zone opposite',()=>{
  let crossed=0, full=0
  const kit=new DetailKit()
  for(const home of homes) {
    if(home.garage) continue
    const h={...home,x:0,z:0,yaw:0}
    const sides=faces(kit,h), front=sides.find(f=>f.sloped)!
    kit.start(h)
    const free=profile(front,sides[(front.dir+2)%4])
    if (!kit.used) continue
    const g=kit.build()
    const p=g.attributes.position
    // Each cross ridge starts with two triangular pitches in the resident
    // layer, as opposed to the quad pitches and gable glazing of dormers.
    const seam=(i:number)=>p.getY(i)-support(sides,p.getX(i),p.getZ(i))
    if (g.attributes.finish.getX(0)===F.Roof && Math.abs(seam(0))<.0001) {
      crossed++
      assert.ok(seam(1)>.715*(h.ridge-front.lip))
      for(const i of [0,2,4,5]) assert.ok(Math.abs(seam(i))<.0001,'wing valley '+h.seed)
      for(const i of [0,3]) assert.ok(g.attributes.normal.getY(i)>.45)
      if(free && free!=='dormer') {
        full++
        assert.notEqual(h.roof,'hip')
        assert.ok(Math.abs(p.getY(2)-h.ridge)<.0001)
        for(const i of [0,4]) {
          const x=front.dir===0?p.getX(i):-p.getZ(i)
          assert.ok(free*x>0,'reserved half '+h.seed)
        }
      }
    }
    g.dispose()
  }
  assert.ok(crossed>160 && full>50)
})

test('residential silhouettes, rooflights and equipment survive in level zero, garages stay simple',()=>{
  let houses=0,raised=0,lights=0,stacks=0
  for(const home of homes) {
    const h={...home,x:0,z:0,yaw:0}
    const sides=faces(kit,h)
    const g=assemble(h,0)
    const {position:p,normal,finish}=g.attributes
    let wing=false,sky=false,stack=false
    for(let i=0;i<p.count;i++) {
      const mat=finish.getX(i),y=p.getY(i)
      if (mat===F.Roof && y>support(sides,p.getX(i),p.getZ(i))+.7) wing=true
      if (mat===F.Glass && normal.getY(i)>.5) sky=true
      if (mat===F.Brick && y>h.ridge+.35) stack=true
    }
    if(h.garage) {
      assert.ok(!wing&&!stack&&!sky)
      assert.ok(g.index!.count/3<=48)
    } else {
      houses++
      if(wing) raised++
      if(sky) lights++
      if(stack) stacks++
    }
    g.dispose()
  }
  assert.ok(raised/houses>.66 && raised/houses<.94)
  assert.ok(lights/houses>.19 && stacks/houses>.7)
  console.log({houses,raised,lights,stacks})
})

test('survey keeps the resident dormer pitches, cross ridges and chimney heights within budget',()=>{
  let cost=0,count=0,profiles=0,stacks=0
  for(const h of homes) {
    kit.start(h)
    kit.level=0
    surveyRoof(faces(kit,h))
    if(h.garage) {
      assert.equal(kit.used,0)
      continue
    }
    count++
    cost+=kit.used/3
    if(!kit.used) continue
    assert.ok(kit.used/3<=18)
    const survey=kit.build(),resident=assemble(h,0)
    const {position:p,finish,partIndex}=survey.attributes
    const q=resident.attributes.position
    const cap=h.b.sections.at(-1)!.id
    let wing=false,stack=false
    for(let i=0;i<p.count;i++) {
      assert.equal(partIndex.getX(i),cap)
      const mat=finish.getX(i)
      if (mat===F.Roof) wing=true
      else if(mat===F.Concrete) stack=true
      else continue
      let present=false
      for(let j=0;j<q.count;j++) {
        if(resident.attributes.finish.getX(j)!==mat || p.getY(i)!==q.getY(j)) continue
        // Survey chimneys fold the thin overhanging coping into the stack.
        const tolerance=mat===F.Concrete?.135:.00001
        if(Math.hypot(q.getX(j)-p.getX(i),q.getZ(j)-p.getZ(i))<tolerance) {
          present=true
          break
        }
      }
      assert.ok(present,'survey roof changed position on '+h.seed)
    }
    if(wing) profiles++
    if(stack) stacks++
    survey.dispose()
    resident.dispose()
  }
  assert.ok(profiles/count>.66 && stacks/count>.26)
  assert.ok(cost/count<=12)
  console.log({profiles,stacks,surveyTriangles:cost,mean:cost/count})
})

test('each streamed layer is independent of the previous lot and draw order',()=>{
  for (const h of homes.filter((_,i)=>i%111===0)) {
    const first=levels.map(level=>assemble(h,level))
    for(const level of [2,0,1] as const) {
      const other=assemble(h,level)
      for(const key of ['position','normal','uv','color','finish','partIndex'])
        assert.deepEqual(first[level].attributes[key].array,other.attributes[key].array)
      assert.deepEqual(first[level].index!.array,other.index!.array)
      first[level].dispose()
      other.dispose()
    }
  }
})

test('only drainage crosses a floor joint and its segments belong to their own story',()=>{
  const seen=new Set<number>()
  for(const h of homes.filter(h=>h.floors>1 && Math.min(h.left,h.right,h.front)>1).slice(0,300)) {
    const g=assemble(h,1)
    const {position:p,partIndex:id}=g.attributes
    const down=new Set<number>()
    const cap=h.b.sections.at(-1)!.id
    for(let i=0;i<p.count;i++) {
      const y=p.getY(i)
      if(y>h.eave+.03) assert.equal(id.getX(i),cap)
      if (y>=h.eave-.31) continue
      const [x,z]=localAt(h,p.getX(i),p.getZ(i))
      assert.ok(Math.abs(x)>h.w*.5 || Math.abs(z)>h.d*.5)
      const section=h.b.sections.find(s=>s.id===id.getX(i))!
      assert.ok(section && y>=section.y0-.002 && y<=section.y1+.002)
      down.add(section.id)
    }
    assert.equal(down.size,h.b.sections.length)
    seen.add(h.floors)
    g.dispose()
  }
  assert.ok(seen.has(2) && seen.has(3))
})

test('all district lots are finite, use the shared material codes and fit additive budgets',()=>{
  assert.ok(homes.length>1000)
  // A few large houses keep an entire second ridge, glazing and boot plates.
  // Bound overall cost as well as the peak on these more complex roofs.
  const peak=[0,0,0], sums=[0,0,0], cap=[140,800,3300]
  const finishes=new Set<number>()
  for (const h of homes) for(const level of levels) {
    const g=assemble(h,level)
    const {position:p,uv,finish}=g.attributes
    const n=g.index!.count/3
    if(!Number.isFinite(g.boundingSphere?.radius) || n>cap[level] || n===0)
      assert.fail(h.seed+' at layer '+level+' with '+n+' triangles')
    peak[level]=Math.max(peak[level],n)
    sums[level]+=n
    for(let i=0;i<p.count;i++) {
      if(!Number.isFinite(p.getX(i)+p.getY(i)+p.getZ(i)+uv.getX(i)+uv.getY(i))) assert.fail('invalid '+h.seed)
      if (p.getY(i)<(level===0?h.eave-.001:.16)) assert.fail('height '+h.seed)
      if(finish.getX(i)>F.Shiny) assert.fail('unknown finish')
      finishes.add(finish.getX(i))
    }
    g.dispose()
  }
  for (const f of [F.Glass,F.Vent,F.Roof,F.Flashing,F.Clapboard,F.Metal,F.Shake,F.Brick]) assert.ok(finishes.has(f))
  assert.ok(sums[0]/homes.length<85)
  console.log(homes.length,'lots. Mean',sums.map(s=>Math.round(s/homes.length)),'peak',peak)
})
