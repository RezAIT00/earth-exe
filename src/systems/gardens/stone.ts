import { Form, polar, tone, vec, white, turn, type LOD } from './form'
import type { Vector3 } from 'three'

function cobble(m:Form,p:Vector3,s:number,h:number,paint:number) {
  const n=6,k=m.count
  const c=.24+m.rand()*.56
  for(let j=0;j<n;j++){
    const a=j*turn/n,r=s*(.78+.22*m.rand()),b=h*(.81+.19*m.rand())
    const normal=polar(a,1,.36).normalize()
    m.vertex(p.clone().add(polar(a,r,-h*.19)),normal,14,j/n,0,tone(paint,.56))
    m.vertex(p.clone().add(polar(a,r*c,b)),polar(a,.47,.89),14,j/n,.71,tone(paint,1.29))
    const l=k+2*j,u=k+2*((j+1)%n)
    m.face(l,l+1,u+1,u)
    if(j>0&&j<n-1)m.face(k+1,u+1,l+1)
  }
}
function masonry(m:Form,level:LOD){
  const n=14
  for(let row=0;row<2;row++)for(let i=0;i<n;i++){
    const a=(i+row*.5+.009)*turn/n,b=a+.982*turn/n
    const grade=m.rand()*.27+.82,outer=.98+.015*m.rand(),inner=outer-.155
    const bottom=row*.108-.013,top=bottom+.105+.005*m.rand()
    const segments=level?1:3
    // Separate split-face stones, a shallow outer chamfer and inward sloping
    // coping. Offset the second course by half a block to bridge the joints.
    const edges=[[outer,bottom,.51],[outer,top-.009,.94],[outer-.014,top,1.17],[inner,top-.003,.91],[inner,bottom,.4]]
    for(let k=0;k<edges.length-1;k++){
      const [r,y,v]=edges[k],[q,h,w]=edges[k+1],start=m.count
      for(let j=0;j<=segments;j++){
        const t=j/segments,angle=a+(b-a)*t
        const normal=polar(angle,h-y,r-q).normalize()
        const u=(i%2?t:1-t)*.87+.06
        const dark=j===0||j===segments?.9:1
        m.vertex(polar(angle,r,y),normal,14,u,0,white(grade*dark*v))
        m.vertex(polar(angle,q,h),normal,14,u,1,white(grade*dark*w))
        const id=start+2*j
        if(j)m.face(id-2,id-1,id+1,id)
      }
    }
    if(!level)for(const angle of [a,b]){
      const normal=polar(angle+(angle===a?-1:1)*Math.PI*.5,1,0),start=m.count
      for(const [r,y,v] of [edges[0],edges[1],edges[3],edges[4]])m.vertex(polar(angle,r,y),normal,14,r*.92,(y+.013)*4.48,white(v*.61))
      m.face(start,start+1,start+2,start+3)
    }
  }
}
export function bed(m:Form,raised:boolean,level:LOD){
  if(!raised){
    // Loose bark and gravel above the continuous bed, mostly near the drip
    // line. Coordinates stay in local metres vertically and scale in XZ.
    const r=m.rand
    for(let i=0;i<7;i++){
      const stone=i%4===0
      const p=polar(r()*turn,.25+r()*.31,.113+.012*r())
      cobble(m,p,stone?.081:.047,stone?.035:.015,stone?0xbdbbb1:0x966e4a)
    }
    return
  }
  const count=level===2?10:level?16:26
  const surface=.165,radius=.9
  const center=m.count
  m.vertex(vec(0,surface,0),vec(0,1,0),15,.5,.5,white(.31))
  for(let j=0;j<count;j++){
    const angle=j*turn/count,r=radius
    for(const f of [.85,1]){
      const y=surface-.008*f
      const p=polar(angle,r*f,y)
      m.vertex(p,polar(angle,.11*f,.99),15,.5+.461*p.x,.5+.461*p.z,white(f===1?.47:.58))
    }
    const k=center+1+j*2,l=center+1+((j+1)%count)*2
    m.face(center,l,k);m.face(k,l,l+1,k+1)
  }
  masonry(m,level)
  if(!level){
    for(let i=0;i<13;i++){
      const a=m.rand()*turn,stone=i%4===0
      const r=stone?.56:.39+m.rand()*.28
      const y=surface-.012
      cobble(m,polar(a,r,y),stone?.094:.041,stone?.044:.019,stone?0xc9c7c1:0x8e6946)
    }
  }
}

