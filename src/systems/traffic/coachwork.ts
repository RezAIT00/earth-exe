import { BufferGeometry, Color, Float32BufferAttribute } from 'three'

export type P = [number,number,number]
export const enum Finish { Matte, Body, Window, Metal, Head, Tail, Red, Blue, Amber, Sign, Enamel, Glaze, Tread, Cabin, Chrome, Lens, Print }
const white=0xffffff, tau=2*Math.PI
const curve=(x:number,n:number)=>Math.sign(x)*Math.pow(Math.abs(x),n)
export const rubber=0x171a1c, black=0x0d1115, alloy=0xb8c3c9, metal=0x56626a, glass=0x203643
export const lights=0xfff4d5, red=0xb11e18, yellow=0xff9918, navy=0x143c6b

// Compact hand-drawn 4x6 lettering. Adjacent lit pixels form a single strip.
const glyphs:Record<string,string> = {
  A:'69f999',B:'e9e99e',C:'788887',D:'e9999e',E:'f8e88f',F:'f8e888',G:'788b97',H:'99f999',
  I:'722227',J:'111196',K:'9aca99',L:'88888f',M:'9ff999',N:'9ddb99',O:'699996',P:'e99e88',
  Q:'6999b7',R:'e99ea9',S:'78611e',T:'f22222',U:'999996',V:'999966',W:'999ff9',X:'996699',
  Y:'996222',Z:'f1248f','0':'699996','1':'262227','2':'69124f','3':'e1611e','4':'99f111',
  '5':'f8e11e','6':'68e996','7':'f11244','8':'696996','9':'699716','-':'00f000',
}

const shades=new Map<number,Color>()
function tint(hex:number) {
  let col=shades.get(hex)
  if (!col) { col=new Color(hex); shades.set(hex,col) }
  return col
}

