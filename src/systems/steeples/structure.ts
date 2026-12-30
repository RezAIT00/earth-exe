import { at, polar, type Finish, type Model, type Point } from '../landmarks/model'
import { oval, rect, tau } from '../landmarks/sites'
import { base, brass, bronze, clear, clock, copper, dark, gravel, lime, mosaic, paint, patina, slate, trim, zinc } from './material'
import { Wall } from './stonework'

export function cross(m:Model,x:number,z:number,tip:number,h:number,f=brass){
  m.drum(x,z,h*.102,tip-h,tip-h*.87,bronze,8,h*.064)
  m.box(x,z,h*.069,h*.073,tip-h*.91,tip,f)
  m.box(x,z,h*.574,h*.069,tip-h*.345,tip-h*.275,f,f,f)
}

export function gable(m:Model,x:number,z:number,w:number,d:number,eave:number,ridge:number,wall:Finish,roof=slate,trim=lime){
  m.box(x,z,w,d,.075,eave,wall,gravel)
  const r=w*.5, depth=d*.5
  const rise=ridge-eave
  const e=eave-rise*.18/r
  const ratio=rise/Math.hypot(r,rise)
  const surf={...roof,pane:roof.pane*ratio,floor:roof.floor*ratio,origin:eave}
  for(const s of [-1,1]){
    const end=z+s*depth
    const left=x-s*r,right=x+s*r
    m.face([[left,eave,end],[right,eave,end],[x,ridge,end]],wall)
    const v=x+s*(r+.18)
    const a:Point=[v,e,z+depth+.18],b:Point=[v,e,z-depth-.18]
    const c:Point=[x,ridge,z-depth-.18],f:Point=[x,ridge,z+depth+.18]
    m.face(s>0?[a,b,c,f]:[b,a,f,c],surf)
    m.beam(a,b,.25,zinc,.218)
    m.box(x+s*r,z,.213,d,eave-.371,eave-.134,trim)
    for(const k of [-1,1]){
      const t=end+s*.085
      m.strut([x+k*(r+.26),e-.018,t],[x,ridge+.04,t],.256,trim,.282)
    }
    m.detail(()=>{
      m.strut([v,e-.088,z-depth],[v,e-.088,z+depth],.14,bronze,.125)
      for(const sign of [-1,1]){
        const u=v-.121*s,t=z+(depth-.61)*sign
        m.drum(u,t,.074,.26,e-.45,zinc,6)
        m.strut([u,.35,t],[v+.166*s,.211,t],.136,zinc)
        m.strut([u,e-.48,t],[v,e-.048,t],.134,zinc)
        if(m.high)for(let y=1;y<e-.49;y+=2.26)m.box(u,t,.176,.18,y,y+.056,bronze)
      }
    })
  }
  m.beam([x,ridge,z-depth-.19],[x,ridge,z+depth+.19],.244,copper,.189)
  m.rim(rect(w+.09,d+.09,x,z),.58,.83,base,.159)
  m.rim(rect(w+.145,d+.145,x,z),1.006,.139,trim,.213)
  return new Wall(m,x,z+depth)
}

export function aisle(m:Model,x:number,z:number,w:number,d:number,eave:number,n:number,round=false,f=lime,glass=mosaic,piers=true) {
  for(const side of [-1,1]){
    const e=new Wall(m,x+side*w*.5,z,side,0)
    const spacing=d/n
    for(let i=0;i<n;i++){
      const u=spacing*(i+.5)-d*.5
      e.window(u,1.89,eave-.957,Math.min(spacing*.49,2.28),round,f,glass,round?1:2)
    }
    if(piers)for(let i=0;i<=n;i++){
      const u=i===0?-.5*d+.41:i===n?.5*d-.41:i*spacing-.5*d
      buttress(e,u,eave-.57,f)
    }
  }
}

export function buttress(e:Wall,x:number,top:number,f:Finish,w=.71){
  const profile=e.m.high?[[.12,top*.134,1.05],[top*.134,top*.51,.86],[top*.51,top*.83,.65],[top*.83,top,.45]]
    :[[.12,top*.51,.89],[top*.51,top,.56]]
  for(const [a,end,k] of profile){
    const d=k*w
    e.box(x,d*.49,w*(.83+k*.26),d+.06,a,end,f)
    e.box(x,d*.52,w*(.91+k*.25),d+.103,end-.116,end+.064,lime)
    if(e.m.high)e.m.detail(()=>e.box(x,d*.5,w*(.86+k*.24),d+.09,end-.19,end-.115,base))
  }
}

