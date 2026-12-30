import { BufferAttribute, Color, InstancedBufferGeometry, Vector3 } from 'three'

type Point = [number, number, number]
type Pivot = [number, number]
type Profile = [number, number][]
const iron = 0x383733, zinc = 0x85847a, black = 0x2f2d29
const sand = 0xc5b49c, limestone = 0xcfc7b5, buff = 0xab957d
const bronze = 0x625145, steel = 0x8b9496

/** Model each moulding just once. A pivot of ±.5 attaches a vertex to
 * either jamb, 0/1 to a sill/head. Width changes stretch the central
 * span, preserving the actual cross-section of each rail and bevel. */
class Kit {
  position: number[] = []
  normals: number[] = []
  guide: number[] = []
  colour: number[] = []
  index: number[] = []
  rgb = new Color()
  constructor(public width = 2, public height = 2.4) {}

  private polygon(points: Point[], anchors: Pivot[], colour: number, metal: number) {
    const v = new Vector3(...points[0])
    const n = new Vector3(...points[1]).sub(v).cross(new Vector3(...points[2]).sub(v)).normalize()
    const tint = this.rgb.setHex(colour)
    const first = this.position.length / 3
    for (let i = 0; i < points.length; i++) {
      const p=points[i], a=anchors[i]
      this.position.push(p[0]-this.width*a[0],p[1]-this.height*a[1],p[2])
      this.guide.push(...a)
      this.normals.push(n.x,n.y,n.z)
      // Contact occlusion at the back of the reveal, under sills and in returns.
      const ao=(.67+.33*Math.min(1,Math.max(0,p[2]*6)))*(1+.31*Math.min(0,n.y))
      this.colour.push(tint.r*ao,tint.g*ao,tint.b*ao,metal)
      // Tangent, up and OUTWARD wall normal form a left-handed basis.
      if(i>1)this.index.push(first, first+i, first+i-1)
    }
  }

  // Clockwise in local cross-section, starting at the underside return.
  private sweep(a: Point[], b: Point[], pa: Pivot[], pb: Pivot[], colour: number, metal: number, caps = true) {
    for (let i = 0; i < a.length; i++) {
      const j=(i+1)%a.length
      this.polygon([a[i],a[j],b[j],b[i]],[pa[i],pa[j],pb[j],pb[i]],colour,metal)
    }
    if (caps) {
      this.polygon([...a].reverse(),[...pa].reverse(),colour,metal)
      this.polygon(b,pb,colour,metal)
    }
  }

  // Axial extrusions. Cross sections are convex, including the bevelled ends.
  horizontal(profile: Profile, y: number, lip: number, colour: number, metal=0, caps=true) {
    const left:Point[]=[], right:Point[]=[], pa:Pivot[]=[], pb:Pivot[]=[]
    for (const [h,z] of profile) {
      left.push([-this.width/2-lip, y*this.height+h,z])
      right.push([this.width/2+lip, y*this.height+h,z])
      pa.push([-.5,y]); pb.push([.5,y])
    }
    this.sweep(right,left,pb,pa,colour,metal,caps)
  }

  upright(profile: Profile,x: number,below: number,above: number,colour:number,metal=0,caps=true) {
    const low:Point[]=[],high:Point[]=[],pa:Pivot[]=[],pb:Pivot[]=[]
    for (const [u,z] of profile) {
      low.push([this.width*x+u,-below,z]);high.push([this.width*x+u,this.height+above,z])
      pa.push([x,0]);pb.push([x,1])
    }
    this.sweep(low,high,pa,pb,colour,metal,caps)
  }