/** All meshes use +Z forward and rotate about the centre of the body. */
export class Coachwork {
  private positions:number[]=[]
  private indices:number[]=[]
  private glazing:number[]=[]
  private livery:number[]=[]
  private pivot:number[]=[]
  axleY=0
  axleZ=0
  option=0
  drape?: (p:P)=>P
  constructor(private height:number,readonly detail:0|1|2) {}
  /** A single flat panel with independent facet normals and per-vertex finish. */
  face(v:P[],hex:number,finish=Finish.Matte,reverse=false) {
    const n=this.positions.length/3
    const color=tint(hex)
    for (let i=0;i<v.length;i++) {
      const [x,y,z]=this.drape?this.drape(v[i]):v[i]
      this.positions.push(x,y-this.height*0.5,z)
      this.livery.push(color.r,color.g,color.b,finish+this.option)
      this.pivot.push(this.axleY===0?0:this.axleY-this.height*0.5,this.axleZ)
      if (i>=2) {
        const list=finish===Finish.Glaze?this.glazing:this.indices
        if (reverse) list.push(n,n+i,n+i-1)
        else list.push(n,n+i-1,n+i)
      }
    }
  }
  /** Parametric patches share vertices. Each crease, panel seam or material
   * break starts a new patch, so highlights run smoothly over curved sheet. */
  patch(cols:number,rows:number,surface:(u:number,v:number)=>P,hex:number,f=Finish.Matte,reverse=false,loop=false) {
    const color=tint(hex)
    const n=this.positions.length/3, stride=loop?cols:cols+1
    const list=f===Finish.Glaze?this.glazing:this.indices
    for(let j=0;j<=rows;j++) for(let i=0;i<stride;i++) {
      const [x,y,z]=surface(i/cols,j/rows)
      this.positions.push(x,y-this.height*0.5,z)
      this.livery.push(color.r,color.g,color.b,f+this.option)
      this.pivot.push(this.axleY===0?0:this.axleY-this.height*0.5,this.axleZ)
      if (j===rows || i===cols) continue
      const a=n+j*stride+i, b=n+j*stride+(i+1)%stride
      if (reverse) list.push(a,a+stride,b,b,a+stride,b+stride)
      else list.push(a,b,a+stride,b,b+stride,a+stride)
    }
  }
  round(x:number,y:number,z:number,w:number,h:number,l:number,hex:number,f=Finish.Matte,shape=0.59,segments=12) {
    this.patch(segments,6,(u,v)=>{
      const phi=(v-0.5)*Math.PI, radial=curve(Math.cos(phi),shape)
      return [x+0.5*w*radial*curve(Math.sin(tau*u),shape),y+0.5*h*curve(Math.sin(phi),shape),
        z+0.5*l*radial*curve(Math.cos(tau*u),shape)]
    },hex,f,false,true)
  }
  rod(a:P,b:P,r:number,hex:number,f=Finish.Matte,sides=6) {
    const dx=b[0]-a[0],dy=b[1]-a[1],dz=b[2]-a[2], len=Math.hypot(dx,dy,dz)
    if (len<1e-5) return
    const ax=dx/len,ay=dy/len,az=dz/len, s=Math.hypot(ax,az)
    const bx=s>0.00001 ? az/s : 1, bz=s>0.00001 ? -ax/s : 0
    const cx=ay*bz,cy=az*bx-ax*bz,cz=-ay*bx
    this.patch(sides,1,(u,v)=>{
      const c=r*Math.cos(tau*u),t=r*Math.sin(tau*u)
      return [a[0]+dx*v+c*bx+t*cx,a[1]+dy*v+t*cy,a[2]+dz*v+c*bz+t*cz]
    },hex,f,false,true)
  }
  label(row:number,surface:(u:number,v:number)=>P,cols=1,rows=1) {
    const offset=this.pivot.length
    this.patch(cols,rows,surface,white,Finish.Print)
    let j=offset
    for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++) {
      this.pivot[j++]=(.015+.97*x/cols)*(row===0?.25:1)
      this.pivot[j++]=1-(row+.984-.968*y/rows)/8
    }
  }
  /** Box panels are only used for straight-edge details and equipment. */
  box(x:number,y:number,z:number,w:number,h:number,l:number,hex:number,f=Finish.Matte) {
    const a=x-w*0.5, b=x+w*0.5, u=y-h*0.5, v=y+h*0.5, m=z-l*0.5, n=z+l*0.5
    const r:P[]=[[a,u,n],[b,u,n],[b,u,m],[a,u,m]]
    const s:P[]=[[a,v,n],[b,v,n],[b,v,m],[a,v,m]]
    this.link(r,s,hex,f)
    this.face(r,hex,f,true); this.face(s,hex,f)
  }
  ring(y:number,w:number,rear:number,front:number,corner:number):P[] {
    const c=corner
    return [[-w+c,y,front],[w-c,y,front],[w,y,front-c],[w,y,rear+c],
      [w-c,y,rear],[-w+c,y,rear],[-w,y,rear+c],[-w,y,front-c]]
  }
  link(lower:P[],upper:P[],hex:number,f=Finish.Matte) {
    for (let j=0;j<lower.length;j++) {
      const k=(j+1)%lower.length
      this.face([lower[j],lower[k],upper[k],upper[j]],hex,f)
    }
  }
  /** Facing +X/-X; the third parameter is the panel's centre along the wheelbase. */
  side(x:number,y:number,z:number,l:number,h:number,hex:number,f=Finish.Matte) {
    const a=z+l*0.5,b=z-l*0.5,u=y-h*0.5,v=y+h*0.5
    this.face([[x,u,a],[x,u,b],[x,v,b],[x,v,a]],hex,f,x<0)
  }
  end(x:number,y:number,z:number,w:number,h:number,hex:number,f=Finish.Matte) {
    const a=x-w*0.5,b=x+w*0.5,u=y-h*0.5,v=y+h*0.5
    this.face([[a,u,z],[b,u,z],[b,v,z],[a,v,z]],hex,f,z<0)
  }
  text(plane:'side'|'end',x:number,y:number,z:number,caption:string,width:number,height:number,hex:number,f=Finish.Matte) {
    const cw=width/(caption.length*5-1),ch=height/6
    for (let i=0;i<caption.length;i++) {
      const letters=glyphs[caption[i]]
      if (!letters) continue
      for (let j=0;j<6;j++) {
        const mask=parseInt(letters[j],16)
        for (let k=0;k<4;k++) {
          if (!(mask & (8>>k))) continue
          let count=1
          while (k+count<4 && (mask & (8>>(k+count)))) count++
          const along=(i*5+k+count*0.5)*cw-width*0.5,v=y+(2.5-j)*ch
          if (plane==='side') this.side(x,v,z-along*Math.sign(x),count*cw,ch*1.015,hex,f)
          else this.end(x+along*Math.sign(z),v,z,count*cw,ch*1.015,hex,f)
          k+=count-1
        }
      }
    }
  }
  disc(x:number,y:number,z:number,r:number,color:number,f=Finish.Matte,segments=18) {
    const vertices:P[]=[]
    for (let j=0;j<segments;j++) {
      const a=2*Math.PI*j/segments
      vertices.push([x,y+r*Math.cos(a),z+r*Math.sin(a)])
    }
    this.face(vertices,color,f,x<0)
  }
  wheels(w:number,r:number,z:number,commercial=false,style=0) {
    const n=this.detail===0?32:10
    const width=commercial?0.319:0.229
    for (const s of [-1,1]) {
      const pivot=s*(w-0.016)
      const point=(a:number,radius:number,d:number):P=>[pivot+s*d,r+r*radius*Math.cos(a),z+r*radius*Math.sin(a)]
      if (this.detail!==0) {
        this.patch(n,1,(u,v)=>point(tau*u,1,-width*(1-v)),rubber,Finish.Matte,s<0,true)
        this.disc(pivot,r,z,r,rubber,Finish.Matte,n)
        this.disc(pivot+s*0.003,r,z,r*0.682,0x8e9aa2,Finish.Metal,n)
        this.disc(pivot+s*0.005,r,z,r*0.454,metal,Finish.Matte,8)
        continue
      }
      // The hub, rotor, tread and sidewall rotate around the same physical axle.
      this.axleY=r; this.axleZ=z
      const lathe=(profile:[number,number][],color:number,f:Finish)=>{
        this.patch(n,profile.length-1,(u,v)=>{
          const [radius,d]=profile[Math.round(v*(profile.length-1))]
          return point(tau*u,radius,d)
        },color,f,s<0,true)
      }
      lathe([[.68,-width],[.898,-width],[.977,-width+.022],[1,-width+.046],
        [1,-.052],[.984,-.027],[.906,-.004],[.822,.003],[.75,0],[.715,-.006]],0x29292a,Finish.Tread)
      this.disc(pivot-s*width,r,z,r*.69,black,Finish.Matte,n)
      // Shoulder ribs and polished diamond-cut lip enclose an inset brake disc.
      lathe([[.849,.002],[.835,.005],[.82,.004]],0x3c3b3b,Finish.Matte)
      if (commercial) {
        // Deep pressed-steel wheel with ventilation holes, bearing cap and
        // ten large studs. The shoulder of the tyre covers the bead.
        lathe([[.736,-.01],[.697,.011],[.633,.011],[.573,-.035],
          [.379,-.031],[.323,-.008],[.247,0],[.213,.038]],0xb2b6b6,Finish.Metal)
        this.disc(pivot+s*.038,r,z,.215*r,0x696e72,Finish.Metal,24)
        this.disc(pivot+s*.04,r,z,.169*r,0x8d9398,Finish.Chrome,24)
        for(let j=0;j<10;j++){
          const a=j*tau/10
          const [x,y,d]=point(a,.476,-.021)
          this.disc(x,y,d,r*.084,0x23252a,Finish.Matte,10)
          const [bx,by,bz]=point(a+.314,.297,.001)
          this.disc(bx,by,bz,r*.047,black,Finish.Matte,8)
          this.disc(bx+s*.002,by,bz,r*.032,alloy,Finish.Chrome,6)
        }
        this.axleY=this.axleZ=0
        continue
      }
      lathe([[.724,-.012],[.716,.001],[.667,.003],[.646,-.008]],0xc2c6c7,Finish.Chrome)
      lathe([[.645,-.008],[.645,-.081]],0x323439,Finish.Metal)
      this.disc(pivot-s*.081,r,z,r*.656,0x141619,Finish.Matte,n)
      this.disc(pivot-s*.072,r,z,r*.543,0x727479,Finish.Metal,n)
      this.disc(pivot-s*.069,r,z,r*.331,0x36383b,Finish.Metal,20)
      const spokes=style===1?7:style===2?6:5
      for (let j=0;j<spokes;j++) {
        const a=j*tau/spokes
        const x=style===1?.168:.147
        const splits=style===1?[0]:[-1,1]
        for(const side of splits) {
          const fan=side*0.148, inner=side*0.058
          const pa=point(a+inner-x*1.1,.151,.016),pb=point(a+fan-x*.55,.677,-.004)
          const pc=point(a+fan+x*.55,.677,-.004),pd=point(a+inner+x*1.1,.151,.016)
          const q=point(a+fan,.652,.008),h=point(a+inner,.183,.025)
          this.face([pa,pb,q,h],style===2?metal:0x969ea7,Finish.Metal,s<0)
          this.face([h,q,pc,pd],style===2?0x899199:0xcbd0d3,Finish.Chrome,s<0)
          const inset=(p:P):P=>[p[0]-.03*s,p[1],p[2]]
          this.face([inset(pa),inset(pb),pb,pa],0x383a40,Finish.Metal,s<0)
          this.face([pd,pc,inset(pc),inset(pd)],0x383a40,Finish.Metal,s<0)
        }
      }
      this.disc(pivot+s*.022,r,z,r*.211,alloy,Finish.Metal,16)
      this.disc(pivot+s*.026,r,z,r*.107,0x33383e,Finish.Chrome,16)
      this.disc(pivot+s*.028,r,z,r*.052,alloy,Finish.Chrome,10)
      for(let i=0;i<5;i++){
        const [x,y,d]=point(i*tau/5,.151,.026)
        this.disc(x,y,d,r*.039,black,Finish.Matte,8)
        this.disc(x+.002*s,y,d,r*.023,alloy,Finish.Metal,6)
      }
      this.axleY=this.axleZ=0
      this.round(pivot-s*.045,r+.018,z-r*.461,.051,r*.492,r*.222,style===2?0x942d21:0x54595c,Finish.Metal,.5,8)
    }
  }
  plate(y:number,z:number) {
    const s=Math.sign(z)
    this.end(0,y,z,0.345,0.184,black)
    this.label(0,(u,v)=>[s*(u-.5)*.319,y+(v-.5)*.161,z+s*.004])
  }
  build() {
    const geo=new BufferGeometry()
    geo.setAttribute('position',new Float32BufferAttribute(this.positions,3))
    geo.setAttribute('livery',new Float32BufferAttribute(this.livery,4))
    geo.setAttribute('axle',new Float32BufferAttribute(this.pivot,2))
    geo.setIndex(this.indices.concat(this.glazing))
    geo.computeVertexNormals()
    geo.computeBoundingSphere()
    return geo
  }
}

/** Shared details around a front or rear bumper. */
export function lamps(g:Coachwork,w:number,z:number,y:number,h:number,commercial=false) {
  const front=z>0, k=Math.sign(z)
  const l=w*(commercial ? 0.28 : 0.39)
  for (const s of [-1,1]) {
    const x=s*(w-l*0.5-(commercial?0.1:0.137))
    if (g.detail===0) g.end(x,y,z,l+0.041,h+0.04,0x1e2327)
    g.end(x,y,z+k*0.008,l,h,front?lights:red,front?Finish.Head:Finish.Tail)
    if (g.detail===0) {
      g.end(x,y+h*0.27,z+k*0.012,l-0.013,0.025,front?white:0xff6254,front?Finish.Head:Finish.Tail)
      g.end(x+s*l*0.39,y,z+k*0.014,0.048,h,yellow,Finish.Amber)
    }
  }
}
