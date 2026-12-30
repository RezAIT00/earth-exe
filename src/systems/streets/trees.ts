import * as T from 'three'
import { clamp, rng } from '../../core/math'
import { Model, v } from './model'

const up=v(0,1,0), east=v(1,0,0), TAU=Math.PI*2
type Level=-1|0|1|2
type V=T.Vector3
const polar=(a:number,r=1,y=0)=>v(Math.sin(a)*r,y,Math.cos(a)*r)
const mix=(a:V,b:V,t:number)=>a.clone().lerp(b,t)
const barkColor=new T.Color(), leafColor=new T.Color()

/**
 * A single continuously unwrapped branch. Transport its cross section along
 * the guide instead of stacking disconnected cones at the bends. The swollen
 * root collar has radial flutes, aligned through all the rings of the trunk.
 */
function wood(m:Model,axis:V[],radii:number[],sides:number,seed:number,leader=false) {
  if(leader&&sides>=32) {
    // Closely spaced trunk rings carry measured displacement and small
    // callus ridges at the forks. Reserve the dense sampling for eye level.
    const path=[axis[0]],thickness=[radii[0]]
    for(let i=1;i<axis.length;i++) {
      const count=axis[i].y<=3.5?Math.ceil(axis[i-1].distanceTo(axis[i])/.071):1
      for(let j=1;j<=count;j++) {
        const t=j/count
        path.push(mix(axis[i-1],axis[i],t))
        thickness.push(radii[i-1]*(1-t)+radii[i]*t)
      }
    }
    axis=path;radii=thickness
  }
  // Round the knees of major scaffold limbs while retaining a large woody
  // junction at each crotch. The small twigs keep their more abrupt bends.
  if(!leader&&sides>=7&&radii[0]>.046) {
    const path=[axis[0]],thickness=[radii[0]]
    for(let i=1;i<axis.length-1;i++) {
      for(const n of [i-1,i+1]) {
        path.push(mix(axis[i],axis[n],.161))
        thickness.push(.839*radii[i]+.161*radii[n])
      }
    }
    axis=[...path,axis[axis.length-1]]
    radii=[...thickness,radii[radii.length-1]]
  }
  let u=east.clone(),distance=0
  for(let j=0;j<axis.length;j++) {
    const center=axis[j],radius=radii[j]
    const dir=axis[Math.min(j+1,axis.length-1)].clone().sub(axis[Math.max(0,j-1)]).normalize()
    if(Math.abs(dir.dot(u))>.97)u=Math.abs(dir.y)<.93?up.clone():east.clone()
    u.addScaledVector(dir,-u.dot(dir)).normalize()
    const w=dir.clone().cross(u)
    if(j)distance+=center.distanceTo(axis[j-1])
    const rise=leader?clamp(1-center.y/.69,0,1):0
    const taper=(radii[Math.max(0,j-1)]-radii[Math.min(axis.length-1,j+1)])/
      Math.max(.01,axis[Math.max(0,j-1)].distanceTo(axis[Math.min(j+1,axis.length-1)]))
    for(let k=0;k<=sides;k++) {
      const a=TAU*k/sides,c=Math.cos(a),s=Math.sin(a)
      const normal=u.clone().multiplyScalar(c).addScaledVector(w,s)
      const groove=Math.sin(a*5+distance*1.3+seed)
      const flute=Math.cos(a*3-distance*2+seed)
      const fissure=leader?Math.sin(a*19+Math.sin(a*3+distance*5)+distance*2.4):0
      const collar=leader?Math.exp(-((distance-2.59)**2)*13)*.095:0
      const relief=.048*groove+.037*flute+rise*.23*Math.sin(a*7+.4)+.017*fissure+collar
      const p=center.clone().addScaledVector(normal,radius*(1+relief))
      normal.addScaledVector(dir,taper)
      if(leader) {
        const slope=.18*Math.cos(a*5+distance*1.3+seed)-.11*Math.sin(a*3-distance*2+seed)
        normal.addScaledVector(u,s*slope).addScaledVector(w,-c*slope)
      }
      normal.normalize()
      const ao=(1-.42*rise)*(1+.088*groove+.064*fissure)*(leader?1.04:.93)
      barkColor.setRGB(ao*(1-.17*rise),ao,ao*(1-.26*rise))
      const index=m.vertex(p,normal,barkColor,k/sides,distance/(leader?1.22:1.14)+seed)
      const f=index-sides-1
      if(j&&k)m.indices.push(f-1,f,index,f-1,index,index-1)
    }
  }
}