  // A square or flat bar between arbitrary fixed points, including skew braces.
  bar(start:Point,end:Point,thickness:number,colour=iron,depth=thickness,metal=.54) {
    const delta=new Vector3(...end).sub(new Vector3(...start)).normalize()
    const u=new Vector3(0,0,1)
    if(Math.abs(delta.z)>.98)u.set(1,0,0)
    const v=new Vector3().crossVectors(u,delta).normalize()
    u.crossVectors(delta,v).multiplyScalar(depth*.5)
    v.multiplyScalar(thickness*.5)
    const corners=(p:Point):Point[]=>[[1,1],[-1,1],[-1,-1],[1,-1]].map(([i,j])=>
      [p[0]+i*v.x+j*u.x,p[1]+i*v.y+j*u.y,p[2]+i*v.z+j*u.z])
    const anchors=(p:Point):Pivot[]=>Array(4).fill([p[0]/this.width,p[1]/this.height])
    this.sweep(corners(start),corners(end),anchors(start),anchors(end),colour,metal)
  }

  finish() {
    const geometry=new InstancedBufferGeometry()
    geometry.setAttribute('position',new BufferAttribute(new Float32Array(this.position),3))
    geometry.setAttribute('normal',new BufferAttribute(new Float32Array(this.normals),3))
    geometry.setAttribute('aGuide',new BufferAttribute(new Float32Array(this.guide),2))
    geometry.setAttribute('aFinish',new BufferAttribute(new Float32Array(this.colour),4))
    geometry.setIndex(this.index)
    geometry.instanceCount=0
    return geometry
  }
}

function bevel(a:number,b:number,front:number,corner=.012,back=-.026):Profile {
  return [[a,back],[a,front-corner],[a+corner,front],[b-corner,front],[b,front-corner],[b,back]]
}
function rect(a:number,b:number,front:number,back=-.02):Profile {
  return [[a,back],[a,front],[b,front],[b,back]]
}

