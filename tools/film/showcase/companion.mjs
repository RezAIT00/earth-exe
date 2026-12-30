// Sidecars are kept out of the playable build.
import {readFileSync,writeFileSync} from 'node:fs'
import {maps,rate,sceneCount,cuts,dir} from './cut.mjs'
import {strict as assert} from 'node:assert'
const prefix='artifacts/Earth.exe-Showcase-'
const units=f=>Math.floor(1000*f/rate+.5)
function tc(f){
  const total=units(f),sec=Math.floor(total/1000)
  return '00:00:'+String(sec).padStart(2,'0')+','+String(total%1000).padStart(3,'0')
}
const captions=[
 [0,97,'I made the world in 3D with AI.'],
 [98,180,'[A rush of air over Manhattan]'],
 [182,244,'[Wind moves through the leaves]'],
 [248,331,'[Water laps against the shore]'],
 [338,471,'[Strings swell]'],
 [489,540,'Then I let you'],
 [540,584,'destroy it.'],
 [585,643,'[A meteor roars past and explodes]'],
 [643,685,'[Steel snaps, then a splash]'],
 [685,720,'[Thunder cracks]'],
 [720,809,'[A wave crashes over the harbour]'],
 [810,899,'[Concrete buckles and falls]'],
 [900,959,'[Wind howls]'],
 [960,1018,'[A beam cuts through steel]'],
 [1020,1110,'[A deep rumble builds]'],
 [1110,1147,'[A shock wave bursts]'],
 [1147,1260,'[A blast echoes across the city]'],
 [1263,1350,'EARTH.EXE\\n[One bell rings out]'],
]
let last=0
const srt=captions.map(([i,j,t],n)=>{
  assert(i>=last&&j>i&&j<=sceneCount)
  last=j
  return (n+1)+'\r\n'+tc(i)+' --> '+tc(j)+'\r\n'+t.replaceAll('\\n','\r\n')+'\r\n'
}).join('\r\n')
writeFileSync(prefix+'captions.srt',srt)
const sound=JSON.parse(readFileSync(dir+'/sound-edit.json','utf8'))
const all=readFileSync('public/credits.txt','utf8').replace(/^\uFEFF/,'')
const brief=`EARTH.EXE    /    45-second showcase

I made the world in 3D with AI.
Then I let you destroy it.

All shots come from Earth.exe, a browser-based disaster simulator.
The disasters shown are fictional. The districts are artistic reconstructions.
The camera paths were directed for this film. The game advanced in fixed
steps of 1/30 second per frame during capture. The edit demonstrates the
simulation, and makes no claim about device frame rates or global coverage.
The final orbit continues into the first frame on repeat.

Original instrumental score created with Sound for this film.
The mix combines the score with synthesized effects and CC0 recordings from
the game. Recording sources and asset credits follow below.

${maps}

SHOT LIST
${cuts.map(c=>tc(c.start).slice(3).replace(',','.')+'    '+c.what).join('\n')}

SOUND EFFECTS
${Object.keys(sound.effects).filter(k=>!k.startsWith('@')).sort().join(', ')}
The full game credits follow for the recording sources and visual assets.
Some material credited to the game does not appear in this cut.

${all}`
writeFileSync(prefix+'credits.txt',brief)
console.log('Wrote captions and attribution for',sceneCount,'frames with',sound.cues.length,'sound cues.')
