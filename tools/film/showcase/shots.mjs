// Shot lengths in native 30 Hz frames. All positions are actual game cameras.
// Closed motion around the title. Orbit frames 0-86 end the cut, then 87+
import {takes} from '../takes.mjs'
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>{const u=clamp(x);return u*u*(3-2*u)}
const mix=(a,b,u)=>a+(b-a)*u
const d=(type,at,spot,strength)=>({power:type,at:at/30,spot,strength})
export const shots={
  orbit:{map:'earth',day:1,frames:211,pose(i){
    const t=(i-87)/30
    const center=ease((t-2.13)/1.39)
    const dive=clamp((t-2.78)/1.42)
    const arrive=ease((t-1.47)/1.39)
    return [mix(32.3+1.2*t,40.7095,arrive),mix(-56.9-3.3*t,-74.0113,arrive),
      Math.pow(dive,1.55)*.91,.487*(1-center),.076*(1-center),mix(.659-.021*t,.69,center)]
  }},
  // A longer-lens take for the transition, keeping the real orbit coordinates.
  dive:{map:'earth',day:1,frames:211,pose(i){
    const a=shots.orbit.pose(i)
    const u=clamp((i-167)/39)
    a[2]=Math.max(a[2],.971*u**1.94)
    a[5]*=Math.exp(-1.5*u**7)
    return a
  }},
  // Keep space below the limb for the 4:5 title composition.
  feed:{map:'earth',day:1,frames:211,pose(i){
    const a=shots.dive.pose(i)
    const t=(i-87)/30
    const center=ease((t-2.26)/1.17)
    a[3]=-.055*(1-center)
    a[4]=(.723-.011*t)*(1-center)
    a[5]=mix(1.008-.017*t,a[5],center)
    return a
  }},
  arc:{map:'earth',day:1,frames:211,pose(i){
    const a=shots.feed.pose(i)
    a[4]*=-1
    return a
  }},
  entry:{map:'nyc',day:.944,frames:91,pose(i){
    const t=i/90,h=(1-t)**2,q=Math.exp(-i/7.4)
    return [-66-23*h,242-19*h,-67+21*h,790+300*h+980*q,.112+.397*h+.616*q,-.373-.292*(1-t)-.046*q]
  }},
  hudsonrise:{map:'nyc',day:.93,frames:108,
    from:[-97,227,-35,1108,.485,-.745],to:[-63,241,-72,771,.097,-.37]},
  one:{map:'nyc',day:.82,frames:76,
    from:[-138,317,-380,789,.223,-.995],to:[-163,265,-416,608,.113,-.746]},
  skyline:{map:'nyc',day:1,frames:98,
    from:[-52,245,-76,1092,.28,-.6],to:[-91,240,-50,784,.135,-.403]},
  needle:{map:'g292223',day:.79,frames:84,
    from:[-77,461,-87,1209,.11,.274],to:[-80,317,-56,1087,.23,.532]},
  sunset:{map:'g292223',day:.47,frames:77,
    from:[-455,171,-515,367,.225,.356],to:[-447,188,-491,309,.088,.725]},
  bay:{map:'g1880252',day:.81,frames:90,
    from:[285,56,-116,548,.084,-1.704],to:[302,87,-51,427,.212,-1.315]},
  neon:{map:'g1880252',day:.195,frames:79,
    from:[784,21,224,143,.145,-.96],to:[765,24,232,154,.252,-.529]},
  arch:{map:'g1880252',day:.34,frames:70,
    from:[901,37,-16,284,.24,2.084],to:[880,21,-41,249,.117,2.531]},
  banks:{map:'g292223',day:.475,frames:104,
    from:[61,21,134,326,.201,.979],to:[106,14,148,238,.101,.684]},
  dawn:{map:'g2988507',day:.193,frames:90,
    from:[43,221,-43,546,.112,-1.424],to:[46,203,-25,434,.106,-1.03]},
  night:{map:'g2988507',day:.083,frames:90,
    from:[37,192,-29,469,.162,-1.372],to:[49,228,-42,376,.095,-1.04]},
  tocho:{map:'g1850147',day:.65,frames:90,
    from:[33,141,-26,418,.211,-1.1],to:[1,121,4,329,.143,-1.535]},
  lake:{map:'chicago',day:.73,frames:80,
    from:[-120,155,-115,1037,.29,1.43],to:[-92,159,-102,832,.185,1.692]},
  grove:{...takes.light,frames:88,from:[-.015,38,.035,-.125],to:[.095,36,0,.043]},
  fern:{...takes.woods,frames:69,from:[-.045,23,.61,-.088],to:[.033,22,.61,.051]},
  coffee:{map:'nyc',day:.87,frames:86,
    street:[-34,-26,-54,-22],from:[.07,50,.09,-.09],to:[.275,52,.025,.19]},
  lowrise:{...takes.canopy,frames:79,from:[-708,6,473,100,.37,-1.381],to:[-680,7,468,66,.25,-1.13]},
  street:{...takes.streetfire,frames:76,trigger:undefined,from:[.15,61,.02,-.09],to:[.225,56,0,.105]},
  london:{...takes.thames,frames:255,place:undefined,day:.29,
    from:[454,26,321,186,.147,1.11],to:[446,32,316,174,.087,1.77],
    trigger:d('meteor',73,[443.5,35,314.8],.68)},
  storm:{...takes.lattice,frames:89,place:undefined},
  tidal:{...takes.esplanade,frames:199,place:undefined},
  fall:{...takes.shinjuku,frames:222,place:undefined},
  collapse:{...takes.cantilever,frames:230},
  neoncut:{...takes.canopywalk,frames:128},
  surge:{...takes.basin,frames:151},
  twister:{...takes.twister,frames:243},
  quake:{...takes.faultline,frames:108},
  fire:{...takes.ignite,frames:99},
  vortex:{...takes.vortex,frames:286,place:undefined},
  blast:{...takes.atomic,frames:195},
  peak:{...takes.pinnacle,frames:166,place:undefined},
}
export function frameList(key){
  const take=shots[key]
  if(!take)throw Error('Unknown shot '+key)
  return Array.from({length:take.frames},(_,id)=>{
    const u=id/(take.duration?take.duration*30:take.frames)
    const pose=take.pose?take.pose(id):take.from.map((x,i)=>mix(x,take.to[i],u))
    return {id,pose,event:take.trigger && id===Math.round(take.trigger.at*30)?take.trigger:undefined}
  })
}
