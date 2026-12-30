import { Finish as F, type Home } from '../homes/contract'
import { masonry, type House, type Opening, type Storey } from './design'
import { Plane, tint } from './plane'

export const rise=(o:Opening)=>Math.min(.534,(o.r-o.l)*.45)

/** The rectangular rough opening includes the fanlight. Put cladding back
 * over the spandrels, then return the curved frame to the recessed glazing.
 * Keep wall UVs aligned to the continuous brick/clapboard courses. */
export function fanlight(p:Plane,h:Home,house:House,s:Storey,o:Opening) {
  const {l,r,t}=o,x=(l+r)*.5,rx=(r-l)*.5,ry=rise(o)
  const y=t-ry
  const stone=masonry(s.wall),finish=stone?F.Stone:F.Paint
  const cast=stone?0xcdbfa6:h.trim
  const n=12
  const xy=(k:number,d:number):[number,number]=>[
    x-(rx+d)*Math.cos(Math.PI*k/n),y+(ry+d)*Math.sin(Math.PI*k/n)]
  const ring=(i:number,d:number,z:number)=>p.p(...xy(i,d),z)
  for(let j=0;j<n;j++){
    if(p.g.level===1) {
      const a=xy(j,0),b=xy(j+1,0)
      const a1=p.p(...a,0),a2=p.p(...b,0),a3=p.p(b[0],t,0),a4=p.p(a[0],t,0)
      if(j===n/2-1)p.g.tri(a1,a2,a4,s.wall,s.paint,[a,b,[a[0],t]])
      else if(j===n/2)p.g.tri(a1,a2,a3,s.wall,s.paint,[a,b,[b[0],t]])
      else p.g.quad(a1,a2,a3,a4,s.wall,s.paint,[a,b,[b[0],t],[a[0],t]])
      p.g.quad(ring(j,-.064,.042),ring(j+1,-.064,.042),ring(j+1,.101,.042),ring(j,.101,.042),finish,cast)
    }else{
      p.g.quad(ring(j,-.064,-.088),ring(j+1,-.064,-.088),ring(j+1,-.064,.042),ring(j,-.064,.042),
        F.Paint,tint(h.trim,.83))
      p.g.quad(ring(j,.101,.042),ring(j+1,.101,.042),ring(j+1,.101,0),ring(j,.101,0),finish,tint(cast,.79))
      if(stone){
        // Slightly uneven cut stone voussoirs, with mortar visible in between.
        p.g.quad(ring(j+.027,-.008,.058),ring(j+.973,-.008,.058),
          ring(j+.973,.098,.079),ring(j+.027,.098,.079),finish,tint(cast,.90+(j*3%5)*.038))
      }else{
        p.g.quad(ring(j,.046,.045),ring(j+1,.046,.045),ring(j+1,.095,.071),ring(j,.095,.071),finish,tint(cast,1.09))
      }
      if(j && j%2===0){
        const [u,v]=xy(j,-.055)
        p.stroke(x,y,u,v,-.039,.026,F.Paint,house.grille)
      }
    }
  }
  if(p.g.level===2){
    for(const edge of [l,r])p.slab(edge-.126,y-.057,edge+.126,y+.023,.112,.001,finish,cast)
    p.panel(x-.094,t-.076,x+.094,t+.153,.041,.132,.017,finish,cast)
    p.pin(x,y,-.061,.044,.056,F.Paint,house.grille,10)
  }
}

/** Wrought-iron window guards on taller French casements. The end anchors
 * return into the wall on both sides. There is no walkable projection. */
export function ironGuard(p:Plane,h:Home,o:Opening) {
  const {l,r,b}=o,x=(l+r)*.5,y=b+.694,a=l-.092,d=r+.092
  const c=h.seed%3?0x303333:0x495049
  const z=.218
  if(p.g.level===1){
    for(const v of [b+.042,y])p.slab(a,v,d,v+.039,z,z-.042,F.Metal,c,'rail')
    return
  }
  for(const end of [a,d]){
    p.slab(end-.027,b-.046,end+.027,y+.067,z+.004,z-.053,F.Metal,c)
    for(const v of [b+.042,y]){
      p.slab(end-.017,v,end+.017,v+.035,z-.03,0,F.Metal,c,'rail')
      p.face(end-.044,v-.02,end+.044,v+.058,.012,F.Metal,c)
    }
  }
  const count=16,u=(d-a)/count
  for(let i=1;i<count;i++){
    const pos=a+u*i
    p.face(pos-.009,b+.067,pos+.009,y,z-.011,F.Metal,c)
    if(i%2)p.face(pos-.023,b+.282,pos+.023,b+.403,z+.004,F.Metal,0x555249)
  }
  for(const v of [b+.129,y-.079])p.face(a,v,d,v+.019,z-.006,F.Metal,c)
  for(let i=-3;i<=3;i+=2){
    const xx=x+u*i,v=b+.343
    for(const f of [-1,1]){
      p.stroke(xx,v-.19,xx+f*u,v,z-.005,.014,F.Metal,c)
      p.stroke(xx,v+.19,xx+f*u,v,z-.005,.014,F.Metal,c)
    }
  }
}

/** A rolled-out cloth shade with a boxed end, sloping woven stripes,
 * individually scalloped binding and steel struts anchored to the jambs. */
export function awning(p:Plane,h:Home,o:Opening) {
  const l=o.l-.169,r=o.r+.169,t=o.t+.192,b=o.t-.228,z=.563
  const canvas=tint(h.accent,1.16),welt=tint(h.trim,.89)
  if(p.g.level===1){
    p.g.quad(p.p(l,b,z),p.p(r,b,z),p.p(r,t,.015),p.p(l,t,.015),F.Paint,canvas)
    p.face(l,b-.096,r,b,z,F.Paint,tint(canvas,.84))
    p.g.tri(p.p(l,b,.015),p.p(l,b,z),p.p(l,t,.015),F.Paint,tint(canvas,.86))
    p.g.tri(p.p(r,b,z),p.p(r,b,.015),p.p(r,t,.015),F.Paint,tint(canvas,.86))
    return
  }
  p.slab(l-.021,t-.004,r+.021,t+.054,.114,-.004,F.Flashing,tint(canvas,.73))
  const stripes=Math.floor((r-l)/.19),w=(r-l)/stripes
  const stripe=h.seed%2===0?w*.33:.032
  for(let i=0;i<stripes;i++){
    const a=l+i*w,d=a+w
    p.g.quad(p.p(a,b,z+.004),p.p(a+stripe,b,z+.004),p.p(a+stripe,t,.019),p.p(a,t,.019),F.Paint,welt)
    p.face(a,b-.096,a+stripe,b,z+.004,F.Paint,welt)
    p.g.quad(p.p(a+w*.23,b-.145,z),p.p(d-w*.23,b-.145,z),
      p.p(d,b-.096,z),p.p(a,b-.096,z),F.Paint,tint(canvas,.84))
    p.face(a+w*.23,b-.145,d-w*.23,b-.134,z+.004,F.Paint,welt)
  }
  for(const x of [l+.017,r-.017]){
    p.g.tube(p.p(x,b-.515,.001),p.p(x,b,z-.012),.012,F.Metal,0x6c695c,5)
    p.pin(x,b-.515,.0,.042,.038,F.Metal,0x54544a)
  }
}
