// Screen for obstructed shots, cuts hidden by a roof and sudden camera lifts.
// Use the motion statistics as a review list, since a flash also scores high.
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,existsSync} from 'node:fs'
import {reels} from './sequences.mjs'
import {strict as assert} from 'node:assert'
const [prefix='pack-',reel='sixteen']=process.argv.slice(2)
assert.ok(/^[a-z0-9_-]+$/i.test(prefix)&&Object.hasOwn(reels,reel))
const evidence=[],width=128,height=72,size=width*height
const round=x=>Math.round(100*x)/100
const by=(a,k)=>a.slice().sort((l,r)=>l[k]-r[k])
const mark=(list,k,high=true)=>{
  const r=by(list,k).at(high?-1:0)
  return [r.id,round(r[k])]
}
for(const key of new Set(reels[reel].map(x=>x[0]))){
  const path='artifacts/film/'+prefix+key+'/'+key
  if(!existsSync(path+'.json')){console.log(key,'pending');continue}
  const {frames,errors}=JSON.parse(readFileSync(path+'.json','utf8'))
  assert.deepEqual(errors,[])
  const raw=execFileSync('ffmpeg',['-loglevel','error','-i',path+'.mp4','-vf','scale='+width+':'+height+':flags=area',
    '-an','-f','rawvideo','-pix_fmt','gray','-'],{maxBuffer:32*1024*1024,windowsHide:true})
  assert.equal(raw.length,frames.length*size)
  const series=frames.map(({id,eye},i)=>{
    let l=0,sq=0,change=0,black=0,white=0,texture=0
    for(let j=i*size;j<(i+1)*size;j++){
      const sample=raw[j]
      l+=sample
      sq+=sample**2
      change+=Math.abs(sample-(raw[j-size]??sample))
      black+=Number(sample<12)
      white+=Number(sample>242)
      if(j%width)texture+=Math.abs(sample-raw[j-1])
    }
    const delta=eye.map((x,k)=>x-frames[Math.max(i-1,0)].eye[k])
    return {id,luma:l/size,contrast:Math.sqrt(Math.max(0,sq/size-(l/size)**2)),delta:change/size,
       black:black/size,white:white/size,texture:texture/size,vertical:Math.abs(delta[1]),travel:Math.hypot(...delta)}
  })
  const cuts=reels[reel].filter(c=>c[0]===key)
  const live=series.filter(({id})=>cuts.some(([,from,to])=>id>=from&&id<to))
  const bad=live.filter(a=>a.texture<3||a.black>.5||a.white>.5||a.contrast<10)
  const picks={key,maxChange:mark(live,'delta'),minTexture:mark(live,'texture',false),
    maxWhite:mark(live,'white'),maxBlack:mark(live,'black'),maxLift:mark(live,'vertical'),
    maxMotion:mark(live,'travel'),flat:bad.map(x=>x.id)}
  console.log(key, 'change',picks.maxChange.join('/'),'texture',picks.minTexture.join('/'),
    'lift',picks.maxLift.join('/'),'flat',bad.length)
  evidence.push({picks,series})
}
writeFileSync('artifacts/film/'+prefix+reel+'-motion.json',JSON.stringify(evidence))
