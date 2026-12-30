// Developer-only capture. Launch Vite on 5184, then:
// node tools/film/capture.mjs canopy take01 1
// node tools/film/capture.mjs canopy take02
// One fixed World.update per requested frame. VideoFrames come from the
// WebGL canvas, and ffmpeg only wraps the elementary stream.
import {chromium} from 'playwright'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,writeFileSync,appendFileSync,mkdirSync,rmSync} from 'node:fs'
import {trace} from './takes.mjs'
import {snapshotTiles} from '../geo/tiles.mjs'

const [key='canopy',job=key,size]=process.argv.slice(2)
if(!/^[a-zA-Z0-9_-]+$/.test(job))throw Error('Invalid job name')
const width=Number(process.env.W||1920), height=Number(process.env.H||1080)
const take=trace(key,+process.env.FPS||30,+size,+process.env.SPEED||1)
const low=process.env.LOW==='1'
const seed=21407091
const folder='artifacts/film/'+job, path=folder+'/'+key
const base=process.env.LAB_URL||'http://127.0.0.1:5184'
const url=base+'/tools/lab.html?m='+encodeURIComponent(take.place??take.map)+'&day='+take.day+(low?'&low=1':'')
function fingerprint(){
  const hash=createHash('sha256')
  // All inputs used for rendering must match across takes. Cue sheets
  // and downstream edit decisions live separately in the cut manifest.
  for(const folder of ['src','public'])for(const file of readdirSync(folder,{recursive:true,withFileTypes:true})){
    if(!file.isFile())continue
    const filePath=file.parentPath+'/'+file.name
    hash.update(filePath).update(readFileSync(filePath))
  }
  for(const input of ['tools/lab.html','tools/film/takes.mjs','tools/film/capture.mjs'])
    hash.update(input).update(readFileSync(input))
  return hash.digest('hex')
}
const build=fingerprint()
const config={codec:'avc1.64002a',width,height,hardwareAcceleration:'no-preference',
  bitrate:Math.max(14000000,Math.round(width*height*.78*take.fps)),framerate:take.fps,
  latencyMode:'realtime',avc:{format:'annexb'}}
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--use-angle=d3d11','--enable-gpu',
  '--ignore-gpu-blocklist','--enable-webgl','--disable-renderer-backgrounding','--disable-background-timer-throttling']})
