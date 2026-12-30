// Developer-only camera runner. No code from this folder is shipped.
import {chromium} from 'playwright'
import {createHash} from 'node:crypto'
import {readFileSync,readdirSync,writeFileSync,appendFileSync,mkdirSync,unlinkSync} from 'node:fs'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {shots,frameList} from './shots.mjs'

const [mode,tag,...names]=process.argv.slice(2)
assert(['scout','record'].includes(mode)&&/^[a-zA-Z0-9_-]+$/.test(tag)&&names.length)
const preview=mode==='scout',width=+process.env.SHOW_W||(preview?960:3840),height=width*9/16
const root='artifacts/film/earth-showcase/'+tag
mkdirSync(root,{recursive:true})
const fps=30,dt=1/fps,seed=21407091
const hash=b=>createHash('sha256').update(b).digest('hex')
function fingerprint(){
  const h=createHash('sha256')
  for(const f of readdirSync('src',{recursive:true,withFileTypes:true}).concat(readdirSync('public',{recursive:true,withFileTypes:true}))){
    if(!f.isFile())continue
    const path=f.parentPath+'/'+f.name
    h.update(path).update(readFileSync(path))
  }
  for(const f of ['tools/lab.html','tools/film/showcase/orbit.html','tools/film/showcase/record.mjs'])h.update(readFileSync(f))
  return h.digest('hex')
}
const source=fingerprint()
const browser=await chromium.launch({channel:'chromium',headless:true,args:['--enable-gpu','--ignore-gpu-blocklist',
  '--use-angle=d3d11','--enable-webgl','--disable-renderer-backgrounding','--disable-background-timer-throttling']})
const exec=(app,args)=>execFileSync(app,args,{encoding:'utf8',windowsHide:true,maxBuffer:4e6})
const config={codec:width>1920?'avc1.640033':'avc1.64002a',width,height,framerate:fps,
  bitrate:Math.round(width*height*fps*.664),latencyMode:'realtime',avc:{format:'annexb'}}
