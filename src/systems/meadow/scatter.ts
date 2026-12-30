import {Color,Frustum,Matrix4,Quaternion,Sphere,Vector3} from 'three'
import {clamp,rng} from '../../core/math'
import type {Context,Hit} from '../../core/types'
import type {PlantRenderer} from './specimens'
import type {Site} from '../streets/layout'
import {bounds,clearing,edge,footway,ground,inWood,planting,smooth} from './trail'

export interface ObjectSite {
  type:string; x:number; z:number; y:number; r:number; yaw:number; shade:number;size:number
  dist:number; alive:boolean; leafy:boolean; stable:boolean; dry:boolean; id:number
  cc:number; dd:number; tt:number
}

export function ecology(sites:Site[]){
  const rand=rng(1917248),items:ObjectSite[]=[]
  const tau=2*Math.PI
  const stone=/^(shale|rock|ledge|boulder|stone|stump|log|root)$/
  function grow(type:string,x:number,z:number,r:number,yaw=rand()*tau,depth=0){
    if(!inWood(x,z)||edge(x,z)<.33)return
    const leafy=!stone.test(type)
    const big=type==='boulder'||type==='stone'
    const dry=type==='straw'||type==='tuft'||type==='long'
    const y=ground(x,z)-r*depth
    const a:ObjectSite={type,x,z,y,yaw,r,shade:.74+.58*rand(),size:big?1.8:leafy?.68:.93,
      dist:0,alive:true,leafy,stable:big||type==='stump'||type==='root',
      dry,id:items.length,cc:0,dd:0,tt:0}
    items.push(a)
  }
  function knot(x:number,z:number,amount:number,h:number){
    for(let i=0;i<amount;i++){
      const theta=rand()*tau,range=.19+1.97*Math.sqrt(rand())
      const px=x+range*Math.cos(theta),pz=z+range*Math.sin(theta)
      if(footway(px,pz)<1.05)continue
      const roll=rand()
      grow(roll<.23?'fern':roll<.57?'bracken':'filix',px,pz,h*(.47+1.05*rand()),rand()*tau,.01)
    }
  }
  function grove(x:number,z:number,amount:number,h:number){
    for(let i=0;i<amount;i++){
      const a=rand()*tau,r=.17+2.74*Math.sqrt(rand())
      const X=x+Math.cos(a)*r,Z=z+Math.sin(a)*r
      if(footway(X,Z)<1.24)continue
      const k=rand()
      const plant=k<.3?'nettle':k<.71?'sorrel':'broadleaf'
      grow(plant,X,Z,h*(.66+1.128*rand()),rand()*tau,.012)
    }
  }
  const trees=sites.filter(s=>s.native)
  for(const t of trees){
    const a=rand()*tau
    if(rand()<.62)grow('root',t.x+.32*Math.sin(a),t.z+.32*Math.cos(a),.79+rand()*.76,-a,.019)
    if(rand()<.72)knot(t.x,t.z,4+Math.floor(6*rand()),1.04)
    if(rand()<.39)grow('sprig',t.x+.71,t.z-.21,2.1+rand(),a,.014)
  }
  for(let n=0;n<142;n++){
    const u=360+rand()*96,v=156+rand()*181
    if(footway(u,v)<3.13||clearing(u,v)>.61||trees.some(t=>(t.x-u)**2+(t.z-v)**2<3.5))continue
    const kind=rand()
    if(kind<.53){
      const k=rand()
      grow(k<.23?'boulder':k<.48?'stone':'shale',u,v,.54+.91*rand(),rand()*tau,.042)
      for(let i=0;i<4;i++){
        const x=u+rand()*4-2,z=v+rand()*4-2
        if(footway(x,z)>1.11)grow(i%2?'rock':'ledge',x,z,.24+.81*rand(),rand()*tau,.12)
      }
    }else if(kind<.75)grow('log',u,v,.83+rand()*.54,rand()*tau,.036)
    else grow('stump',u,v,.91+rand()*1.14,rand()*tau,.046)
    knot(u,v,4+Math.floor(7*rand()),1.19)
  }
  // Broad, overlapping drifts leave natural breaks along the glade.
  for(let n=0;n<1540;n++){
    const u=360+rand()*98,v=155+rand()*183
    const f=planting(u,v),open=clearing(u,v)
    if(f>.44&&rand()<.123)knot(u,v,5,1.14)
    const blossom=open>.32||f<.36
    for(let i=0;i<(blossom?9:5);i++){
      const x=u+rand()*3-1.5,z=v+rand()*3-1.5
      if(footway(x,z)<.81)continue
      const q=rand()
      if(blossom&&q<.48){
        const name=q<.168?'buds':q<.26?'daisy':q<.39?'crown':'dandelion'
        grow(name,x,z,1.51+rand()*1.58)
      }else grow(q<.26?'rush':q<.46?'long':q<.72?'straw':q<.83?'herb':'tuft',x,z,1.55+rand()*1.87)
    }
  }
  // Seed the margins with clumped woodland plants. Keep the meadow's
  // tall stems on sunlit ground, away from the center of the worn track.
  for(let n=0;n<740;n++){
    const x=360+rand()*97,z=155+rand()*183
    if(footway(x,z)<1.47)continue
    const f=planting(x,z),wild=clearing(x,z)
    if(wild>.24){
      const density=5+Math.floor(6*rand())
      for(let k=0;k<density;k++){
        const X=x+(rand()-.5)*4.03,Z=z+(rand()-.5)*3.56
        if(footway(X,Z)<.98)continue
        grow(rand()<.46?'ray':'sunburst',X,Z,1.49+rand()*1.84,rand()*tau,.001)
      }
    } else if(f>.542){
      if(rand()<.67)knot(x,z,6+Math.floor(6*rand()),1.66)
      if(rand()<.65)grove(x,z,9,1.76)
      if(rand()<.37||x<373)for(let j=0;j<3;j++){
        grow(j===0?'bush':'scrub',x+rand()*1.43,z+rand()*1.43,(x<375?1.8:1.04)*(.61+.79*rand()),rand()*tau,.052)
      }
    }
  }
  for(const [x,z] of [[385,271],[391,266],[385,269],[398,200],[395,201],[396,196],[401,247],[413,239],[389,278]]){
    knot(x,z,13,2.11)
    grove(x,z,7,1.87)
  }
  // Irregular blackberry and elder stands. Never close the sight line
  // along either of the two footpaths or the sunniest part of the glade.
  for(let n=0;n<255;n++){
    const west=n<167
    const x=west?364+rand()*32:380+rand()*74,z=162+rand()*172
    if(footway(x,z)<3.1||clearing(x,z)>.17)continue
    const energy=(west?1.27:1)*(.7+.56*rand())
    if(planting(x,z)<.328&&!west)continue
    for(let k=0;k<4;k++){
      const X=x+(rand()-.5)*5.17,Z=z+(rand()-.5)*5.17
      const radius=energy*(1.04+1.56*rand())
      const reach=footway(X,Z)
      if(reach<=radius*.74+1.14)continue
      // Mature bushes at the shaded park boundary become knee-high
      // communities on the dry berms around the two fern groves.
      const berm=Math.min(
        Math.hypot((X-399)*.92,Z-199)-9,
        Math.hypot(X-386,Z-269)-9,
        Math.hypot(X-391,Z-260)-8
      )
      const margin=smooth(reach,2.67,7.56)*smooth(berm,-.23,5.18)
      const vigor=.062+.62*margin+.279*margin*smooth(X,390,372)
      grow('sapling',X,Z,radius*vigor,rand()*tau,.047)
    }
  }
  return items
}