export function crossWing(m:Model,x:number,z:number,w:number,d:number,eave:number,ridge:number,f:Finish){
  // Transverse roof crosses the longitudinal nave, terminating in gables.
  m.box(x,z,w,d,.083,eave,f,gravel)
  const half=w*.5,r=d*.5
  for(const s of [-1,1]){
    const e=new Wall(m,x+half*s,z,s,0)
    m.face([e.p(-r,eave),e.p(r,eave),e.p(0,ridge)],f)
    for(const side of [-1,1])e.bar(r*side,eave,0,ridge,.035,.246,lime)
    const q:Point[]=[[x-half,eave,z+r*s],[x+half,eave,z+r*s],[x+half,ridge,z],[x-half,ridge,z]]
    m.face(s>0?q:q.slice().reverse(),slate)
    m.beam(q[0],q[1],.21,copper)
    e.wheel(0,eave-.6,Math.min(2.19,r*.51))
    for(const k of [-1,1])buttress(e,k*(r-.59),eave-.341,lime)
    for(const k of [-1,0,1])e.window(k*1.81,1.8,eave-3.45,1.36,false,lime,mosaic,1)
  }
  m.beam([x-half,ridge,z],[x+half,ridge,z],.219,copper)
}

export function towerWalls(m:Model,x:number,z:number,w:number){
  const walls:Wall[]=[]
  for(const [a,b] of [[0,1],[1,0],[0,-1],[-1,0]]){
    walls.push(new Wall(m,x+w*.5*a,z+w*.5*b,a,b))
  }
  return walls
}

export function collar(m:Model,x:number,z:number,w:number,y:number,f:Finish){
  m.box(x,z,w+.178,w+.178,y-.295,y-.12,base)
  m.box(x,z,w+.39,w+.39,y-.125,y+.14,f,f,base)
}

export function steeple(m:Model,x:number,z:number,w:number,lo:number,tip:number,cover:Finish){
  const r=w*.526,head=tip-1.694,neck=lo+(head-lo)*.117
  const plan=(rad:number)=>oval(rad,rad,8,x,z,tau/16)
  const p=plan(r),q=plan(.731*r),t=plan(.13)
  m.loft(p,q,lo,neck,cover,null,gravel)
  m.loft(q,t,neck,head,cover,copper)
  for(let i=0;i<8;i++){
    m.strut(at(p[i],lo),at(q[i],neck),.118,patina)
    m.strut(at(q[i],neck),at(t[i],head),.104,patina,.105,.042)
  }
  m.rim(p,lo,.247,copper,.156)
  m.rim(q,neck,.132,patina,.128)
  m.detail(()=>{
    for(const k of [.19,.48,.702]){
      const d=r*.731*(1-k)+.13*k
      m.rim(plan(d+.021),neck+(head-neck)*k,.098,copper,.072)
    }
    if(m.high)for(let i=0;i<8;i+=2){
      const a=tau*i/8
      const u=x+Math.cos(a)*r*.616,v=z+Math.sin(a)*r*.616
      m.drum(u,v,w*.088,neck-.23,neck+1.21,copper,8)
      m.drum(u,v,w*.112,neck+1.21,neck+2.05,patina,8,.045)
    }
  })
  cross(m,x,z,tip,1.76)
}

function bell(m:Model,x:number,z:number,y:number,r:number){
  const n=m.high?18:10
  for(const [a,b,w,v] of [[0,.15,1,.98],[.15,.33,.98,.79],[.33,1.16,.79,.59],[1.16,1.29,.59,.48],[1.29,1.42,.48,.22]]){
    m.drum(x,z,r*w,y+a*r,y+b*r,bronze,n,v*r,b>1.41?brass:null,a===0?dark:null)
  }
  m.drum(x,z,r*.131,y-.22*r,y,brass,8)
  m.drum(x,z,r*.143,y+1.42*r,y+1.96*r,bronze,8)
  m.drum(x,z,r*1.018,y+.072*r,y+.106*r,brass,n)
}