async function shoot(key) {
  const s=shots[key],orb=s.map==='earth',base=root+'/'+key
  const rows=frameList(key).slice(0,Number(process.env.SHOW_FRAMES)||s.frames)
  const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1})
  const started=Date.now(),errors=[],telemetry=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
  page.on('console',m=>{if(m.type()==='error'||/texture units|INVALID_OPERATION|GL_INVALID|context lost|shader error/i.test(m.text()))errors.push(m.text().slice(0,350)+' at '+m.location().url)})
  const url=(process.env.LAB_URL||'http://127.0.0.1:5184')+(orb?'/tools/film/showcase/orbit.html':'/tools/lab.html?m='+s.map+'&day='+s.day)
  try{
    await page.addInitScript(n=>{let u=n;Math.random=()=>{u=(Math.imul(1664525,u)+1013904223)>>>0;return u/4294967296}},seed)
    await page.goto(url,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.ready===true,null,{timeout:70000})
    await page.waitForLoadState('networkidle',{timeout:35000})
    const proof=await page.evaluate(async({key,first,s,dt,config,preview})=>{
      const {orbital:orbit,w}=window
      const renderer=orbit?orbit.renderer:w.ctx.renderer
      const canvas=renderer.domElement,gl=renderer.getContext()
      const dbg=gl.getExtension('WEBGL_debug_renderer_info')
      const gpu=dbg?gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL):'unknown'
      if(/swiftshader|llvmpipe|warp |basic render/i.test(gpu))throw Error('No hardware GPU')
      if(canvas.width!==config.width||canvas.height!==config.height)throw Error('Incorrect rendering dimensions')
      if(!orbit){
        if(w.city.map.id!==s.map||w.ctx.tier!=='high')throw Error('Unexpected district or quality')
        w.reset()
        if(s.street)w.street(s.street[0],s.street[1],s.street.slice(2))
      }
      const cam=w?.camera
      const yaw=s.street?new window.T.Euler().setFromQuaternion(cam.quaternion,'YXZ').y:0
      function play(pose,time,draw){
        renderer.info.reset()
        if(orbit){orbit.render(pose,time);return}
        if(!s.street)w.rig.lookAt(...pose,true)
        w.update(time,false)
        if(s.street){
          cam.position.y-=pose[2]
          cam.rotation.set(pose[0],yaw+pose[3],0,'YXZ')
          cam.fov=pose[1];cam.updateProjectionMatrix();cam.updateMatrixWorld()
        }
        if(draw)w.render()
      }
      if(!orbit)for(let i=0;i<22;i++)w.update(0,false)
      for(let k=0;k<13;k++)play(first,0,true)
      const state={frames:0,packets:[],error:null}
      let encoder
      if(!preview){
        if(!await VideoEncoder.isConfigSupported(config).then(q=>q.supported))throw Error('Unsupported AVC profile')
        encoder=new VideoEncoder({output(chunk){
          const bytes=new Uint8Array(chunk.byteLength)
          chunk.copyTo(bytes)
          let raw=''
          for(let j=0;j<bytes.length;j+=16384)raw+=String.fromCharCode(...bytes.subarray(j,j+16384))
          state.packets.push({time:chunk.timestamp,packet:btoa(raw)})
        },error(e){state.error=String(e)}})
        encoder.configure(config)
      }
      window.captureShots=async({batch,last})=>{
        const result=[]
        for(const {id,pose,event,keep} of batch){
          if(state.frames!==id)throw Error('Unexpected frame')
          if(event&&!w.impact(event.power,...event.spot,event.strength))throw Error('Impact rejected')
          play(pose,dt,keep)
          if(!orbit&&Math.abs(w.frame.time-(id+1)*dt)>1e-5)throw Error('Simulation drift')
          if(keep){
            if(gl.isContextLost()||!renderer.info.render.calls)throw Error('Empty frame')
            const row={id,eye:cam?.position.toArray(),triangles:renderer.info.render.triangles,down:w?.report.down,damage:w?.report.damaged}
            if(preview)row.still=canvas.toDataURL('image/jpeg',.945).split(',')[1]
            else{
              const frame=new VideoFrame(canvas,{timestamp:Math.round(1e6*dt*id),duration:Math.round(1e6*dt*(id+1))-Math.round(1e6*dt*id),alpha:'discard'})
              encoder.encode(frame,{keyFrame:id%30===0});frame.close()
              if(encoder.encodeQueueSize>4)await new Promise(r=>encoder.addEventListener('dequeue',r,{once:true}))
              if(state.error)throw Error(state.error)
            }
            result.push(row)
          }
          state.frames++
        }
        if(encoder){await encoder.flush();if(last)encoder.close()}
        return {result,packets:state.packets.splice(0)}
      }
      return {key,gpu,width:canvas.width,height:canvas.height,objects:renderer.info.memory.geometries,buildings:w?.city.buildings.length}
    },{key,first:rows[0].pose,s:{map:s.map,street:s.street},dt,config,preview})
    const special={orbit:[0,45,87,119,145,159,171,181,190,197,203,206],london:[0,52,91,109,116,120,121,125,141,157,185,213]}
    const sample=new Set(special[key]||Array.from({length:6},(_,i)=>Math.round((rows.length-1)*i/5)))
    for(const r of rows)r.keep=!preview||sample.has(r.id)
    const frames=[],step=preview?90:6,tiles=[]
    if(!preview)writeFileSync(base+'.h264','')
    for(let i=0;i<rows.length;i+=step){
      const batch=rows.slice(i,i+step)
      const ret=await page.evaluate(opt=>window.captureShots(opt),{batch,last:i+step>=rows.length})
      if(errors.length)throw Error(errors.slice(0,2).join(','))
      for(const row of ret.result){
        if(preview){
          const raw=Buffer.from(row.still,'base64')
          writeFileSync(base+'-'+row.id+'.jpg',raw)
          const j=tiles.length
          tiles.push({input:await sharp(raw).resize(400,225).png().toBuffer(),left:j%3*400,top:Math.floor(j/3)*225})
          delete row.still
        }
        telemetry.push(row)
      }
      if(!preview){
        assert.equal(ret.packets.length,batch.length)
        for(const v of ret.packets){
          assert.equal(v.time,Math.round(frames.length*1e6*dt))
          const bytes=Buffer.from(v.packet,'base64')
          appendFileSync(base+'.h264',bytes)
          frames.push(bytes.length)
        }
        if(frames.length%60===0)console.log(key,frames.length,Math.round((Date.now()-started)/100)/10,'s')
      }
    }
    let info
    if(preview)await sharp({create:{width:1200,height:225*Math.ceil(tiles.length/3),channels:3,background:'#000'}}).composite(tiles).png().toFile(base+'.png')
    else{
      exec('ffmpeg',['-v','error','-y','-r',String(fps),'-i',base+'.h264','-c:v','copy','-bsf:v','setts=pts=N:dts=N:duration=1','-video_track_timescale','30000','-movflags','+faststart',base+'.mp4'])
      info=JSON.parse(exec('ffprobe',['-v','error','-count_frames','-select_streams','v:0','-show_entries',
        'stream=width,height,nb_read_frames,avg_frame_rate,duration,codec_name,color_space,pix_fmt','-of','json',base+'.mp4'])).streams[0]
      assert.equal(+info.nb_read_frames,rows.length)
      assert.equal(info.avg_frame_rate,'30/1')
      assert.equal(info.width,width)
      assert.equal(info.height,height)
      info.hash=hash(readFileSync(base+'.mp4'))
      assert.equal(fingerprint(),source,'Game changed during recording')
      unlinkSync(base+'.h264')
    }
    writeFileSync(base+'.json',JSON.stringify({key,source,seed,method:'One World step per output frame',info,proof,config,frames,telemetry,errors,rows},null,2))
    console.log(key,rows.length,'frames in',Math.round((Date.now()-started)/100)/10,'seconds',telemetry.find(r=>r.down>0)?.id)
  }finally{await page.close()}
}
try{for(const key of names)await shoot(key)}finally{await browser.close()}