/** A leaf, terminal shoot or entire branch according to projected size.
 * Fold the spray along the rachis. Across the fold either blade tilts away
 * from the centre, breaking the long straight edges of a pair of triangles.
 * Normals resolve the nearest cluster and the crown instead of the sheet. */
function spray(m:Model,hub:V,root:V,direction:V,span:number,tile:number,roll:number,
               light:number,fold=false,variant=0) {
  const dir=direction.clone().normalize()
  const x=dir.clone().cross(Math.abs(dir.y)>.98?east:up).normalize().applyAxisAngle(dir,roll)
  const n=x.clone().cross(dir)
  if(n.y<0)n.negate()
  const blade=tile===0, part=blade?.5:1
  const ox=blade?(variant%2)*.5:0,oy=blade?Math.floor(variant/2)*.5:0
  const base=m.tags.length
  const width=span*(blade?.93:tile===4?1.08:1.05)
  const flip=roll<0
  function add(u:number,t:number) {
    const edge=u-.5
    const p=root.clone().addScaledVector(dir,(t-(blade?.05:.017))*span)
      .addScaledVector(x,edge*width)
    // The central ridge is registered to the base of the scanned twig.
    // Even at distance use a non-planar diagonal across each spray.
    const curl=fold?(edge===0?.125*t:-.052-.041*t):edge*(.074-.34*t)
    p.addScaledVector(n,(curl-(fold?.12*t*t:0))*(.42+.58*t)*span)
    const radial=v(p.x*.287,.45+(p.y-6.28)*.237,p.z*.287)
    const normal=p.clone().sub(hub).multiplyScalar(tile===4?.17:.49)
      .add(radial).addScaledVector(n,blade?.76:.25).addScaledVector(dir,.1).normalize()
    const exposed=clamp((p.x*p.x+p.z*p.z)*.062+(p.y-5.15)*.23,0,1)
    const ao=light*(.51+.58*exposed)*(.77+.32*t)*(1+.052*edge)
    leafColor.setRGB(ao*(.94+.105*exposed),ao,ao*(1.13-.13*exposed))
    const tx=(tile+ox+part*(.007+.986*(flip?1-u:u)))/5
    const ty=.5+(oy+part*(.006+.988*t))*.5
    m.vertex(p,normal,leafColor,tx,ty,1)
  }
  add(0,0);add(0,1)
  if(fold){add(.5,0);add(.5,1)}
  add(1,0);add(1,1)
  for(let j=base;j<m.tags.length-2;j+=2)m.indices.push(j,j+2,j+3,j,j+3,j+1)
}

/** All four distances use the same scaffold. The two crown habits and their
 * bark and leaf species are selected per instance in the vertex stage. */
