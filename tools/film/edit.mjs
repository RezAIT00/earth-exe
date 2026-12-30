// Assemble frame-accurate cuts from real WebGL captures. No generated
// frames, fake overlays, camera interpolation in post or variable speed.
// node tools/film/edit.mjs [name] [take prefix] [district|fire|corner|sixteen|skylines|waterfront]
import {frameCounts,mixReel,reels} from './sequences.mjs'
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'

const [name='Earth.exe-Preview',prefix,reel]=process.argv.slice(2)
if(!/^[\w.-]+$/.test(name)||(prefix&&!/^[\w-]+$/.test(prefix)))throw Error('Bad take name')
const compact=name.endsWith('-Share')
const root='artifacts/film/'+name, output='artifacts/'+name+'.mp4'
mkdirSync(root,{recursive:true})
const hash=path=>createHash('sha256').update(readFileSync(path)).digest('hex')
const run=(app,args)=>execFileSync(app,args,{encoding:'utf8',windowsHide:true,maxBuffer:8*1024*1024})
const ff=(...args)=>run('ffmpeg',['-hide_banner','-nostdin','-loglevel','error','-y',...args])

// Ranges are half-open. The last image precedes the first in the original take.
if(reel&&!Object.hasOwn(reels,reel))throw Error('Unknown cut')
const camera=reel?reels[reel]:[
  ['front',89,190,'Lakefront inundation'],
  ['hudson',58,202,'Cross the crest into the marina'],
  ['woods',35,75,'Ferns on the trail'],
  ['light',12,72,'Between the oaks'],
  ['canopy',77,128,'Over the neighborhood'],
  ['impact',28,160,'Meteor and detonation'],
  ['front',17,89,'Catch the next crest'],
]
let count=0
const inputs=[], filters=[], video=[], audio=[], cuts=[], sounds=[]
for(const [key,from,to,description] of camera){
  const job=prefix?prefix+key:key==='canopy'?'canopy3':'first-'+key
  const p='artifacts/film/'+job+'/'+key
  const a=JSON.parse(readFileSync(p+'.json','utf8'))
  const size=Number(a.result.nb_read_frames)
  assert.equal(a.key,key)
  assert.equal(a.build,a.after,'Capture inputs changed mid-take')
  assert.deepEqual(a.errors,[])
  assert.equal(a.result.width,1920)
  assert.equal(a.result.height,1080)
  assert.equal(a.result.avg_frame_rate,'30/1')
  assert.equal(size,a.unique)
  assert(to<=size&&from>=0&&to>from)
  const id=inputs.length/2, bus='v'+id
  inputs.push('-i',p+'.mp4')
  filters.push(`[${id}:v]trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS[${bus}]`)
  video.push('['+bus+']')
  cuts.push({description,key,path:p,from,to,start:count,frames:to-from,build:a.build,sha256:hash(p+'.mp4')})
  count+=to-from
}
assert.equal(count,reel?frameCounts[reel]:600)
if(reel)assert.equal(new Set(cuts.map(c=>c.build)).size,1,'Re-record using the same source across all scenes')
const seconds=count/30
filters.push(video.join('')+'concat=n='+video.length+':v=1:a=0[v]')
const rate=48000
// Frame-locked CC0 effects from the game. No music. Event times and all fade
// lengths are expressed in native game frames. Audio-in is in seconds.
function sound(key,frame,frames,db,offset=0,attack=1,release=8,filter=''){
  const procedural=key.startsWith('@')
  const src=procedural?'artifacts/film/foley/'+key.slice(1)+'.wav':'public/audio/'+key+'.mp3'
  const id=inputs.length/2,bus='a'+id
  inputs.push('-i',src)
  const samples=frames*1600
  assert(frame>=0&&release+attack<=frames)
  const chain=['aresample='+rate,'aformat=sample_fmts=fltp:channel_layouts=stereo',
    'atrim=start_sample='+Math.round(offset*rate)+':end_sample='+(Math.round(offset*rate)+samples),
    'asetpts=PTS-STARTPTS',filter,'volume='+db+'dB',
    attack?'afade=t=in:ss=0:ns='+attack*1600:'',
    release?'afade=t=out:ss='+(frames-release)*1600+':ns='+release*1600:'',
    'adelay='+frame*1600+'S:all=1']
  filters.push('['+id+':a]'+chain.filter(Boolean).join(',')+'['+bus+']')
  audio.push('['+bus+']')
  sounds.push({key,frame,frames,db,offset,attack,release,filter,sha256:hash(src)})
}
if(reel)mixReel(reel,cuts,sound,count)
else{
const [,ny,fern,,drone,meteor,loop]=cuts.map(c=>c.start)
const hit=meteor+60-28
// Wrap one complete recording of the breakers around the loop point.
sound('surf',loop,count-loop,3,1.6,28,0)
sound('surf',0,ny+54,3,1.6+(count-loop)/30,0,48)
sound('gust',1,142,-5,9.1,20,37,'lowpass=f=3600')
sound('roll',23,166,-2,0,8,57)
sound('wall',42,96,-5,0,3,33,'lowpass=f=1500')
sound('glass',69,49,-5,0,0,12)
sound('surf',ny-19,fern-ny+28,5,.48,26,15)
sound('boom',ny+11,128,-2,0,0,34)
sound('steel2',ny+60,58,-3,0,7,17)
sound('wall',ny+83,70,-4,0,2,19)
sound('stones1',ny+95,43,-4,0,0,8)
sound('gust',fern-12,drone-fern+62,-9,2.9,18,38,'highpass=f=150')
sound('traffic',fern+22,hit-fern,-12,2.2,48,22)
sound('howl',drone+3,hit-drone+3,0,7.2,61,5)
sound('gust',hit-34,37,2,11.2,31,5)
sound('blast',hit,133,2,0,0,25)
sound('boom',hit+2,142,0,0,0,27)
sound('crack',hit+5,74,-3,0,0,18)
sound('wall',hit+16,95,-4,0,1,24)
sound('slab1',hit+27,32,-3,0,0,7)
sound('glass',hit+32,60,-1,0,0,12)
sound('stones1',hit+42,44,-3,0,0,7)
sound('distant',hit+56,68,-4,0,0,14)
sound('siren',hit+58,89,-11,0,21,36,'lowpass=f=1250')
}
// The sound spans the loop using continuous source samples. A short ramp
// on the encoded endpoints prevents a click in players that skip the AAC
// padding or add a gap when they jump back to the opening frame.
const edges=reel==='waterfront'
  ? ',volume=-0.55dB,afade=t=in:ss=0:ns=192:curve=hsin,afade=t=out:ss='+(count*1600-192)+':ns=192:curve=hsin'
  : ''
