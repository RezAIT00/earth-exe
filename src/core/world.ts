import { ShaderChunk, Scene, Group, InstancedMesh, PerspectiveCamera, Vector2, Vector3, Color, type WebGLRenderer } from 'three'
import type { Context, Frame, Hit, MapData, Power, SimEvent, System, Tier, XZ } from './types'
import { airPathGLSL } from './air'
import { PropGrid } from './props'
import {loadForest,surveyReady,woodland} from '../systems/forest'
import { clamp } from './math'
import {surface as paneSurface} from '../systems/powers/shatter/surface'
import {skylineCapture, type SkylineCapture} from '../systems/sky/glass'
import {reflections, type ReflectionSystem} from './reflections'
import { visuals } from '../systems/powers'
import { Landforms } from '../systems/scars/landforms'
import { Director, effectRadius, FIXED } from './disasters'
import { Playback, record, type Recording } from './replay'
import {scenePose,cueTick,type SkylineShot} from './scenes'
import {incomingWave} from './coast'
import {DetailStream} from './detail'
import { prepareHomes } from '../systems/homes/layout'
import { neighborhood } from './neighborhood'
import { prepareCity } from './city'
import { OrbitRig } from './orbit'
import { horizon, fetchHorizon } from './horizon'
import { evacuationRoute, Rescue, type Route, type RescueResult } from './escape'
import sky from '../systems/sky'
import { solarDirection } from '../systems/sky/weather'
import water, {type WaterSystem} from '../systems/water'
import flood from '../systems/flood'
import spindrift from '../systems/spindrift'
import coachwork from '../systems/coachwork'
import {offline} from './catalog'
import {loadSkylight} from '../systems/landmarks/skylight'
import landmarks, { prepareLandmarks } from '../systems/landmarks'
import ground from '../systems/ground'
import scars from '../systems/scars'
import bridges, {prepareBridges} from '../systems/bridges'
import marina from '../systems/marina'
import botany from '../systems/botany'
import facades from '../systems/facades'
import { loadArchitecture } from '../systems/facades/architecture'
import roofs from '../systems/roofs'
import { orthophoto } from './orthophoto'
import { fetchOutskirts, outskirts } from '../systems/outskirts'
import streets from '../systems/streets'
import traffic from '../systems/traffic'
import streetlight from '../systems/streetlight'
import shops from '../systems/shops'
import crowds, {type CrowdSystem} from '../systems/crowds'
import fracture from '../systems/fracture'
import debris from '../systems/debris'
import fire from '../systems/fire'
import storms from '../systems/storms'
import anomaly from '../systems/anomaly'
import post, { type CityPost } from '../systems/post'
import walk, { type Walk } from '../systems/walk'
import audio, {type AudioSystem} from '../systems/audio'

export interface Preferences {quality:'auto'|Tier; volume:number; muted:boolean; motion:boolean; sensitivity:number; day:number; speed:number; post:boolean}
export function makeFrame():Frame {
  return {dt:0,time:0,realDt:0,realTime:0,paused:true,speed:1,mode:'orbit',disasters:[],daylight:1,wind:new Vector2(6,-2),
    sun:solarDirection(1,new Vector3()),shake:0,reducedMotion:false,muted:true,volume:.74}
}
export interface Stats {down:number; hurt:number; floors:number; cost:number; heat:number}
interface Boot {renderer:WebGLRenderer;map:MapData;tier:Tier;mobile:boolean;signal:AbortSignal; progress:(n:number,name:string)=>void}
const forward=new Vector3()
// Keep the clear air around the camera while distant boroughs disappear into
// the marine layer. All Three materials share the same optical distance.
if(!ShaderChunk.fog_fragment.includes('opticalDepth')){
  ShaderChunk.fog_fragment=ShaderChunk.fog_fragment
    .replace('float fogFactor = 1.0 - exp(', `float opticalDepth=${airPathGLSL('vFogDepth')}; float fogFactor = 1.0 - exp(`)
    .replace('vFogDepth * vFogDepth','opticalDepth * opticalDepth')
}
const next=()=>new Promise<void>(resolve=>setTimeout(resolve,0))