export function windowKit(layer:number) {
  const k=new Kit()
  if(layer===8){
    const paint=0xe6e1d2
    for(const x of [-.5,.5]){
      const sign=Math.sign(x), off=.347*sign
      k.upright(bevel(-.072,.072,.146,.019),x,.0,.0,paint,0,false)
      k.upright(bevel(off-.212,off+.212,.068,.016),x,0,0,0x38413f,-1)
      for(const side of [-1,1]){
        const edge=off+.186*side
        k.upright(bevel(edge-.032,edge+.032,.091,.009),x,0,0,0x3b4341,0,false)
      }
      for(const h of [.044,1.217,2.356]){
        k.bar([2*x+off-.161,h,.072],[2*x+off+.161,h,.072],.084,0x3d4846,.042,.02)
      }
    }
    for(const x of [-1/6,1/6])k.upright(rect(-.013,.013,.056),x,0,0,paint,.0,false)
    for(const y of [.25,.75])k.horizontal(rect(-.012,.012,.05),y,0,paint,.0,false)
    k.horizontal(bevel(-.045,.045,.096,.011),.5,.039,paint)
    k.horizontal(bevel(-.113,.015,.212,.021),0,.12,paint)
    k.horizontal(bevel(-.012,.118,.17,.014),1,.09,paint)
    return k.finish()
  }
  if(layer===4||layer===6||layer===7){
    // Curtain wall. One uninterrupted aluminium pressure cap per panel
    // edge with the dark, recessed transom and its rolled drip edge.
    const colour=layer===6?bronze:layer===7?zinc:steel
    k.upright(bevel(-.042,.042,layer===6?.205:.135,.012),-.5,0,0,colour,.69,false)
    k.horizontal(rect(-.041,.041,.082),0,0,colour,.56,false)
    if(layer===7)k.upright(rect(-.021,.021,.076),0,0,0,iron,.53,false)
    return k.finish()
  }
  if(layer===5) {
    // Precast panels with splayed jambs.
    k.upright([[-.14,-.025],[-.14,.22],[-.05,.22],[.035,.022],[.035,-.025]],-.5,.10,.08,limestone)
    k.upright([[-.035,-.025],[-.035,.022],[.05,.22],[.14,.22],[.14,-.025]],.5,.10,.08,limestone)
    k.horizontal(bevel(-.17,.024,.25,.022),0,.15,zinc,.22)
    k.horizontal(rect(-.047,.099,.199),1,.13,limestone)
    return k.finish()
  }
  const brick=layer===1, brownstone=layer===3, cast=layer===2
  const jamb=brick?0x715245:brownstone?0x94735a:cast?limestone:sand
  const cap=brick?buff:brownstone?0xb99877:limestone
  const width=brick?.083:brownstone?.145:cast?.17:.18
  const depth=brick?.106:brownstone?.17:cast?.215:.19
  for (const x of [-.5,.5]){
    const sign=Math.sign(x),offset=sign*(width/2-.009)
    k.upright(bevel(offset-width*.5,offset+width*.5,depth,.015),x,0,0,jamb,0,false)
    // Thin dark glazing rebate just inside the splayed surround.
    const inset=-sign*.024
    k.upright(rect(inset-.022,inset+.022,.057),x,0,0,black,.37,false)
    if(cast){
      // Cast-iron fluting with a turned capital.
      k.upright(bevel(offset-.058,offset+.058,.25,.031,.193),x,.0,.0,limestone,.16,false)
      k.bar([2*x+offset,2.30,.128],[2*x+offset,2.41,.128],.237,limestone,.312,.08)
    }
  }
  if(layer===0||cast)k.upright(rect(-.026,.026,.091),0,.0,.0,cast?iron:bronze,.54,false)
  if(brick||brownstone||cast)k.horizontal(rect(-.033,.033,.078),cast?.70:.5,.009,black,.44)
  k.horizontal(bevel(-.151,.018,depth+.10,.019),0,width+.069,cap)
  k.horizontal(rect(-.205,-.132,depth+.011),0,width+.01,jamb)
  if(cast) {
    // Shallow segmental arch with a keystone. Each chord overlaps the
    // next a little, leaving a real shadow underneath the curved head.
    const height=(x:number)=>2.525-.237*x*x
    for(let i=0;i<8;i++){
      const a=-1.025+i*.25,b=a+.30
      k.bar([a,height(a),.098],[b,height(b),.098],.138,cap,.24,.075)
    }
    k.bar([0,2.408,.154],[0,2.667,.154],.17,sand,.275,.085)
    for(const x of [-.24,.24])k.upright(rect(-.014,.014,.063),x,0,-.047,black,.42,false)
  }else k.horizontal(bevel(-.014,brick?.187:.218,depth+.029,.016),1,width+.042,cap)
  if(!brick&&!cast) {
    k.horizontal(bevel(.191,.298,depth+.103,.018),1,width+.107,cap)
    if(brownstone)k.bar([0,2.37,.191],[0,2.66,.191],.211,cap,.123,0)
  }
  return k.finish()
}

export function pierKit(){
  // Fixed-width raised ribs set into the centre of paired limestone piers.
  const k=new Kit()
  k.upright(bevel(-.268,.268,.136,.032),0,0,0,sand,0,false)
  for(const x of [-.178,0,.178]){
    k.upright(bevel(x-.077,x+.077,.198,.036,.114),0,0,0,limestone,.0,false)
  }
  k.horizontal(bevel(-.006,.137,.236,.023,-.016),0,.04,sand)
  return k.finish()
}

export function condenserKit(){
  const k=new Kit(.854,.545)
  const enamel=0xd8d5c9
  k.horizontal(bevel(-.047,.031,.496,.016),0,.026,zinc,.44)
  k.horizontal(bevel(-.021,.041,.487,.012),1,.017,enamel,.28)
  for(const x of [-.5,.5]){
    k.upright(bevel(-.028,.028,.481,.011),x,.008,.0,enamel,.32)
    // Side vents cut across the returns.
    for(let i=0;i<4;i++)
      k.bar([x*.908,.111,.100+i*.062],[x*.908,.437,.100+i*.062],.028,iron,.016)
  }
  k.horizontal(rect(-.266,.266,.452,.375),.5,0,black,.24)
  for(let i=1;i<=9;i++)k.horizontal(rect(-.009,.009,.478,.432),i/10,-.021,zinc,.45,false)
  for(const x of [-.26,.26])k.upright(rect(-.012,.012,.48,.423),x,.0,.0,zinc,.46,false)
  return k.finish()
}

