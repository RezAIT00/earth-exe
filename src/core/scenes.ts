import shots from './skyline-shots.json'
import type {CameraPose} from './orbit'
import type {Power} from './types'

// Same camera and cue sheet used for the optional skyline scenes and for
// recording gameplay. No video is loaded by the player.
type Pose=[number,number,number,number,number,number]
export interface SkylineShot {
  map:string;place:string;duration:number;day:number
  from:Pose;to:Pose
  trigger:{at:number;power:Power;spot:[number,number,number];strength:number}
}
const byMap=new Map((Object.values(shots) as SkylineShot[]).map(s=>[s.map,s]))
export const sceneFor=(id:string)=>byMap.get(id)

// Captures advance two simulation ticks per video frame. Snap the event to
// the same clock on fast, slow and paused displays. Camera stays continuous.
export const cueTick=(s:SkylineShot)=>2*Math.round(30*s.trigger.at)
export const lastTick=(s:SkylineShot)=>2*Math.round(30*s.duration)
export function scenePose(s:SkylineShot,tick:number,still:boolean):CameraPose{
  const u=still?0:Math.min(1,Math.max(0,(tick-2)/lastTick(s)))
  const sample=(i:number)=>s.from[i]+u*(s.to[i]-s.from[i])
  return {x:sample(0),height:sample(1),z:sample(2),distance:sample(3),pitch:sample(4),yaw:sample(5)}
}