export class World {
  ctx:Context
  frame:Frame=makeFrame()
  rig:OrbitRig
  director:Director
  systems:System[]=[]
  post!:CityPost
  probe?:ReflectionSystem
  skyline?:SkylineCapture
  walk!:Walk
  water!:WaterSystem
  crowd!:CrowdSystem
  audio!:AudioSystem
  route?:Route
  rescue?:Rescue
  actionLog:Recording[]=[]
  playback?:Playback
  report:Stats={down:0,hurt:0,floors:0,cost:0,heat:0}
  notices:(text:string)=>void=()=>{}
  finished:(result:RescueResult)=>void=()=>{}
  missionStep:(n:number)=>void=()=>{}
  private hits:Hit[]=[]
  private residue=0
  private systemsWithSteps:Required<Pick<System,'step'>>[]=[]
  private systemsWithUpdate:Required<Pick<System,'update'>>[]=[]
  private systemsWithEvent:Required<Pick<System,'onEvent'>>[]=[]
  private dead=false
  private tick=0
  private nextStats=0
  private lastReset=0
  private active=false
  private postAvailable=true
  readonly timings:Record<string,number>={}
  private constructor(opts:Boot,prepare:(map:MapData)=>void){
    const {renderer,tier,mobile,map}=opts,scene=new Scene(),root=new Group()
    const scope=structuredClone(map)
    prepareBridges(scope)
    prepareLandmarks(scope)
    prepare(scope)
    prepareHomes(scope)
    const city=prepareCity(scope)
    if(!city.buildings.length)throw Error('No usable buildings in this district.')
    const camera=new PerspectiveCamera(48,innerWidth/innerHeight,.35,14000)
    scene.background=new Color('#ccd5d9')
    scene.add(root);root.name='District'
    this.ctx={renderer,scene,root,camera,city,tier,mobile,props:new PropGrid(),canvas:renderer.domElement,frame:this.frame,
      emit:this.emit,hit:h=>{if(this.hits.length<512)this.hits.push(h)},
      shake:x=>{if(!this.frame.reducedMotion)this.frame.shake=Math.max(this.frame.shake,Math.min(1,x))},
      waterHeight:(x,z)=>this.water?.height(x,z)??-1.8}
    this.rig=new OrbitRig(renderer.domElement,camera,city)
    this.rig.onInput=()=>this.follow(false)
    this.rig.update(this.frame)
    this.director=new Director(this.ctx)
  }
  get city(){return this.ctx.city}
  get camera(){return this.ctx.camera}
  get clockTick(){return this.tick}
  private add<T extends System>(name:string,create:(ctx:Context)=>T):T {
    const t=performance.now()
    const system=create(this.ctx)
    this.timings[name]=Math.round((performance.now()-t)*10)/10
    this.systems.push(system)
    if(system.step)this.systemsWithSteps.push(system as Required<Pick<System,'step'>>)
    if(system.update)this.systemsWithUpdate.push(system as Required<Pick<System,'update'>>)
    if(system.onEvent)this.systemsWithEvent.push(system as Required<Pick<System,'onEvent'>>)
    return system
  }
  static async create(opts:Boot) {
    const {signal,progress}=opts
    let w:World|undefined
    const detail=new DetailStream()
    const forest=loadForest(opts.mobile||opts.renderer.capabilities.maxTextureSize<4096?'low':opts.tier)
    const district=opts.map.id==='evanston'
    const habitat=import('../systems/meadow').then(async m=>{
      const bank=await m.loadWoodland(opts.mobile||opts.tier==='low'||opts.renderer.capabilities.maxTextureSize<3072,signal,!district,detail.ready)
      return bank?{bank,make:district?m.meadow:m.avenues}:undefined
    }).catch(e=>{console.warn('Vegetation fallback',e);return undefined})
    let planted=false,landscaped=false
    const backdrop=fetchOutskirts(opts.map.id,signal)
    const bake=fetchHorizon(opts.map.id,signal,opts.mobile||opts.tier==='low'||opts.renderer.capabilities.maxTextureSize<3072)
    const ambient=!district&&offline(opts.map.id)?loadSkylight(opts.map.id,opts.tier,signal):undefined
    const materials=loadArchitecture(opts.tier).catch(e=>console.warn('Local material sheets unavailable',e))
    let attached=false
    async function stage(n:number,label:string){
      signal.throwIfAborted(); progress(n,label)
      await next(); signal.throwIfAborted()
    }
    try {
      await stage(.18,'Surveying buildings')
      const places=await neighborhood(opts.map.id)
      signal.throwIfAborted()
      w=new World(opts,places.prepare)
      w.ctx.detail=detail
      const a=w.add.bind(w)
      await stage(.27,'Calculating light')
      a('sky',sky)
      a('fracture',fracture)
      w.ctx.landforms=a('landforms',ctx=>new Landforms(ctx.city))
      w.water=a('water',water)
      await stage(.34,'Laying streets')
      a('ground',ground)
      a('scars',scars)
      a('flood',flood)
      a('spindrift',spindrift)
      a('bridges',bridges)
      a('marina',marina)
      await stage(.44,'Assembling the skyline')
      await materials
      a('facades',facades)
      a('survey',orthophoto)
      const light=await ambient
      signal.throwIfAborted()
      a('landmarks',ctx=>landmarks(ctx,light))
      await stage(.55,'Detailing rooftops')
      a('roofs',roofs)
      await stage(.61,'Planting avenues')
      const [grove,studio]=await Promise.all([habitat,forest])
      signal.throwIfAborted()
      w.ctx.scannedTrees=surveyReady(studio,!!grove)
      a('streets',streets)
      a('botany',botany)
      a('shops',shops)
      places.attach(a)
      const habitatSystem=grove?a('meadow',ctx=>grove.make(ctx,grove.bank,studio?.images[3])):undefined
      landscaped=!!habitatSystem
      if(studio){a('woodland',ctx=>woodland(ctx,studio,habitatSystem?.timber));planted=true}
      await stage(.68,'Opening traffic')
      a('traffic',traffic)
      a('coachwork',coachwork)
      a('streetlight',streetlight)
      w.crowd=a('crowds',crowds)
      await stage(.75,'Connecting routes')
      w.route=evacuationRoute(w.city)
      w.walk=a('walk',walk)
      a('debris',debris)
      a('fire',fire)
      a('storms',storms)
      for(const [name,factory] of Object.entries(visuals))a(name,factory)
      a('anomaly',anomaly)
      w.audio=a('audio',audio)
      await stage(.81,'Building the horizon')
      const [ready,survey]=await Promise.all([bake,backdrop])
      const {fringe,id}=w.city.map
      // World creation can overlap a slow coastline request. Take the latest
      // immutable batch here and never replace geometry during play.
      if(fringe&&!fringe.background&&opts.map.fringe?.background)fringe.background=opts.map.fringe.background
      const silhouette=survey??(fringe?.count?{id,records:fringe.records,count:fringe.count}:undefined)
      signal.throwIfAborted()
      a('horizon',ctx=>horizon(ctx,ready,!!silhouette))
      if(silhouette)a('outskirts',ctx=>outskirts(ctx,silhouette))
      attached=true
      w.probe=a('reflections',reflections)
      w.skyline=a('skyline light',skylineCapture)
      w.post=a('post',post)
      w.postAvailable=w.post.enabled
      await stage(.89,'Preparing camera')
      w.resize(innerWidth,innerHeight,opts.renderer.getPixelRatio())
      w.frame.realDt=1/60
      for(const s of w.systemsWithUpdate)s.update(w.frame)
      await stage(.92,'Warming shaders')
      const {renderer,scene,camera}=w.ctx
      scene.updateMatrixWorld(true)
      // Compilation only; the first displayed frame still travels through the real post chain.
      await w.post.compileAsync()
      signal.throwIfAborted()
      await stage(.98,'Opening district')
      return w
    } catch(e) {
      if(w)w.dispose()
      else detail.dispose()
      if(!planted)void forest.then(f=>f?.dispose())
      if(!landscaped)void habitat?.then(h=>h?.bank.dispose())
      if(!attached)void bake.then(b=>b?.ground.dispose())
      throw e
    }
  }
  resize(w:number,h:number,pixelRatio:number,displayRatio=pixelRatio){
    this.camera.aspect=w/h;this.camera.updateProjectionMatrix();this.rig.resize()
    for(const s of this.systems)s.resize?.(w,h,pixelRatio,displayRatio)
  }
  emit=(e:SimEvent)=>{
    // Resolve a pinpoint hit only once. Damage, sound and the close-up must
    // agree on which surface was struck, even where two buildings touch.
    if(e.kind==='hit'&&e.hit.type==='shatter'){
      e.hit.shatterSurface=paneSurface(this.ctx,e.hit)
      this.playback?.surface(e.hit.seed,e.hit.shatterSurface)
    }
    if(e.kind==='plunge')this.playback?.plunge(e.seed,e.tick)
    for(const s of this.systemsWithEvent)s.onEvent(e)
  }
  configure(p:Preferences,hostMuted:boolean){
    const f=this.frame
    f.volume=p.volume;f.muted=p.muted||hostMuted;f.reducedMotion=!p.motion
    f.speed=this.rescue?1:p.speed
    this.rig.sensitivity=p.sensitivity
    f.daylight=this.rescue?1:p.day
    solarDirection(f.daylight,f.sun)
    this.post.enabled=this.postAvailable&&p.post
  }
  listen(active:boolean) {
    if(active===this.active)return
    this.active=active
    this.rig.enabled=active
    this.walk.suspend(!active)
    if(!active){this.rig.clear();this.frame.paused=true;this.frame.dt=0;this.audio.update(this.frame)}
  }
  street(x?:number,z?:number,look?:XZ) {
    this.follow(false)
    const f=this.frame
    const t=this.rig.target
    const fallback=this.route?.points[0]
    if(x===undefined&&z===undefined&&this.city.map.id==='nyc'){
      // A clear sidewalk along Battery Place, outside the vehicle lane.
      x=-268;z=556;look=[-319,523]
    }
    if(x===undefined&&z===undefined&&this.city.map.id==='g1880252'&&
      Math.hypot(t.x-739.1,t.z-204.2)<3&&this.ctx.walkSurface?.(739.1,204.2)===22){
      // The Skyway viewpoint enters on the deck, facing along the curve.
      x=739.1;z=204.2;look=[751,188]
    }
    if(x===undefined&&z===undefined&&this.city.map.id==='evanston'){
      x=-55.6;z=-440.9;look=[-83.6,-445.1]
    }
    this.rig.clear()
    this.rig.street=true
    this.ctx.detail?.open()
    f.mode='street'
    this.walk.enter(x??fallback?.[0]??t.x,z??fallback?.[1]??t.z,look?.[0],look?.[1])
    this.walk.update?.(f)
    this.camera.updateMatrixWorld()
  }
  aerial(focus=true) {
    const {x,z}=this.camera.position
    if(this.frame.mode==='street'){
      this.walk.leave()
      this.rig.clear()
      this.rig.street=false
      this.frame.mode='orbit'
      if(focus){
        const local=this.city.map.id==='evanston'
        this.camera.getWorldDirection(forward)
        const heading=Math.atan2(-forward.x,-forward.z)
        this.rig.lookAt(x,local?6:46,z,local?166:685,local?.54:.62,local?heading:undefined,true)
      }
      this.rig.update(this.frame)
    }
  }
  private plan(type:Power,x:number,y:number,z:number,strength:number,dx:number,dz:number,tick:number){
    const action=this.director.plan(type,x,y,z,dx,dz,strength,tick)
    if(type==='wave'){
      const coast=incomingWave(this.city,x,z,action.dx,action.dz,effectRadius(type,action.strength))
      if(coast)Object.assign(action,coast)
    }
    return action
  }
  startScene(scene:SkylineShot){
    if(this.city.map.id!==scene.map||this.rescue||this.actionLog.length)return false
    this.reset()
    const tick=cueTick(scene),pose=scenePose(scene,tick,false)
    const {power,spot,strength}=scene.trigger
    const dx=-Math.sin(pose.yaw),dz=-Math.cos(pose.yaw)
    const action=this.plan(power,...spot,strength,dx,dz,tick)
    const r=pose.distance*Math.cos(pose.pitch)
    const eye={x:pose.x-r*dx,y:pose.height+pose.distance*Math.sin(pose.pitch),z:pose.z-r*dz}
    this.actionLog.push({...record(action,eye),scene})
    this.playback=new Playback(this.actionLog,true)
    this.rig.setPose(scenePose(scene,0,this.frame.reducedMotion))
    return true
  }
  impact(type:Power,x:number,y:number,z:number,strength:number) {
    if(this.rescue||this.playback)return false
    this.camera.getWorldDirection(forward)
    const action=this.plan(type,x,y,z,strength,forward.x,forward.z,this.tick)
    if(!this.director.trigger(action))return false
    this.actionLog.push(record(action,this.camera.position))
    return true
  }
  reset(remember=false) {
    this.aerial(false)
    this.rescue=undefined
    this.rig.spin=false
    this.playback=undefined
    if(!remember)this.actionLog.length=0
    this.hits.length=0
    const f=this.frame
    f.disasters.length=0;f.shake=0;f.time=0;f.dt=0
    this.lastReset=f.realTime
    this.tick=0;this.residue=0;this.nextStats=0
    this.emit({kind:'ui',action:'reset'})
    this.readStats()
    this.director=new Director(this.ctx)
  }
  follow(on:boolean){
    if(!this.playback)return
    if(on){this.aerial(false);this.rig.clear()}
    this.playback.follow=on
  }
  stopReplay(){
    // No future event in the free-play timeline if the player takes over
    // before the scene's first strike.
    if(this.playback?.scene&&this.playback.index===0)this.actionLog.length=0
    this.playback=undefined
  }
  replay(follow=false){
    if(!this.actionLog.length)return
    this.reset(true)
    this.rig.clear()
    this.playback=new Playback(this.actionLog,follow)
    this.emit({kind:'ui',action:'mode'})
  }
  beginRescue(){
    if(!this.route)return
    this.reset()
    this.rescue=new Rescue(this.route)
    const start=this.route.points[0]
    let aim=this.route.points.find(v=>Math.hypot(v[0]-start[0],v[1]-start[1])>23)
    if(!aim)aim=this.rescue.marker
    this.street(start[0],start[1],aim)
    this.emit({kind:'ui',action:'go'})
    this.noticeCue(0)
  }
  private noticeCue(n:number) {
    this.missionStep(n)
  }
  private advanceMission() {
    const r=this.rescue!
    if(r.result)return
    const completed=r.stop
    const a=this.camera.position
    r.tick(FIXED,a,(x,z)=>this.crowd.evacuate(x,z,92))
    if(r.stop!==completed){this.emit({kind:'ui',action:'success'});this.noticeCue(r.stop)}
    if(r.result) {
      if(!r.result['won'])this.emit({kind:'ui',action:'fail'})
      this.finished(r.result)
      return
    }
    const p=r.route.points
    const send=(type:Power,idx:number,side:number,along:number,power:number)=>{
      const [x,z]=p[idx]
      const [x1,z1]=p[Math.min(idx+1,p.length-1)]
      const [x0,z0]=p[Math.max(idx-1,0)]
      const div=Math.max(.1,Math.hypot(x1-x0,z1-z0)),dx=(x1-x0)/div,dz=(z1-z0)/div
      this.director.trigger(this.director.plan(type,x-dz*side+dx*along,0,z+dx*side+dz*along,dx,dz,power,this.tick))
    }
    switch(this.tick){
      case 65:send('lightning',r.route.marks[0],38,-3,.91);break
      case 315:send('meteor',r.route.marks[0],-92,34,.86);break
      case 780:send('quake',0,145,12,.79);break
      case 1330:send('tornado',r.route.marks[1],-116,-88,.85);break
      case 1950:send('lightning',r.route.marks[2],45,0,.9);break
      case 2450:send('meteor',r.route.marks[2],94,-34,1.03);break
      case 3100:send('quake',r.route.marks[1],-200,46,.8);break
      case 3750:send('tornado',r.route.marks[1],125,-80,.8);break
      case 4350:send('meteor',r.route.marks[2],-120,80,1.05);break
      case 5240:send('wave',0,0,-116,.82);break
    }
  }
  private advance(){
    if(this.playback) {
      const queue=this.playback
      while(queue.actions[queue.index]?.tick<=this.tick)this.director.trigger(queue.actions[queue.index++])
      if(this.tick>queue.end){this.playback=undefined;this.notices(queue.scene?'Free play · Choose a power':'Replay complete')}
    }
    this.tick++
    const f=this.frame
    f.time=this.tick*FIXED
    f.shake*=.942
    if(f.shake<.0003)f.shake=0
    this.director.step()
    const n=Math.min(this.hits.length,64)
    for(let j=0;j<n;j++)this.emit({kind:'hit',hit:this.hits[j]})
    if(n)this.hits.splice(0,n)
    for(const s of this.systemsWithSteps)s.step(FIXED)
    if(this.rescue)this.advanceMission()
  }
  private readStats(){
    let down=0,hurt=0,cost=0,floors=0,heat=0
    for(const b of this.city.buildings) {
      if(b.brokenPanes)cost+=b.brokenPanes*(b.height>110?3810:b.style===0?1725:690)
      if(b.roofChips)cost+=b.roofChips*385
      if(b.integrity>.995&&!b.brokenPanes&&!b.roofChips)continue
      if(b.collapsed||b.sections.some(s=>s.phase!=='intact'))down++
      else hurt++
      const affected=b.height*(1-b.integrity)
      cost+=affected*b.w*b.d*(b.height>100?1180:470)
      floors+=Math.round(affected/3.65)
      for(const s of b.sections)if(s.heat>.35){heat++;break}
    }
    Object.assign(this.report,{down,hurt,cost,floors,heat})
  }
  update(realDt:number,paused:boolean) {
    if(this.dead)return
    const f=this.frame
    f.paused=paused
    f.realDt=Math.min(.125,Math.max(0,realDt))
    f.realTime+=f.realDt
    let ticks=0
    if(!paused) {
      this.residue=Math.min(.24,this.residue+f.realDt*f.speed)
      while(this.residue+1e-10>=FIXED&&ticks<14){
        this.residue-=FIXED
        this.advance();ticks++
        if(this.rescue?.result)break
      }
    }
    f.dt=ticks*FIXED
    if(f.mode==='orbit'){
      const shot=this.playback?.pose(this.city,this.tick,f.reducedMotion)
      if(shot)this.ctx.glassImpact=undefined
      this.rig.update(f,f.realDt,shot)
    }
    for(const s of this.systemsWithUpdate)s.update(f)
    if(f.time>=this.nextStats){this.readStats();this.nextStats=f.time+.19}
  }
  releaseInstances(){
    // Three tracks ordinary geometry at renderer scope, but each instanced
    // mesh owns a separate matrix and color buffer. Release those listeners
    // in the old context too. The full InstancedMesh.dispose() would also
    // clear morphTexture, which holds the simulated folds in fallen roofs.
    this.ctx.scene.traverse(object=>{
      if(object instanceof InstancedMesh)object.dispatchEvent({type:'dispose'})
    })
  }
  restoreGraphics(){
    if(this.dead)return
    // The renderer reuploads buffers and sampled images on demand. Offscreen
    // captures have no CPU copy and must be regenerated from the standing city.
    for(const s of this.systems)s.restoreGraphics?.()
    this.update(0,true)
    this.render()
  }
  render(){
    this.water?.reflect()
    this.post.render();this.probe?.capture();this.skyline?.capture()
    if(this.frame.realTime>.22)this.ctx.detail?.open()
  }
  dispose(){
    if(this.dead)return
    this.dead=true
    this.rig.dispose()
    for(let i=this.systems.length-1;i>=0;i--){
      try{this.systems[i].dispose()}catch(e){console.error('Cleanup',e)}
    }
    this.systems.length=0;this.ctx.props?.clear();this.ctx.scene.clear()
    this.ctx.detail?.dispose()
    this.ctx.renderer.renderLists.dispose()
  }
}
