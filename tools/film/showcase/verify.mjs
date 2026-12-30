// Offline verification of the encoded deliverable. Check the decoded picture
// sequence and the actual AAC track as well as the container declarations.
import {dir,credit,rate,sceneCount} from './cut.mjs'
import {readFileSync,writeFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {execFileSync,spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'
const mode=process.argv[2]??'X',prefix=dir+'/'+mode
const plan=JSON.parse(readFileSync(prefix+'-timeline.json','utf8'))
const source=JSON.parse(readFileSync(prefix+'-stream.json','utf8'))
const bytes=readFileSync(plan.output)
assert.equal(createHash('sha256').update(bytes).digest('hex'),source.hash)
const input=['-threads','6','-i',plan.output]
const exec=(args,encoding='utf8')=>execFileSync('ffmpeg',['-nostdin','-v','error','-xerror',...input,...args],
  {encoding,windowsHide:true,maxBuffer:128*1024*1024})
const [video,audio]=source.streams, tall=mode.endsWith('Feed')
const w=tall?160:288,h=tall?200:162,pixels=w*h
const rows=[]
assert.equal(video.codec_name,'h264')
assert.equal(video.pix_fmt,'yuv420p')
assert.equal(video.color_space,'bt709')
assert.equal(audio.codec_name,'aac')
assert.equal(+audio.sample_rate,48000)
assert.equal(+audio.channels,2)
assert.equal(+video.nb_frames,sceneCount)
assert.equal(video.avg_frame_rate,'30/1')
assert.equal(+video.duration,45)
assert.equal(+audio.duration,45)
assert.equal(bytes.indexOf('moov')+4<bytes.indexOf('mdat'),true)
assert(bytes.indexOf('moov')>0&&bytes.indexOf('mdat')>0)
assert(bytes.includes(Buffer.from(credit)))
const mat=exec(['-filter_threads','3','-vf',`scale=${w}:${h}:flags=area,photosensitivity=bypass=1,metadata=mode=print:file=${prefix}-flash.txt,format=gray`,'-an','-pix_fmt','gray','-f','rawvideo','-'],null)
assert.equal(mat.length,pixels*sceneCount)
const samples=readFileSync(prefix+'-flash.txt','utf8')
const track=(key)=>[...samples.matchAll(new RegExp('lavfi.photosensitivity.'+key+'=([-0-9.]+)','g'))].map(m=>+m[1])
const flash=track('factor'),change=track('frame-badness')
assert.equal(flash.length,sceneCount)
const rnd=f=>Math.round(f*1000)/1000
let key=0
for(let i=0;i<sceneCount;i++){
  const cur=i*pixels,prev=(i?i-1:sceneCount-1)*pixels
  if(plan.selects[key].end<=i)key++
  let hi=0,lo=0,av=0,sq=0,delta=0,sharp=0
  for(let j=0;j<pixels;j++){
    const val=mat[cur+j];av+=val;sq+=val*val
    if(val>246)hi++
    if(val<9)lo++
    delta+=Math.abs(val-mat[prev+j])
    if(j%w)sharp+=Math.abs(val-mat[cur+j-1])
  }
  rows.push({i,shot:plan.selects[key].key,mean:rnd(av/pixels),stdev:rnd(Math.sqrt(sq/pixels-(av/pixels)**2)),white:rnd(hi/pixels),
    black:rnd(lo/pixels),diff:rnd(delta/pixels),detail:rnd(sharp/pixels),weight:flash[i],change:change[i]})
}
const min=(rows,k)=>rows.reduce((a,b)=>a[k]<b[k]?a:b)
const max=(rows,k)=>rows.reduce((a,b)=>a[k]>b[k]?a:b)
const stats=plan.selects.map(c=>{
  const group=rows.slice(c.start+1,c.end)
  const tag=(f,k)=>{const a=f(group,k);return [a.i,a[k]]}
  return {key:c.key,start:c.start,length:c.end-c.start,dark:tag(min,'mean'),light:tag(max,'mean'),
    quality:tag(min,'detail'),low:tag(min,'diff'),high:tag(max,'diff')}
})
const warnings=rows.filter(r=>r.weight<.999)
const summaries={faststart:true,frames:rows.length,loopDelta:rows[0].diff,photosensitivityFilterWouldChange:warnings.map(r=>r.i),
  brightest:max(rows,'mean'),darkest:min(rows,'mean'),weakest:min(rows,'stdev'),lowChange:min(rows,'diff')}
assert(!rows.some(r=>r.mean>244||r.mean<7||r.stdev<7),'Blank frame')
const meter=spawnSync('ffmpeg',['-hide_banner','-nostdin',...input,'-vn','-af','ebur128=peak=true:framelog=verbose','-f','null','-'],
  {encoding:'utf8',windowsHide:true})
assert.equal(meter.status,0)
const sound=meter.stderr.split('Summary:').at(-1)
summaries.sound=Object.fromEntries(['I','Peak','LRA'].map(k=>[k,Number(sound.match(new RegExp('\\b'+k+':\\s*([-\\d.]+)'))?.[1])]))
assert(summaries.sound.Peak<=-1.0&&Math.abs(summaries.sound.I+14.4)<1,'Unexpected loudness')
writeFileSync(prefix+'-frames.json',JSON.stringify(rows))
if(!mode.startsWith('proof')){
  const hashes=exec(['-map','0:v:0','-f','framemd5','-']).split('\n').filter(l=>l&&!l.startsWith('#')).map(l=>l.split(',').at(-1).trim())
  const unique=new Set(hashes).size
  assert.equal(hashes.length,sceneCount)
  assert.equal(unique,sceneCount)
  summaries.unique=unique
}
const output=prefix+'-review.json'
writeFileSync(output,JSON.stringify({file:plan.output,sha256:source.hash,summaries,stats},null,2))
console.log(mode,'validated',source.format.size,'bytes',video.width,'x',video.height,summaries.unique||sceneCount,'frames',summaries.sound,'loop',summaries.loopDelta,
  'dark',summaries.darkest.mean,'light',summaries.brightest.mean,'flash flags',warnings.length,'lowest',summaries.lowChange.diff)