filters.push(audio.join('')+'amix=inputs='+audio.length+':duration=longest:normalize=0,apad,atrim=end_sample='
  +count*1600+',highpass=f=27,volume='+(reel==='corner'?4.25:3)+'dB,alimiter=limit=0.73:attack=4:release=90:level=false:latency=true'+(reel==='skylines'?',volume=-0.9dB':'')+edges+'[a]')
writeFileSync(root+'/filter.txt',filters.join(';\n'))
const credit=reel==='skylines'||reel==='waterfront'
  ?'Earth.exe gameplay. Fictional destruction in reconstructed districts. Map data © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright. Tiles by OpenFreeMap. See the included credits for assets and sound.'
  :'Earth.exe gameplay. Map data © OpenStreetMap contributors, ODbL 1.0, https://www.openstreetmap.org/copyright. Lower Manhattan imagery © City of New York, CC BY 4.0. Adapted for the simulation.'
const manifest={seconds,count,rate,cuts,sounds,credit,
  edit:Object.fromEntries(['tools/film/edit.mjs','tools/film/sequences.mjs','tools/film/foley.mjs','tools/corner.mjs'].map(path=>[path,hash(path)]))}
writeFileSync(root+'/plan.json',JSON.stringify(manifest,null,2))
ff(...inputs,'-filter_complex_threads','3','-/filter_complex',root+'/filter.txt','-map','[v]','-map','[a]',
  '-c:v','libx264','-threads','8','-preset',compact?'medium':'fast','-crf',compact?'18':'15',
  ...(compact?['-maxrate','18M','-bufsize','27M']:[]),'-pix_fmt','yuv420p','-colorspace','bt709',
  '-color_trc','bt709','-color_primaries','bt709','-r','30','-g','60','-c:a','aac','-b:a','192k','-ar','48000',
  '-metadata',reel==='waterfront'?'title=Earth.exe | Singapore and Dubai':reel==='skylines'?'title=Earth.exe | Six skylines':reel==='sixteen'?'title=Earth.exe | Sixteen powers':'title=Earth.exe | Lake Michigan and Lower Manhattan','-metadata','comment='+credit,'-movflags','+faststart',output)
const proof=JSON.parse(run('ffprobe',['-v','error','-show_entries',
  'stream=width,height,nb_frames,codec_name,duration,color_space,pix_fmt,avg_frame_rate,sample_rate,channels:format=size,duration',
  '-of','json',output]))
const hashes=ff('-i',output,'-map','0:v:0','-f','framemd5','-').split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split(',').at(-1).trim())
const unique=new Set(hashes).size
const [v,a]=proof.streams
assert.equal(hashes.length,count)
assert.equal(unique,count)
assert.equal(v.avg_frame_rate,'30/1')
assert.equal(v.color_space,'bt709')
assert.equal(Number(a.channels),2)
assert.equal(Number(a.sample_rate),rate)
for(const track of proof.streams)assert(Math.abs(+track.duration-seconds)<.002)
ff('-i',output,'-vf','fps=1,scale=320:180:flags=lanczos,tile=4x'+Math.ceil(seconds/4),'-frames:v','1',root+'/frames.jpg')
writeFileSync('artifacts/'+name+'-credits.txt',credit+'\n\n'+readFileSync('public/credits.txt','utf8'))
writeFileSync(root+'/verification.json',JSON.stringify({...proof,unique,sha256:hash(output)},null,2))
console.log(output,proof,unique,'unique pictures')