/** Multi-course stone entablature or a shallow metal cap. Coping returns
 * over the existing roof lip. An integral raised section hides roof edges. */
export function corniceKit(modern:boolean) {
  const k=new Kit()
  if(modern){
    k.horizontal(bevel(-.29,.18,.25,.027,-.123),0,0,steel,.56)
    k.horizontal(rect(.162,.215,.31,-.162),0,0,zinc,.66)
  }else{
    k.horizontal(bevel(-.72,-.51,.397,.024),0,0,sand)
    k.horizontal([[-.55,-.051],[-.55,.34],[-.32,.542],[-.21,.542],[-.21,-.051]],0,0,buff)
    k.horizontal(bevel(-.25,-.079,.626,.04),0,0,limestone)
    k.horizontal(bevel(-.11,.335,.383,.029,-.176),0,0,sand)
    k.horizontal(bevel(.31,.408,.451,.02,-.194),0,0,zinc,.39)
  }
  return k.finish()
}

export function beltKit(){
  const k=new Kit()
  k.horizontal(bevel(-.273,-.116,.217,.026),0,0,buff)
  k.horizontal([[-.132,-.022],[-.132,.191],[-.037,.313],[.041,.313],[.041,-.022]],0,0,sand)
  k.horizontal(bevel(.017,.122,.362,.02),0,0,limestone)
  return k.finish()
}

export function landingKit(balcony:boolean) {
  const k = new Kit(4.6,3.2), left=-2.3,right=2.3, front=balcony?1.29:1.52
  if(balcony) {
    k.horizontal(bevel(-.242,.015,front+.085,.036,-.13),0,.071,limestone)
    k.horizontal(rect(-.32,-.198,front-.045,-.094),0,.009,buff)
  } else {
    // Narrow outside walk with an open well for the stairs.
    k.horizontal(rect(-.121,0,front+.024,1.035),0,.028,iron,.61)
    k.horizontal(rect(-.125,0,.343,-.109),0,0,iron,.57)
    for(const side of [-1,1]){
      const e=side*2.32
      k.bar([e,-.067,.672],[side*1.37,-.067,.672],.132,iron,.779)
    }
    for(const x of [-2.16,0,2.16]){
      k.bar([x,-.166,-.074],[x,-.166,front],.095,iron)
      k.bar([x,-1.043,-.049],[x,-.19,front-.13],.075,black)
      k.bar([x,-1.14,.042],[x,-.24,.042],.114,iron,.09)
    }
  }
  // Return rails and pickets, thicker posts at the corners.
  for(const x of [left,right]){
    k.bar([x,-.05,front],[x,1.007,front],.059)
    k.bar([x,1,-.023],[x,1,front+.035],.058)
    k.bar([x,.143,-.039],[x,.143,front],.041)
    for(let i=1;i<8;i++)k.bar([x,.149,i*front/8],[x,.995,i*front/8],.025)
  }
  for(const y of [.143,1])k.bar([left,y,front],[right,y,front],.052,iron,.061)
  for(let i=1;i<24;i++){
    const x=left+4.6*i/24
    k.bar([x,.147,front],[x,.99,front],i%6===0?.048:.025)
  }
  return k.finish()
}

export function stairKit(reversed:boolean) {
  const k=new Kit(4.6,3.2), start=reversed?1.39:-1.39, run=-start*2, steps=15
  for(const z of [.351,1.021])k.bar([start,-.017,z],[start+run,3.184,z],.132,iron,.064)
  for(let i=0;i<steps;i++) {
    const x=start+(i+.5)*run/steps, y=(i+1)*3.2/steps
    k.bar([x-.11,y,.686],[x+.11,y,.686],.047,black,.687)
  }
  for(let i=0;i<=5;i++){
    const x=start+i*run/5,y=i*3.2/5
    k.bar([x,y,1.031],[x,y+.92,1.031],.039)
  }
  k.bar([start,.92,1.031],[start+run,4.12,1.031],.054)
  return k.finish()
}
