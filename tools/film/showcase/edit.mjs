// Assemble the film from the native takes. Use "pilot" for the first half
// and the two orbital shots, "X" for the HD copy and "4K" for the master.
import {dir,cuts,rate,credit,sceneCount} from './cut.mjs'
import {reframe} from './feed.mjs'
import {panels} from './titles.mjs'
import {execFileSync} from 'node:child_process'
import {createHash} from 'node:crypto'
import {readFileSync,writeFileSync,existsSync,readdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const mode=process.argv[2]??'X'
assert(['pilot','proof','X','4K','clean','Feed','pilotFeed','proofFeed'].includes(mode))
const tall=mode.endsWith('Feed'),pilot=mode.startsWith('pilot'),proof=pilot||mode.startsWith('proof'),high=mode==='4K',clean=mode==='clean'
const width=tall?(proof?720:1080):high?3840:proof?1280:1920,height=tall?width*5/4:width*9/16
const output=proof?dir+'/'+mode+'.mp4':'artifacts/Earth.exe-Showcase-'+mode+'.mp4'
const hash=p=>createHash('sha256').update(readFileSync(p)).digest('hex')
const command=(app,args)=>execFileSync(app,args,{encoding:'utf8',windowsHide:true,maxBuffer:16e6})
const ff=(...args)=>command('ffmpeg',['-v','error','-nostdin','-y',...args])
const music=dir+'/mix.wav'
const audio=JSON.parse(readFileSync(dir+'/sound-edit.json'))
assert.equal(audio.mix,hash(music))
const selects=(pilot?[...cuts.filter(c=>c.start<810),cuts.at(-1)]:cuts).map(c=>tall?{...c,key:c.key==='dive'?'feed':c.key,panel:c.panel?(c.panel==='pivot'?'f-':'top-')+c.panel:undefined}:c)
let count=0,media=0,source=''
const inputs=[],segments=[],v=[],ids=[]
const takes={}
const grade={
  // Gentle luma toe and shoulder. Keep detail on the unlit side of the globe.
  dive:[0,0,1],feed:[0,0,1],entry:[.19,.041,1.085],fern:[.136,.047,1.025],grove:[.14,.023,1.035],bay:[.185,.072,1.128],
  lake:[.158,.034,1.046],tocho:[.183,.036,1.087],neon:[.085,.19,1.029],night:[.073,.155,1.056],
  london:[.095,.055,1.025],storm:[.077,.13,1.035],tidal:[.15,.073,1.08],fall:[.16,.049,1.087],
  twister:[.126,.093,1.062],neoncut:[.06,.165,1.012],vortex:[.19,.035,1.046],peak:[.079,.135,1.028],
  blast:[.11,.046,1.06]
}
function look(key){
  const [a,b,s]=grade[key]
  const x='((val-16)/219)'
  if(!a&&!b&&s===1)return ''
  const lum=`clip(round(val+219*${x}*(1-${x})*(${a}*(2*${x}-1)+${b})),16,235)`
  const uv=`clip(round(128+(val-128)*${s}),16,240)`
  return `lutyuv=y='${lum}':u='${uv}':v='${uv}',`
}
const settime='settb=1/30,setpts=N'
for(const [i,c] of selects.entries()){
  const {key,from,to,panel}=c,base=dir+'/master/'+key
  const m=JSON.parse(readFileSync(base+'.json','utf8'))
  assert(m.key===key&&from>=0&&to<=m.frames.length&&to>from)
  assert(m.rows.length===Number(m.info.nb_read_frames)&&m.rows.length===m.telemetry.length)
  assert(!m.errors.length&&m.info.color_space==='bt709'&&m.info.avg_frame_rate==='30/1')
  assert(m.info.width===3840&&m.info.height===2160&&m.telemetry.every((t,k)=>t.id===k&&t.triangles>0))
  assert.equal(m.info.hash,hash(base+'.mp4'))
  if(!source)source=m.source
  assert.equal(m.source,source,'Multiple generations of playable code')
  takes[key]=m.info.hash
  assert.equal(c.start,pilot&&panel?.endsWith('title')?1263:count)
  count+=to-from
  inputs.push('-threads','2','-i',base+'.mp4')
  let raw=`[${media++}:v]trim=start_frame=${from}:end_frame=${to},${settime},${look(key)}`
  if(tall)raw+=reframe(key,to-from)
  if(panel&&(!clean||panel==='title')){
    const p=panels[panel]
    assert.equal(c.start,p.in)
    assert(p.count<=to-from)
    const folder=dir+'/type/'+panel
    assert.equal(readdirSync(folder).filter(e=>e.endsWith('.png')).length,p.count)
    inputs.push('-threads','2','-framerate','30','-i',folder+'/%04d.png')
    segments.push(`[${media++}:v]${settime},scale=iw:ih:out_color_matrix=bt709:out_range=tv:flags=accurate_rnd+bilinear,format=yuva420p[t${i}]`)
    segments.push(raw+'format=yuv420p[plate'+i+']')
    raw=`[plate${i}][t${i}]overlay=x=${p.x*2}:y=${p.y*2}:eof_action=pass:repeatlast=0:format=yuv420,`
  }
  const resize=high?'':`scale=${width}:${height}:flags=lanczos+accurate_rnd:in_color_matrix=bt709:out_color_matrix=bt709,`
  segments.push(raw+resize+`format=yuv420p,setsar=1,${settime}[c${i}]`)
  v.push('[c'+i+']')
}
if(!pilot)assert.equal(count,sceneCount)
inputs.push('-i',music)
segments.push(v.join('')+`concat=n=${selects.length}:v=1:a=0,settb=1/30,setpts=N,fps=fps=30[v]`)
if(pilot){
  const last=selects.at(-1),end=(count-(last.to-last.from))*1600
  segments.push(`[${media}:a]asplit=2[a1][a2]`)
  segments.push(`[a1]atrim=end_sample=${end},afade=t=out:ss=${end-9600}:ns=9600,asetpts=PTS-STARTPTS[beg]`)
  segments.push(`[a2]atrim=start_sample=${last.start*1600},asetpts=PTS-STARTPTS[fin]`)
  segments.push('[beg][fin]concat=n=2:v=0:a=1[a]')
}else segments.push(`[${media}:a]anull[a]`)
const prefix=dir+'/'+mode
const f=prefix+'-graph.txt'
writeFileSync(f,segments.join(';\n'))
const encoder=['-c:v','libx264','-preset',proof?'veryfast':high?'fast':'slow','-threads','8',
  '-crf',proof?'16':high?'16':'16.5','-maxrate',proof?'18M':high?'82M':'18M','-bufsize',proof?'30M':high?'105M':'30M',
  '-profile:v','high','-level',high?'5.1':'4.1','-pix_fmt','yuv420p','-g','60','-bf','3','-colorspace','bt709',
  '-color_primaries','bt709','-color_trc','bt709','-color_range','tv','-r','30','-video_track_timescale','30000',
  '-c:a','aac','-b:a',high?'320k':'224k','-ar','48000','-ac','2','-movflags','+faststart',
  '-metadata','title=Earth.exe | I made the world in 3D with AI','-metadata','comment='+credit]
const plan={mode,source,selects,count,takes,grade,output,mix:audio.mix,credited:credit,encoder,graph:hash(f)}
writeFileSync(prefix+'-timeline.json',JSON.stringify(plan,null,2))
console.log('Editing',count,'frames into',output)
ff(...inputs,'-filter_complex_threads','5','-/filter_complex',f,'-map','[v]','-map','[a]',...encoder,output)
const info=JSON.parse(command('ffprobe',['-v','error','-of','json','-show_entries',
  'stream=width,height,nb_frames,codec_name,duration,color_space,pix_fmt,avg_frame_rate,sample_rate,channels,start_time,bit_rate:format=size,duration',output]))
const [video,sound]=info.streams
assert.equal(+video.nb_frames,count)
assert.equal(video.avg_frame_rate,'30/1')
assert.equal(video.width,width)
assert.equal(video.height,height)
assert.equal(sound.channels,2)
for(const s of info.streams)assert(Math.abs(+s.duration-count/rate)<.002&&+s.start_time===0)
writeFileSync(prefix+'-stream.json',JSON.stringify({...info,hash:hash(output)},null,2))
console.log(output,video.nb_frames,+video.duration,video.width+'x'+video.height,Math.round(info.format.size*1e-6)+' MB',video.bit_rate)