export function scatter(ctx:Context,draw:PlantRenderer){
  const sites:Site[]=ctx.root.getObjectByName('streets')?.userData.sites??[]
  const items=ecology(sites)
  const {left,right,north,south}=bounds
  const low=ctx.tier==='low'||ctx.mobile
  const queue:ObjectSite[]=[]
  const tint=new Color(),frustum=new Frustum(),bounds3=new Sphere(),matrix=new Matrix4()
  const last=new Vector3(Infinity,0,0),look=new Quaternion()
  let aspect=0,lens=0,dirty=true,disposed=false
  for(const o of items){
    if(!o.stable||o.type==='root')continue
    const part=o.type==='stump'?.46:.67
    ctx.props?.put(o.x,o.z,o.yaw,part*2*o.r,part*2*o.r,o.y+o.r*(o.type==='stump'?.312:.73),
      ()=>!disposed&&o.alive)
  }
  function damage(hit:Hit) {
    const {x,z,radius:r,energy:e,type}=hit
    if(x+r<left||x-r>right||z+r<north||z-r>south||e<.09)return
    const thermal=type==='burn'||type==='lightning'||type==='meteor'||type==='atomic'
    for(const o of items){
      if(!o.alive)continue
      const dx=o.x-x,dz=o.z-z,d2=dx*dx+dz*dz
      if(d2>=r*r||d2<(hit.innerRadius??0)**2)continue
      const force=e*(1.-Math.sqrt(d2)/(hit.reach??r))
      if(ctx.groundDamage?.(o.x,o.z)!==undefined||(o.leafy&&force>.18)||(o.stable&&force>1.18&&type!=='wave')){
        o.alive=false;dirty=true
      }else if(!o.stable&&!o.leafy&&force>.25){
        const along=type==='wave'&&hit.dx!==undefined?Math.atan2(hit.dz??0,hit.dx):Math.atan2(dz,dx)
        o.cc=along+(type==='singularity'?Math.PI:0);o.dd=Math.min(13,force*(type==='quake'?.72:6.4))
        o.tt=ctx.frame.time
        dirty=true
      }else if(thermal&&force>.086)dirty=true
    }
  }
  function update(){
    const camera=ctx.camera,eye=camera.position
    if(!dirty&&last.distanceToSquared(eye)<.19&&1-Math.abs(look.dot(camera.quaternion))<.00052&&
      camera.aspect===aspect&&lens===camera.fov)return false
    draw.begin()
    dirty=false;last.copy(eye);look.copy(camera.quaternion)
    aspect=camera.aspect;lens=camera.fov
    camera.updateWorldMatrix(true,false)
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    queue.length=0
    for(const o of items){
      if(!o.alive||o.type==='sapling'&&o.r<.29)continue
      const dx=o.x-eye.x,dz=o.z-eye.z
      const d=dx*dx+dz*dz+(o.y-eye.y)**2
      const far=o.type==='sapling'?76:o.type==='bush'||o.type==='scrub'?48:
        o.leafy?(o.type==='fern'||o.type==='bracken'||o.type==='filix'?29:16):(o.stable?84:41)
      if(d>(far*(low?.79:1))**2)continue
      bounds3.center.set(o.x,o.y+.32,o.z)
      bounds3.radius=1.12+o.size*o.r+o.dd
      if(!frustum.intersectsSphere(bounds3))continue
      o.dist=Math.sqrt(d)
      queue.push(o)
    }
    queue.sort((a,b)=>a.dist-b.dist)
    for(const o of queue) {
      const d=o.dist
      let type=o.type
      if(type==='fern'&&d>(low?6:10))type='bracken'
      if(type==='bracken'&&d>(low?11:15))type='filix'
      const beam=(.97+.09*Math.cos(o.x*4.6+o.z))*o.shade
      let y=o.y,x=o.x,z=o.z,yaw=o.yaw,tilt=0
      let scale=o.r
      if(type==='sapling'){
        const tier=d<(low?7:11)?0:d<(low?19:26)?1:2
        const variety=o.id%2
        const scale=o.r*(1.-smooth(d,low?36:44,low?60:76))
        tint.setRGB(.973+.223*beam,.711+.061*beam,.906+.195*beam).multiplyScalar(.722+.184*beam)
        if(scale>.017)draw.set('sapling'+tier+variety,x,y,z,yaw,scale,scale*(.68+.61*o.shade),scale,tint)
        continue
      }
      if(o.leafy){
        const shrub=type==='bush'||type==='scrub'
        scale*=1.-smooth(d,shrub?25:type==='filix'?14:9,shrub?48:type==='filix'?29:16)
        if(type==='filix'||type==='bracken'||type==='fern')scale*=1.28
        const C=clearing(x,z)
        const straw=o.dry?clamp(.23+.68*C+.24*o.shade,0,1):0
        const leaf=type==='fern'||type==='bracken'||type==='filix'
        tint.setRGB((leaf?1.079:1.18)+.54*straw,(leaf?1.32:1.26)-.16*straw,(leaf?.82:.954)+.039*straw)
        tint.multiplyScalar(beam)
      }else{
        tint.setScalar((o.type==='root'?1.77:1.31)*beam)
        if(o.dd){
          const t=clamp((ctx.frame.time-o.tt)/1.261,0,1)
          const drift=o.dd*(2*t-t*t)
          x+=Math.cos(o.cc)*drift;z+=Math.sin(o.cc)*drift
          yaw+=t*o.dd*.49;tilt=.43*Math.sin(Math.PI*t)
          y=(ctx.groundDamage?.(x,z)??ground(x,z))+(o.y-ground(o.x,o.z))+Math.sin(Math.PI*t)*o.dd*.3
          if(t<1)dirty=true
        }
      }
      let height=scale
      if(type==='buds'||type==='daisy'){
        height*=3.11
        scale*=1.363
      }else if(type==='sunburst'||type==='ray')height*=1.89
      if(scale>.013)draw.set(type,x,y,z,yaw,scale,height,scale,tint,tilt)
    }
    return true
  }
  return {update,damage,items,invalidate(){dirty=true},reset(){
    for(const o of items){o.alive=true;o.dd=0;o.tt=0}
    dirty=true
  },dispose(){disposed=true;items.length=0;queue.length=0}}
}
