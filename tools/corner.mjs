// All cue times in 30 fps frames, locked to the three real simulation events.
// Pass the cut's first source frame and screen start to reuse this mix.
export function corner(sound,start,from,frames) {
  function cue(id,frame,n,db,offset=0,attack=1,release=7,filter=''){
    const first=Math.max(from,frame)
    const end=Math.min(frame+n,from+frames)
    const duration=end-first
    if(duration<=1)return
    const a=Math.min(duration-1,first>frame?2:attack)
    const r=Math.min(duration-a,Math.max(1,end<frame+n?5:release))
    sound(id,start+first-from,duration,db,offset+(first-frame)/30,a,r,filter)
  }
  cue('traffic',0,218,-10,7.2,3,48)
  cue('gust',12,190,-9,5.2,32,39)
  cue('crack',23,65,1,0,0,12)
  cue('plate',25,23,-6,0,0,4)
  cue('siren',117,118,-10,.27,28,29,'lowpass=f=2900')
  cue('clap',31,149,3,.025,0,23)
  cue('wall',34,85,-1,0,1,24)
  cue('glass',37,66,3,0,1,17)
  cue('inferno',31,203,-3,.37,37,15)
  cue('boom',46,150,0,0,1,52)
  cue('steel2',47,51,-4,.15,2,18)
  cue('crack',46,54,-1,0,0,25,'lowpass=f=4100')
  cue('stones1',58,41,-4,0,0,14)
  cue('tinkle2',65,19,-8,0,1,5)
  cue('slab4',74,31,-1,0,0,8)
  cue('stones2',85,54,-5,0,1,6)
  cue('slab1',111,31,-5,0,0,11)
  cue('distant',134,67,-4,0,3,20)
  cue('stones4',164,53,-5,.2,2,14)
}
