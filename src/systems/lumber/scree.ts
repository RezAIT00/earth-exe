import {clamp,rng} from '../../core/math'
import {Finish as F,type Point} from '../homes/contract'
import {between,clay,dust,felt,pick,timber,type Remains} from './remains'

// Each spoke runs from the crushed core through a shoulder of fractured
// plaster to the apron. Keep the actual triangles for subsequent contacts.
export function scree(m:Remains){
  const {g,a,b,level,scale,height,h,top}=m
  const r=rng(m.seed^0x63975)
  const n=clamp(Math.ceil((a+b)*.69),4,9),count=n*4
  const core=m.point(0,0,height*.62)
  const spokes:Point[][]=[]
  for(let i=0;i<count;i++){
    const t=(i%n)/n*2-1,side=Math.floor(i/n)
    const u=[t,1,-t,-1][side],v=[-1,t,1,-t][side]
    const x=a*u,z=b*v
    const spread=.62+.231*r(),toe=.84+(.08+r()*.18)*scale
    const y=m.bottom(x*toe,z*toe)
    const rise=height*(.24+r()*.42)
    const ring=[core,m.point(x*.48,z*.48,height*(.25+r()*.54)),
      m.point(x*spread,z*spread,rise+.31*(r()-.62)*scale+y*.31),
      m.point(x*toe,z*toe,y-.014)]
    spokes.push(ring)
  }
  for(let i=0;i<count;i++){
    const f=spokes[i],k=spokes[(i+1)%count]
    g.tri(core,k[1],f[1],F.Concrete,0x4d4237)
    for(let j=1;j<=2;j++){
      const tint=pick([0x50483d,0x5f5245,0x554c43,0x66594f,0x5a534d,0x7d7367],r)
      g.tri(f[j],k[j],f[j+1],j===1?F.Concrete:F.Broken,tint)
      g.tri(k[j],k[j+1],f[j+1],F.Broken,tint)
    }
    if(!m.grounded)g.tri(m.point(0,0,-.058),f[3],k[3],F.Concrete,0x42392e)
    if(m.feet&&m.grounded&&i%2===0){
      const p=between(f[3],k[3],.51)
      p[1]=(m.terrain(p)??.176)+.007
      m.feet.stamp(p,scale*4.5,scale*2.34,Math.atan2(f[3][2]-k[3][2],k[3][0]-f[3][0]),.48)
    }
  }
  // Interpolate on the same diagonal as the faces. A perched wall and a
  // tilted upper floor must not scatter loose bricks at the original site.
  const surface=(s:number,t:number):Point=>{
    const i=Math.floor(s),u=s-i,j=Math.floor(t),v=t-j
    const f=spokes[(i+count)%count],k=spokes[(i+1+count)%count]
    if(j===3){
      const p=between(f[3],k[3],u)
      if(m.grounded){
        const o=m.point(0,0,0)
        p[0]+=(p[0]-o[0])*.34*v
        p[2]+=(p[2]-o[2])*.34*v
        p[1]=m.terrain(p)??.145
      }
      return p
    }
    if(u+v<=1){
      const p=between(f[j],k[j],u/(1-v))
      return between(p,f[j+1],v)
    }
    return between(k[j+1],between(k[j],f[j+1],(1-u)/(2-u-v)),2-u-v)
  }
  const area=4*a*b
  // Dressed fragments and small runs of exposed joists span the steeper
  // scarps. Connect opposite banks so the ridge cannot appear unsupported.
  if(level){
    const rand=rng(m.seed^0x7995)
    for(let i=0;i<count;i++){
      const f=spokes[i],k=spokes[(i+1)%count]
      const p=between(f[2],f[3],rand()*.44),q=between(k[2],k[3],rand()*.61)
      const x=between(p,q,.52),y=between(f[3],k[3],.39)
      const peak=between(x,y,.39)
      peak[1]+=(.16+rand()*.39)*scale
      const lip=between(peak,q,.61)
      lip[1]+=.11*scale
      const mat=i%4===1?F.Brick:i%4===0?F.Stone:F.Concrete
      const col=pick(mat===F.Brick?clay:dust,rand)
      g.tri(p,y,peak,mat,col)
      g.quad(peak,y,k[3],lip,mat,col)
      g.tri(q,lip,k[3],F.Broken,col)
      g.quad(p,peak,lip,q,F.Broken,col)
      if(i%2===0&&m.room(80)){
        const end=surface(i+1+rand()*1.4,2.82)
        peak[1]+=.11;end[1]+=.053
        m.beam(peak,end,.18,.093,pick(timber,rand),F.Wood,.086)
      }
    }
  }
  const panels=clamp(Math.ceil(area/21),3,level===2?10:6)
  // Several adjacent boards broke together, retaining their old spacing.
  // An occasional detached course of lap siding still spans their ends.
  for(let i=0;i<panels&&m.room(156);i++){
    const s=(i+r())*count/panels,t=1.87+r()*.76
    const f=surface(s,t),k=surface(s+.6+r()*2.57,Math.min(t+.63,3.23))
    const dx=k[0]-f[0],dz=k[2]-f[2],length=Math.hypot(dx,dz)
    if(length<.26)continue
    const at=(along:number,u:number,y:number):Point=>{
      const p=between(f,k,along)
      p[0]-=dz*u/length;p[1]+=y+.24*u;p[2]+=dx*u/length
      return p
    }
    const boards=level===2?6:level?4:3
    for(let j=0;j<boards;j++){
      const u=(j-(boards-1)*.5)*.153
      m.beam(at(-.14+r()*.28,u,.116),at(.78+r()*.48,u,.093),.142,.052,
        i%3?h.paint:pick(timber,r),i%3?F.Paint:F.Wood,.026+r()*.11)
    }
    m.beam(at(.23,-.62,.018),at(.23,.83,.053),.134,.092,pick(timber,r))
  }
  const pieces=clamp(Math.ceil(area*(level===2?1.61:1.18)),16,level===2?258:level?112:52)
  const reserve=Math.min(m.limit*.22,level===2?2590:level?990:331)
  for(let i=0;i<pieces&&m.room(reserve+16);i++){
    const s=i%3===0?n*(2+r()):r()*count,t=1.96+1.12*r()
    const gap=(r()-.5)*n*.83
    const p=surface(s,t),q=surface(s+gap,clamp(t-.36+(r()-.47)*2.22,.4,3.59))
    const trim=i%7===0,paint=i%4===0,beam=i%3===1
    const w=beam?.133:trim?.089:.151+r()*.161
    const d=beam?.153:r()*.047+.053
    p[1]+=d*.61+r()*.119;q[1]+=d*.27+r()**2*(beam?1.47:.794)*scale
    m.beam(p,q,w,d,trim?h.trim:paint?h.paint:pick(timber,r),trim||paint?F.Paint:F.Wood,(r()-.48)*.194)
    if(level&&i%3===1){
      const stick=between(q,p,.053)
      stick[0]+=.067
      const blade=between(p,q,1.15)
      blade[1]+=.124*r()
      g.tri(between(q,p,.092),blade,stick,F.Wood,0xdab981)
    }
  }
  // Mixed-size windrows of concrete chips, brick, insulation and tabs.
  // Most fragments accumulate at the base. Short runs share a material.
  const kind=rng(m.seed^0x88872)
  const max=level===2?726:level?347:108
  for(let i=0;i<max&&m.room(14);){
    const s=(i%4===0?2*n+kind()*n:kind()*count),t=1.86+Math.sqrt(kind())*1.71
    const size=.095+kind()**1.66*.291*scale
    const masonry=kind()<(h.wall===F.Brick?.57:.196)
    const sheet=!masonry&&kind()<.39
    const roof=top&&sheet&&kind()<.39
    const pieces=2+Math.floor(kind()*6)
    for(let j=0;j<pieces&&m.room(14);j++,i++){
      const radial=clamp(t+(kind()-.5)*.96,.69,3.95)
      const p=surface(s+(kind()-.5)*1.83,radial)
      const width=size*(j===0?1.63:.32+kind()*.91)
      const length=width*(sheet?1.52:1.05)
      const angle=kind()*6.283,cs=Math.cos(angle),sn=Math.sin(angle)
      const rise=width*(sheet?.132:masonry?.36+kind()*.21:.27+kind()*.52)
      const slope=(kind()-.5)*(radial>=3?.27:1)
      const at=(x:number,z:number,y:number):Point=>[p[0]+cs*x*length+sn*z*width,
        p[1]+y*rise+(x*slope+z*.12)*width,p[2]-sn*x*length+cs*z*width]
      const a=at(-.78,-.27,-.21),b=at(-.57,.48,-.18),c=at(.63,.36,-.15),d=at(.57,-.44,-.17)
      const e=at(-.71+kind()*.24,-.23,.94),f=at(-.53,.32,.69+kind()*.43)
      const k=at(.52,.33,.62),l=at(.46,-.33,.89)
      const finish=masonry?F.Brick:roof?F.Roof:sheet?F.Stucco:F.Stone
      const paint=masonry?pick(clay,kind):roof?pick(felt,kind):sheet?h.trim:pick(dust,kind)
      const edge=sheet||masonry?F.Concrete:F.Broken
      g.quad(e,f,k,l,finish,paint)
      g.quad(a,b,f,e,edge,paint)
      g.quad(b,c,k,f,finish,paint)
      g.quad(c,d,l,k,edge,paint)
      g.quad(d,a,e,l,finish,paint)
      if(m.feet&&m.grounded&&radial>2.91&&width>.138&&!sheet){
        const y=m.terrain(p)??.176
        m.feet.stamp([p[0],y+.007,p[2]],length*2.36+.025,width*1.89+.068,angle,.49)
      }
    }
  }
}