const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
const errors=[]
const frames=[],encoded=[]
page.on('pageerror',e=>errors.push(e.message))
page.on('response',r=>{if(r.status()>=400) errors.push([r.status(),r.url()])})
page.on('console',m=>{if(m.type()==='error'||/texture units|INVALID_OPERATION|GL_INVALID|context lost|shader error/i.test(m.text()))errors.push(m.text())})
mkdirSync(folder,{recursive:true})
const t0=Date.now()
try{
  if(take.place)await snapshotTiles(page)
  await page.addInitScript(n=>{
    let s=n>>>0
    Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296}
  },seed)
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.waitForFunction(()=>window.ready===true,null,{timeout:85000})
  await page.waitForLoadState('networkidle',{timeout:25000})
  const proof=await page.evaluate(async({config,first,street,map,dt})=>{
    const {w}=window
    const renderer=w.ctx.renderer,gl=renderer.getContext(),canvas=renderer.domElement
    const ext=gl.getExtension('WEBGL_debug_renderer_info')
    const gpu=ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
    if(/swiftshader|llvmpipe|warp |basic render/i.test(gpu))throw Error('No hardware acceleration')
    if(canvas.width!==config.width||canvas.height!==config.height||w.city.map.id!==map)throw Error('Unexpected viewport or scene')
    if(!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('This browser lacks AVC encoding')
    w.reset()
    if(street)w.street(street[0],street[1],street.slice(2))
    const state=window.sessionCapture={frame:0,packets:[],error:null}
    const camera=w.camera
    const yaw=street?new window.T.Euler().setFromQuaternion(camera.quaternion,'YXZ').y:0
    const render=(pose,step)=>{
      if(!street)w.rig.lookAt(...pose,true)
      renderer.info.reset()
      w.update(step,false)
      if(street){
        camera.position.y-=pose[2]
        camera.rotation.set(pose[0],yaw+pose[3],0,'YXZ')
        camera.fov=pose[1]
        camera.updateProjectionMatrix();camera.updateMatrixWorld()
      }
      w.render()
      if(gl.isContextLost()||!renderer.info.render.calls)throw Error('No render coverage')
    }
    for(let i=0;i<22;i++)w.update(0,false)
    for(let i=0;i<12;i++)render(first,0)
    const check=document.createElement('canvas')
    check.width=80;check.height=45
    const ctx=check.getContext('2d')
    ctx.drawImage(canvas,0,0,80,45)
    const data=ctx.getImageData(0,0,80,45).data
    let nonBlack=0
    for(let i=0;i<data.length;i+=4)if(data[i]+data[i+1]+data[i+2]>14)nonBlack++
    if(nonBlack<200)throw Error('Empty preflight')
    const encoder=new VideoEncoder({
      output(chunk){
        const buf=new Uint8Array(chunk.byteLength)
        chunk.copyTo(buf)
        let text=''
        for(let i=0;i<buf.length;i+=16384)text+=String.fromCharCode(...buf.subarray(i,i+16384))
        state.packets.push({pts:chunk.timestamp,data:btoa(text),key:chunk.type==='key'})
      },
      error(e){state.error=e.message}
    })
    encoder.configure(config)
    state.submit=async(requests,last)=>{
      const rows=[]
      for(const {id,time,duration,pose,event} of requests){
        if(state.frame!==id)throw Error('Expected frame '+state.frame)
        if(event&&!w.impact(event.power,...event.spot,event.strength))throw Error('Event rejected at '+id)
        render(pose,dt)
        if(Math.abs(w.frame.time-(id+1)*dt)>1e-6)throw Error('Clock drift at '+id)
        const frame=new VideoFrame(canvas,{timestamp:time,duration,alpha:'discard'})
        encoder.encode(frame,{keyFrame:id%config.framerate===0})
        frame.close()
        if(encoder.encodeQueueSize>5)await new Promise(res=>encoder.addEventListener('dequeue',res,{once:true}))
        if(state.error)throw Error(state.error)
        rows.push({id,time,sim:w.frame.time,eye:camera.position.toArray(),rotation:camera.quaternion.toArray(),
          fov:camera.fov,calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,
          down:w.report.down,effects:w.frame.disasters.map(d=>[d.type,d.age,d.x,d.z])})
        state.frame++
      }
      await encoder.flush()
      if(last)encoder.close()
      return {rows,chunks:state.packets.splice(0)}
    }
    return {gpu,nonBlack,total:3600,geometry:renderer.info.memory.geometries,textures:renderer.info.memory.textures,
      calls:renderer.info.render.calls,initial:camera.position.toArray(),tier:w.ctx.tier,map:w.city.map.id,buildings:w.city.buildings.length}
  },{config,first:take.frames[0].pose,street:take.street,map:take.map,dt:take.dt})
  console.log(job,proof.gpu,proof.map,proof.tier,proof.initial)
  writeFileSync(path+'.h264','')
  for(let i=0;i<take.frames.length;i+=12){
    const set=take.frames.slice(i,i+12)
    const {rows,chunks}=await page.evaluate(arg=>window.sessionCapture.submit(...arg),[set,i+set.length===take.frames.length])
    if(errors.length)throw Error(JSON.stringify(errors.slice(0,4)))
    if(chunks.length!==set.length||rows.length!==set.length)throw Error('Dropped frame')
    for(const chunk of chunks){
      const want=take.frames[encoded.length]
      if(want.time!==chunk.pts)throw Error('Out of order frame '+want.id)
      const data=Buffer.from(chunk.data,'base64')
      encoded.push({pts:chunk.pts,key:chunk.key,bytes:data.length})
      appendFileSync(path+'.h264',data)
    }
    frames.push(...rows)
    if(frames.length%60===0)console.log(frames.length,frames.at(-1).sim,(Date.now()-t0)/1000)
  }
  execFileSync('ffmpeg',['-loglevel','error','-y','-r',String(take.fps),'-i',path+'.h264','-c:v','copy',
    '-bsf:v','setts=pts=N:dts=N:duration=1','-video_track_timescale',String(take.fps*1000),'-movflags','+faststart',path+'.mp4'])
  const result=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-select_streams','v:0','-show_entries',
    'stream=width,height,nb_read_frames,avg_frame_rate,duration,codec_name,color_space,pix_fmt','-of','json',path+'.mp4'])).streams[0]
  const decoded=execFileSync('ffmpeg',['-v','error','-i',path+'.mp4','-f','framemd5','-'],{encoding:'utf8'}).split('\n').filter(s=>s&&!s.startsWith('#')).map(s=>s.split(',').at(-1).trim())
  const unique=new Set(decoded).size
  const after=fingerprint()
  writeFileSync(path+'.json',JSON.stringify({key,build,after,proof,seed,config,result,unique,frames,encoded,decoded,errors},null,2))
  if(Math.abs(Number(result.duration)-frames.length/take.fps)>.0001 || decoded.length!==frames.length||Number(result.nb_read_frames)!==frames.length||unique!==frames.length)throw Error('Unexpected decoded frames')
  rmSync(path+'.h264')
  execFileSync('ffmpeg',['-v','error','-y','-i',path+'.mp4','-vf','select=eq(n\\,'+Math.floor(frames.length/2)+')','-frames:v','1',folder+'/middle.png'])
  console.log(result,'unique',unique,'source stable',build===after,'seconds',(Date.now()-t0)/1000)
} finally {await browser.close()}