export function tree(level:Level,scaffold=false) {
  const hero=level===-1, near=level<=0
  const m=new Model(), plan=rng(29398), twig=rng(63047), leaf=rng(36298)
  // Each persistent bough changes detail in a different part of the
  // transition, in the same order on all meshes. The trunk switches
  // once at the midpoint. Branch IDs stay constant over whole triangles.
  const boughStarts:number[]=[]
  const center=[
    v(0,-.022,0),v(.004,.11,-.012),v(.017,.29,-.011),v(.015,.59,-.002),
    v(-.024,1.01,.029),v(-.081,1.66,.067),v(-.096,2.04,.114),v(-.088,2.42,.139),
    v(-.024,2.77,.138),v(.037,3.13,.097),v(.071,3.44,.01),v(.155,3.92,-.137),
    v(.24,4.45,-.109),v(.15,4.78,-.046),v(-.05,5.19,.062),v(-.28,5.94,.17),
    v(-.316,6.25,.12),v(-.234,6.77,.043),v(-.08,7.22,-.09),v(.18,7.85,-.166)
  ]
  const radii=[.346,.28,.231,.204,.19,.186,.182,.193,.182,.166,.159,.145,.133,.117,.095,.078,.066,.053,.039,.021]
  const indices=hero?center.map((_,i)=>i):level===0?[0,2,4,7,9,11,13,15,17,19]:level===1?[0,7,12,17]:scaffold?[0,7,12,15,17,19]:[0,14]
  wood(m,indices.map(i=>center[i]),indices.map(i=>radii[i]),hero?32:level===0?13:level===1?7:4,.43,true)
  if(hero) {
    for(let i=0;i<7;i++) {
      const a=TAU*i/7+.126*twig(),r=.29+.19*twig()
      wood(m,[polar(a,.085,.36+.31*twig()),polar(a-.054,.204,.182),polar(a+.023,r*.77,.035),
        polar(a+.14,r,-.041)],[.089,.088,.058,.021],7,twig())
    }
    // Short lateral growth behind the branch collars and a few exposed
    // broken spurs. Their tips cast fine, irregular shadows onto the stem.
    const suckers=rng(498732)
    for(const [id,ang] of [[7,.84],[10,-1.17],[11,2.58],[13,1.56],[15,3.27],[17,2.15]]) {
      const root=center[id],out=polar(ang)
      const knot=root.clone().addScaledVector(out,.185).addScaledVector(up,.071)
      const shoot=knot.clone().add(polar(ang-.14,.12,.13))
      const end=shoot.clone().add(polar(ang+.26,.14,.32+suckers()*.23))
      wood(m,[root,knot,shoot,end],[.036,.022,.01,.003],5,.39)
      for(let j=0;j<7;j++) {
        const p=mix(shoot,end,j/6)
        const ray=polar(ang+2.4*j,.76,suckers()-.32)
        spray(m,knot,p,ray,.096+.052*suckers(),0,suckers()-.5,.85,true,j%4)
        if(j%3===0)spray(m,knot,p,ray,.29+suckers()*.17,1,suckers()-.5,.89,true)
      }
    }
    // Short, callused pruning stubs under the first live scaffold.
    for(const [j,a] of [[6,-.6],[8,2.7],[10,-2.1],[12,1.3]]) {
      const b=center[j],c=b.clone().add(polar(a,.183,.123)),end=c.clone().add(polar(a,.025,.013))
      wood(m,[b,c,end],[.079,.054,.041],9,.8)
      const dir=end.clone().sub(c).normalize()
      const start=m.tags.length,u=dir.clone().cross(up).normalize(),w=dir.clone().cross(u)
      for(let k=0;k<9;k++) {
        const theta=k*TAU/9
        const p=end.clone().addScaledVector(u,.041*Math.cos(theta)).addScaledVector(w,.041*Math.sin(theta))
        m.vertex(p,dir,barkColor.setRGB(1.45,1.17,.94),.44+.025*Math.cos(theta),.51+.025*Math.sin(theta))
        if(k>1)m.indices.push(start,start+k-1,start+k)
      }
    }
  }

  // Stagger the scaffold limbs around three overlapping layers. The two
  // lower layers spread over the street, with a smaller crown above the
  // central leader. Plan and detail have independent seeds, so omitted
  // twigs never change a larger limb when switching meshes.
  for(let k=0;k<12;k++) {
    boughStarts.push(m.tags.length)
    const layer=k<5?0:k<9?1:2
    const a=k*TAU/(5-layer)+layer*2.14+.23*plan()
    const f=k/11,main=polar(a),side=polar(a+Math.PI/2)
    const start=center[k+7]
    const reach=[2.73,2.4,1.13][layer]+.58*(plan()-.5)
    const high=[5.03,6.52,7.78][layer]+.72*(plan()-.5)
    const hub=polar(a,reach,high)
    const end=hub.clone().addScaledVector(main,.22)
    const elbow=mix(start,end,.56).addScaledVector(side,.41*plan()-.19)
    elbow.y+=.16+plan()*.36
    const knee=mix(start,elbow,.41).addScaledVector(main,-.129).addScaledVector(side,.13*Math.sin(a*4.8))
    knee.y+=.087*Math.cos(a*5+f)
    const crook=mix(elbow,end,.48).addScaledVector(side,.38*plan()-.21)
    crook.y+=.13-plan()*.38
    const r=.129-.074*f,shade=.92+.33*plan()

    if(level===2) {
      if(scaffold){
        // The leafy atlas hides the skeleton of a healthy distant tree.
        // Splintered limbs must still connect after leaves burn away.
        const fork=mix(elbow,end,.57).addScaledVector(side,(k%2?.41:-.62))
        const tip=fork.clone().addScaledVector(main,.58).addScaledVector(side,k%2?.39:-.63)
        tip.y+=.34+.46*Math.sin(k*3.74)
        wood(m,[start,elbow,end],[r*1.33,r*.81,.019],3,.43)
        wood(m,[elbow,fork,tip],[r*.69,r*.37,.012],3,.23)
        // Avoid consuming a different random sequence on the next branch.
        leaf();leaf();leaf()
        continue
      }
      // The far atlas contains the whole leafy crown of a bough. Overlap
      // sloping shoulders and tuck their tops into the central leader.
      // Keep upright silhouettes at the perimeter and shallow angles at
      // the apex, where a drone would see through vertical faces.
      const elevation=[1.11,2.45,1.77][layer]+.31*(leaf()-.5)
      const dir=polar(a,Math.cos(elevation),Math.sin(elevation))
      const point=polar(a,[1.83,1.65,.36][layer],high+[.57,.61,-1.36][layer])
      const span=[4.46,5.13,6.34][layer]+leaf()*.41
      const base=point.clone().addScaledVector(dir,-span*.473)
      spray(m,hub,base,dir,span,4,(leaf()-.5)*.51,shade*.79)
    } else if(hero) {
      const fork=mix(crook,end,.54).addScaledVector(main,.07)
      const flare=mix(start,knee,.39).addScaledVector(side,-.033)
      wood(m,[start,flare,knee,elbow,crook,fork,end],[r*1.38,r*1.17,r*.89,r*.76,r*.47,r*.28,.009],9,twig())
    } else if(near) wood(m,[start,knee,elbow,crook,end],[r*1.22,r*.95,r*.73,r*.42,.01],6,.47)
    else wood(m,[start,elbow,end],[r*1.14,r*.74,.016],4,.7)

    if(near) {
      // A few exposed leaders carry sparse new growth beyond the canopy.
      // Keep the twigs above the pedestrian clearance of the first fork.
      const shoot=end.clone().addScaledVector(main,.71)
        .addScaledVector(side,.39*Math.sin(a*3.2))
      shoot.y+=layer===2?1.42:.13+.67*Math.sin(a*6.5)
      const bud=shoot.clone().add(polar(a+.54,.23,.31))
      if(hero) {
        const bend=mix(end,shoot,.5).addScaledVector(side,.163)
        wood(m,[end,bend,shoot,bud],[.015,.009,.004,.0013],3,.44)
        for(let i=0;i<5;i++) {
          const at=mix(shoot,bud,(i+1)*.2)
          const ray=polar(a+2.39*i,.76,.52*Math.sin(i*1.74))
          spray(m,hub,at,ray,.112,0,Math.sin(a+i),shade,false,i%4)
        }
      } else wood(m,[end,shoot],[.015,.003],3,.44)
      spray(m,hub,shoot,bud.clone().sub(shoot),.43,1,Math.cos(a*4),shade)
    }

    for(let j=0;j<4;j++) {
      const sign=j%2?-1:1
      const root=j<2?elbow:j===2?crook:end
      const tip=hub.clone().addScaledVector(side,sign*(j<2?.79:.49)*(.91+.34*plan()))
        .addScaledVector(main,(j<2?-.52:.38)+.37*plan()-.19)
      tip.y+=[-.29,.48,.41,-.25][j]+.45*(plan()-.5)
      const bend=mix(root,tip,.52).addScaledVector(side,.26*plan()-.13)
      bend.y+=.21-plan()*.34
      if(level===2)continue
      const d=tip.clone().sub(hub).normalize()
      const heading=tip.clone().sub(root).normalize()
      const radius=(.049-.016*f)*(1-j*.142)
      const shoots=rng(7831+k*97+j*501)
      const roll=(shoots()-.5)*3.11
      // Split the distal silhouette into small angled forks. Keep
      // broader leaf groups inside where they shade the inner wood.
      const knuckle=mix(bend,tip,.53).addScaledVector(side,sign*.073)
      knuckle.y+=.061
      if(level===1) {
        wood(m,[root,tip],[radius,.008],3,.29)
        spray(m,hub,bend,polar(a,-.73,.53),1.65,3,roll,shade*.8)
      } else {
        wood(m,[root,bend,knuckle,tip],[radius,radius*.74,radius*.48,.008],hero?5:3,.29)
        const inner=heading.clone().addScaledVector(up,.53).addScaledVector(main,-.52)
        spray(m,hub,bend,inner,1.24,2,roll+1.31,shade*.86,hero)
        if(j<2)spray(m,hub,elbow,polar(a,-.87,.52),1.46,2,roll,shade*.77,true)
      }

      // The same terminals emerge on each of the closer meshes. Only
      // the amount of wood, petiole and leaf geometry varies by level.
      for(let i=0;i<4;i++) {
        const base=i===0?bend:i===1?knuckle:tip
        const ray=polar(a+sign*(i-1.7)*1.67,.73,shoots()*1.59-.82)
          .addScaledVector(d,.44).addScaledVector(up,.13).normalize()
        const length=.56+.45*shoots()
        const bud=base.clone().addScaledVector(ray,length)
        const knee=mix(base,bud,.42).addScaledVector(side,shoots()*.223-.135)
        knee.y+=.153*shoots()
        const join=mix(knee,bud,.52).addScaledVector(main,shoots()*.16-.077)
        const spin=(shoots()-.5)*2.99
        const lum=shade*(.85+.31*shoots())
        const lateral=ray.clone().cross(up).normalize()
        const left=ray.clone().addScaledVector(lateral,-.76).addScaledVector(up,.08)
        const right=ray.clone().addScaledVector(lateral,.88).addScaledVector(up,.12)
        if(level===1) {
          spray(m,hub,base,left,1.26,2,spin+.74,lum*.89)
          spray(m,hub,knee,right,.74+.28*length,2,spin-.89,lum)
          continue
        }
        if(!hero) {
          wood(m,[base,knee,bud],[.019,.011,.003],3,.82)
          spray(m,hub,base,left,1.08,2,spin+1.46,lum*.91,true)
          spray(m,hub,knee,right,.83,2,spin-.83,lum,true)
          spray(m,hub,bud,ray,.52,1,spin,lum,true)
          spray(m,hub,join,left,.49,1,spin-.71,lum*.91)
          continue
        }
        wood(m,[base,knee,join,bud],[.019,.012,.007,.003],3,twig())
        spray(m,hub,base,left,.91,2,spin+1.46,lum*.91,true)
        spray(m,hub,knee,right,.72,2,spin-.83,lum,true)
        spray(m,hub,join,left,.45,1,spin+.74,lum,true)
        if(i!==2)spray(m,hub,bud,ray,.42,1,spin,lum,true)

        // Shoots fork again at the last node. Alternate the petioles
        // along both internodes and turn the leaf blades toward the sky.
        const terminal=join.clone().addScaledVector(right,.289+twig()*.125)
        wood(m,[join,terminal],[.005,.0017],3,twig())
        for(let t=0;t<12;t++) {
          const stem=t<6?bud:terminal
          const at=mix(join,stem,.18+(t%6)*.162)
          const angle=a+t*2.392+leaf()*.32
          const dir=polar(angle,.93,leaf()*1.36-.77).addScaledVector(ray,.46)
          const length=.079+.062*leaf()
          const light=lum*(.77+.61*leaf())
          spray(m,hub,at,dir,length,0,(leaf()-.5)*1.92,light,t%3!==0,t%4)
        }
      }
    }
  }
  const geometry=m.build()
  const order=new Uint8Array(m.tags.length).fill(128)
  for(let i=0;i<boughStarts.length;i++) {
    const rank=(i*5)%12
    order.fill(19+rank*19,boughStarts[i],boughStarts[i+1])
  }
  geometry.setAttribute('bough',new T.Uint8BufferAttribute(order,1,true))
  return geometry
}

export { foliage, transitions } from './canopy'
