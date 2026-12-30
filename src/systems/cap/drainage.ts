import { Finish as F, type Point } from '../homes/contract'
import { type Face, shade } from './face'

/** Roll formed half round with a standing bead, mitred hip corners,
 * stamped end plates, hangers, and a darkened interior water line. */
export function gutter(f:Face,drop:boolean) {
  const {g,h,x,w,d,z,lip,edge}=f
  if (!g.level) return
  const tight=edge<.13
  const trim=shade(f.trim,.925)
  const copper=(h.seed&15)===9
  const metal=copper?0x826252:trim
  const r=tight?.046:.076
  const y=lip-.057
  const hip=h.roof==='hip'
  const section=(i:number,k:number)=>{
    const a=i*Math.PI/6
    const offset=.005+r*(1-Math.cos(a))
    return f.p(k*(hip ? x+offset : x-.014),y-r*Math.sin(a),z+offset)
  }
  if (g.level===1) {
    for(let i=0;i<6;i++) {
      g.quad(section(i,-1),section(i,1),section(i+1,1),section(i+1,-1),F.Metal,
        shade(metal,i<3?.78:i===5?1.05:.96))
    }
    g.quad(section(1,-1),section(1,1),section(5,1),section(5,-1),F.Rubber,0x4a443b)
    if (!hip) for(const k of [-1,1]) for(let i=1;i<6;i++)
      g.tri(section(0,k),section(i,k),section(i+1,k),F.Metal,metal)
  } else {
    g.tube(section(6,-1),section(6,1),.014,F.Metal,metal,6,!hip)
    const n=Math.min(14,Math.ceil(x*2/1.54))
    for (let i=0;i<=n;i++) {
      const at=(x-.162)*(2*i/n-1)
      const P=(u:number,dy:number,v:number)=>f.p(at+u,y+dy,z+v)
      g.quad(P(-.018,.009,.002),P(.018,.009,.002),P(.018,.004,.009+2*r),P(-.018,.004,.009+2*r),
        F.Metal,shade(metal,.89))
      g.quad(P(-.018,-r*.86,r*1.65+.009),P(.018,-r*.86,r*1.65+.009),
        P(.018,.003,2*r+.011),P(-.018,.003,2*r+.011),F.Metal,shade(metal,.82))
    }
    if(edge>.226) {
      // Perforated soffit strips in the space between the frieze and fascia.
      const count=Math.min(12,Math.ceil(w*.88))
      const v=(z+d)/2, inner=v-.063, outer=v+.063
      for(let j=0;j<count;j++) {
        const u=(2*(j+.5)/count-1)*(w-.116)
        g.quad(f.p(u-.31,h.eave-.007,inner),f.p(u+.31,h.eave-.007,inner),
          f.p(u+.31,h.eave-.007,outer),f.p(u-.31,h.eave-.007,outer),F.Vent,shade(trim,.78))
      }
    }
  }
  if (!drop || tight) return
  const side=f.dir===1?-1:f.dir===3?1:f.dir===0&&h.doorX!==0 ? -Math.sign(h.doorX) : (h.seed&1?1:-1)
  if(f.dir===0 && w-side*h.doorX-h.porchWidth*.5<.255) return
  // A downspout on each of the two eaves. Keep them at the corner stiles,
  // outside the porch and garage opening. Split at the fracture seam.
  const u=side*(w-.12), v=d+.113, foot=.366, e=h.eave
  const top=e-.186
  const pipe=(a:Point,b:Point)=>g.tube(a,b,.057,F.Metal,metal,6,false)
  const A=f.p(u,y-.035,z+r), B=f.p(u,e-.033,z+r)
  const C=f.p(u,top,v), D=f.p(u,foot,v), E=f.p(u,.254,v+.183)
  if(g.level===1) {
    pipe(A,B)
    pipe(B,C)
    let from=C
    for(let floor=h.floors-1;floor>0;floor--) {
      const joint=f.p(u,h.foundation+h.floorHeight*floor,v)
      pipe(from,joint)
      from=joint
    }
    pipe(from,D)
    pipe(D,E)
  } else {
    g.tube(f.p(u,y-.034,z+r),f.p(u,e+.005,z+r),.088,F.Metal,shade(metal,.9),8,false,.064)
    for (const [point,dy] of [[B,.056],[C,.054],[D,.047]] as const) {
      const [a,b,c]=point
      g.tube([a,b-dy,c],[a,b+dy,c],.061,F.Metal,metal,8,true)
    }
    // Ferrule and recessed dark opening in the kick-out.
    g.tube(f.p(u,.273,v+.151),E,.064,F.Metal,metal,8,false)
    g.tube(f.p(u,.266,v+.16),f.p(u,.262,v+.169),.054,F.Rubber,0x292522,8,true)
    const n=Math.max(2,h.floors+1)
    for (let j=0;j<n;j++) {
      const height=.77+j*(top-1.15)/(n-1)
      g.tube(f.p(u,height-.022,v),f.p(u,height+.022,v),.063,F.Metal,shade(metal,.81),7,false)
      f.block(u,height-.018,d+.038,.107,.038,.099,F.Metal,metal)
      if (!j) f.panel(u,height-.009,v+.065,.017,.017,F.Shiny,0x737373)
    }
  }
}