function dial(e:Wall,y:number,r:number){
  const n=e.m.high?48:24
  const disc=e.circle(0,y,r,n).slice(0,n)
  e.m.face(disc.map(([x,h])=>e.p(x,h,.137)),{...clock,pane:2*r,floor:2*r,origin:y-r},disc.map(([x])=>x+r))
  e.ring(0,y,.139,r,.087,bronze,n)
  e.ring(0,y,.171,r+.096,.071,paint,n)
  // Ten past ten, kept fixed during pauses and replays.
  for(const [theta,l,w] of [[-1.018,.581,.092],[1.047,.827,.059]]){
    e.bar(0,y,Math.sin(theta)*l*r,y+Math.cos(theta)*l*r,.207,w,bronze)
  }
  e.box(0,.222,.154,.088,y-.079,y+.08,brass)
}

export function colonialLantern(m:Model,x:number,z:number,tip:number){
  const d=5.94
  m.box(x,z,d,d,12.8,21.13,paint,trim)
  collar(m,x,z,d,17.21,trim)
  collar(m,x,z,d,21.16,trim)
  for(const e of towerWalls(m,x,z,d)){
    dial(e,19.159,1.38)
    for(const s of [-1,1]){
      e.box(s*2.72,.091,.389,.246,15.56,20.974,trim)
      e.box(s*2.72,.097,.522,.263,20.72,20.98,paint)
    }
  }
  m.loft(rect(6.47,6.47,x,z),rect(5.52,5.52,x,z),21.23,21.827,copper,gravel)
  const points=oval(2.55,2.55,8,x,z,tau/16)
  for(const [a,b] of points){
    m.drum(a,b,.224,21.8,26.177,trim,m.high?12:8,.18)
    for(const y of [21.91,25.897])m.drum(a,b,.32,y,y+.231,paint,8)
  }
  m.beam([x-2.44,25.72,z],[x+2.44,25.72,z],.263,bronze)
  bell(m,x,z,23.047,1.37)
  m.drum(x,z,2.885,26.087,26.626,trim,8,2.94)
  m.drum(x,z,2.939,26.626,27.08,patina,8,2.2)
  m.drum(x,z,2.11,27.08,30.727,paint,8,1.857)
  for(let j=0;j<8;j++){
    const a=(j+.5)*tau/8
    new Wall(m,x+1.984*Math.cos(a),z+1.984*Math.sin(a),Math.cos(a),Math.sin(a)).vent(0,27.42,30.16,.904,trim,true)
    m.strut(polar(2.09,j,8,27.16,x,z),polar(1.854,j,8,30.591,x,z),.163,trim)
  }
  m.drum(x,z,2.21,30.599,30.94,trim,8)
  steeple(m,x,z,4.266,30.93,tip,patina)
}

export function campanile(m:Model,x:number,z:number,w:number,top:number,f:Finish,round=false){
  m.box(x,z,w,w,.086,top,f,gravel)
  for(const h of [1.12,top*.45,top-6.32,top-.33])collar(m,x,z,w,h,lime)
  for(const e of towerWalls(m,x,z,w)){
    if(e.nz!==-1){
      for(const s of [-1,1]){
        buttress(e,s*(w*.5-.502),top-6.07,lime,round?.722:.538)
        e.window(s*w*.118,top*.45+1,top-7.54,w*.148,round,lime,clear,1)
      }
    }
    for(let j=-1;j<=1;j++)e.vent(j*w*.245,top-5.76,top-1.26,w*.189,lime,round)
  }
  for(const [a,b] of rect(w-.42,w-.42,x,z)){
    m.box(a,b,.79,.79,top-6.18,top+.53,lime)
    m.box(a,b,.884,.884,top+.45,top+.66,paint)
    m.loft(rect(.81,.81,a,b),rect(.116,.116,a,b),top+.66,top+2.19,copper,patina)
  }
}

export function stoneTower(m:Model,x:number,z:number,w:number,tip:number,f:Finish){
  const roof=tip-2.29
  campanile(m,x,z,w,roof,f,true)
  for(const e of towerWalls(m,x,z,w)){
    e.box(0,.022,w,.29,roof-.246,roof+.589,f)
    e.box(0,.028,w,.32,roof+.571,roof+.688,lime)
    for(let j=-2;j<=2;j++)e.box(j*w*.164,.027,w*.075,.32,roof+.662,roof+1.16,lime)
  }
  m.drum(x,z,1.01,roof,roof+.661,copper,8,.619)
  cross(m,x,z,tip,1.65)
}
