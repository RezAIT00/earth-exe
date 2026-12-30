import { clamp, rng } from '../../core/math'
import { Finish as F, type Home } from '../homes/contract'
import { tint } from './plane'

export interface Opening {
  kind:'window'|'entry'|'garage'|'service'
  l:number; r:number; b:number; t:number
  seed:number; count:number; shutters:number; bay:boolean
  arch?:boolean; guard?:boolean; shade?:boolean
  oriel?:number
}
export interface Storey {
  y:number; top:number; wall:F; paint:number
  openings:Opening[]
}
export interface Elevation {
  side:number; length:number; clearance:number; floors:Storey[]
  screen?:number
}
export interface House {
  elevations:Elevation[]; base:F; baseTone:number; age:number
  prairie:boolean; panes:number; grille:number; shutter:number; belt:boolean
  streetNumber:string; detail:number
}

const cache=new WeakMap<Home,House>()
const reds=[0x914d38,0xb27758,0x8e543e,0xa4684c,0xb28568]
const limestone=[0xb2aa99,0x949089,0xbfb4a3,0xa59e91,0xb9b19e]
export const masonry=(f:F)=>f===F.Brick||f===F.Stone

function opening(x:number,w:number,b:number,t:number,seed:number,count=1):Opening {
  return {kind:'window',l:x-w*.5,r:x+w*.5,b,t,seed,count,bay:false,shutters:0}
}

/** Compute the complete opening schedule before writing any detail layer.
 * No level-specific random calls can move a jamb or change a wall finish. */
export function design(h:Home):House {
  const known=cache.get(h)
  if(known)return known
  const r=rng(h.seed^0x71f031a)
  const select=(a:number[])=>a[Math.floor(r()*a.length)]
  const age=r()
  const prairie=h.wall===F.Brick?r()<.68:h.roof==='hip'?r()<.49:r()<.19
  const base=age>.59 && !h.garage?F.Stone:F.Concrete
  const baseTone=select(limestone)
  const mixed=!h.garage && h.floors>1 && !masonry(h.wall) && r()<(h.wall===F.Stucco?.43:.24)
  const lower=mixed?select(reds):h.paint
  const panes=prairie?3:r()<.52?2:1
  const grille=r()<.23&&prairie?tint(h.accent,1.09):tint(h.trim,.97)
  const shutter=r()<.17?select([0x354335,0x334750,0x393b3b,0x694237]):h.accent
  const hasShutters=!h.garage && r()<(prairie?.19:h.wall===F.Brick?.44:.73)
  const belt=mixed||(!h.garage && r()<(h.wall===F.Brick?.32:.51))
  // A continuous contrasting skirt also wraps around exposed corner lots.
  const skirt=!belt&&!h.garage&&h.floors>1&&!masonry(h.wall)&&
    (h.drive!==0||h.seed%5===0)
  const bayEligible=!h.garage && h.front>5 && r()<(prairie?.63:.41)
  const streetNumber=h.b.name?.match(/^\s*(\d{1,5})\b/)?.[1]??String(100+(h.seed>>>4)%2070)
  // Keep the architectural family stable across opposite elevations. Wide
  // duplexes have a stronger central axis and taller upper-floor openings.
  const arched=!prairie&&(h.w>18 || (h.wall===F.Brick&&h.w>11) || (h.seed>>>7)%5===1)
  const ironwork=h.floors>1 && h.front>3.5 && (h.w>21 || (h.seed>>>9)%6===3)
  const canvas=!ironwork && !h.garage && h.front>5 && (h.seed>>>4)%9===2
  const elevations:Elevation[]=[]
  let detail=0
  const mainHeight=.76+r()*.13
  const sashWidth=.87+r()*.31
  const headHeight=2.23+r()*.20
  for(let side=0;side<4;side++) {
    const length=side%2?h.d:h.w, half=length*.5
    const clearance=[h.front,h.right,.96,h.left][side]
    const front=side===0,rear=side===2
    const sideLot=side===1?1:-1
    const drive=!front&&!rear&&h.drive===sideLot
    const privateWall=!front&&!rear&&clearance<.55
    const profile=rng(h.seed^Math.imul(side,0x69069))
    const floors:Storey[]=[]
    // An entry and the windows above it occupy the same vertical axis.
    const stripes:{x:number;pitch:number}[]=[]
    function group(start:number,end:number,desired:number,max:number) {
      const run=end-start
      if(run<1.35)return
      const count=clamp(Math.round(run/desired),1,max)
      const pitch=run/count
      for(let j=0;j<count;j++)stripes.push({x:start+(j+.5)*pitch,pitch})
    }
    const lane=.9+Math.min(.69,length*.04)
    if(front&&!h.garage){
      const pitch=prairie?3.78:3.05
      // Use wider grouped sashes on the short wing of a three-storey block.
      group(-half+.12,h.doorX-lane,pitch,h.floors===3&&h.doorX<=0?2:3)
      group(h.doorX+lane,half-.12,pitch,h.floors===3&&h.doorX>=0?2:3)
    }else if(!front){
      // A bath or stairwell can still have a high, obscured light where
      // the lot is too tight for an exterior bay or projecting trim.
      const desired=h.garage?(rear?3.24:4.66):privateWall?5.12:rear?3.8:4.13
      const n=clamp(Math.round((length-.52)/desired),rear?2:1,h.floors===3?5:6)
      const pitch=(length-.52)/n
      for(let j=0;j<n;j++)stripes.push({x:(j+.5-n/2)*pitch,pitch})
    }
    const end=profile()<.5?0:stripes.length-1
    const centre=Math.floor(stripes.length/2)
    const exit=rear&&(h.garage||length>4.8)&&length>=3.1?
      (stripes.length>2 && (h.seed>>>4)%3===1?centre:end):-1
    const feature=rear?(end===0?stripes.length-1:0):centre
    const roomier=side===(h.right>=h.left?1:3)
    const pocket=!front&&!rear&&!h.garage&&clearance>1.12&&(h.floors<3||roomier)&&
      (clearance>=3.4||profile()<.42)&&stripes.length>=2
    const casing=!h.garage&&!privateWall&&(hasShutters||profile()<.37)
    const outerPair=!privateWall&&!front&&!rear&&pocket&&!prairie&&length>8.5
    const repeated=profile()<.53
    let hasBay=false
    for(let floor=0;floor<h.floors;floor++){
      const y=h.foundation+floor*h.floorHeight
      const top=floor===h.floors-1?h.eave:y+h.floorHeight
      const wall=mixed&&floor===0?F.Brick:skirt&&floor===0?F.Shake:h.wall
      const paint=floor===0?(skirt?tint(lower,.82):lower):h.paint
      const openings:Opening[]=[]
      const sill=y+mainHeight+(floor>0?.095:0)
      const head=y+headHeight
      const row=rng(h.seed^Math.imul(1+side*3+floor,0x12b936f))
      const seed=()=>Math.floor(row()*0x7fffffff)
      if(h.garage){
        if(front){
          const n=length<5.83?1:length<7.2 && row()<.53?1:clamp(Math.floor(length/3.08),2,4)
          const pitch=length/n, width=Math.min(n===1?5.04:3.49,pitch-.59)
          for(let j=0;j<n;j++){
            const o=opening(-half+pitch*(j+.5),width,y,Math.min(top-.213,y+2.18),seed())
            o.kind='garage'
            openings.push(o)
          }
        }else{
          for(let i=0;i<stripes.length;i++){
            const {x,pitch}=stripes[i]
            if(i===exit){
              const o=opening(x,Math.min(.976,pitch-.32),y,y+2.045,seed())
              o.kind='entry'
              openings.push(o)
              continue
            }
            const broad=pitch>2.43 && (rear||pitch>4.1||repeated)
            const width=Math.min(pitch-.49,broad?Math.min(2.63,pitch*.581):1.31)
            const count=broad?(width>2.23?3:2):1
            const bottom=privateWall?1.46:rear?1.02:repeated?1.23:1.37
            openings.push(opening(x,width,y+bottom,y+2.024,seed(),count))
          }
        }
      }else{
        if(front){
          if(floor===0){
            const door=opening(h.doorX,1.12,y,y+2.18,seed())
            door.kind='entry'
            openings.push(door)
          }else if(length>6.3||row()>.18){
            const arch=arched&&floor===h.floors-1
            const width=arch?Math.min(1.484,length*.113):Math.min(1.15,sashWidth)
            const o=opening(h.doorX,Math.max(width,.88),sill,arch?top-.332:head,seed())
            o.arch=arch
            openings.push(o)
          }
        }
        for(let i=0;i<stripes.length;i++) {
          const {x,pitch}=stripes[i]
          if(!front && floor===0 && i===exit){
            const o=opening(x,Math.min(1.35,pitch-.52),y,y+2.18,seed())
            o.kind='service'
            openings.push(o)
            continue
          }
          const flank=front&&floor===0
          const main=!front && i===feature && pitch>2.54&&!privateWall
          const doubleChance=front?.39:privateWall?.19:h.floors===3?.31:repeated?.61:.37
          const wide=pitch>(prairie?2.57:2.94) && (flank || main || row()<doubleChance)
          let count=wide?2:1
          if(wide && pitch>4.03 && flank && row()<.61)count=3
          if(main && pitch>3.51 && floor<2 && (prairie||pocket||floor===0))count=3
          const normal=count===1?sashWidth:count===2?1.9:2.55
          let width=Math.min(pitch-.54,front?normal:Math.min(normal*1.19,Math.max(normal,pitch*.48)))
          width=Math.max(.70,width)
          const high=!front && (privateWall||(!main&&row()<(rear?.22:.16)))
          const low=main||(flank&&wide)
          const o=opening(x,width,high?y+(privateWall?1.57:1.33):sill-(low?.132:0),head,seed(),count)
          if(main&&pocket && (floor===1||(!floor&&!drive))){
            // The first floor stays within the wall's collision margin.
            // A wider cantilever upstairs is high enough to walk under.
            o.oriel=floor===0?.138:Math.min(.71,clearance*.39)
          }else if(!front && pitch-width>1.13){
            const wing=outerPair&&floor===1&&(i===0||i===stripes.length-1)
            if(wing||casing&&count===1&&!high&&floor<2)o.shutters=Math.min(.405,(pitch-width-.45)*.46)
          }
          if(flank && bayEligible && !hasBay && pitch>2.91){
            const hw=Math.min(1.60,(pitch-.47)*.5)
            const available=Math.abs(x-h.doorX)-hw
            if(available>Math.max(.94,h.porchWidth*.5+.21)){
              o.bay=hasBay=true
              o.l=x-hw;o.r=x+hw;o.b=y+.51;o.count=3
            }
          }
          if(front&&hasShutters&&!o.bay&&count===1&&pitch>width+1.04){
            o.shutters=Math.min(.431,(pitch-width-.35)*.48)
          }
          if(front&&!o.bay){
            if(floor>0 && ironwork && pitch>3 && (h.floors===3?Math.abs(x)>length*.3:wide||Math.abs(x-h.doorX)>length*.27)){
              o.guard=true
              o.b=y+.314
              o.shutters=0
              o.l=x-.909;o.r=x+.909;o.count=2
            }else if(canvas && pitch-width>.6 && (floor>0 || Math.abs(x-h.doorX)>h.porchWidth*.5+width*.5+.48)){
              o.shade=true
              o.shutters=0
            }
          }
          openings.push(o)
        }
      }
      openings.sort((a,b)=>a.l-b.l)
      for(const o of openings)detail+=o.kind==='window'?o.count:2
      floors.push({y,top,wall,paint,openings})
    }
    const screen=!front&&clearance>.42&&length>5.2&&profile()<(h.garage?.49:.29)?
      freePanel(length,floors[0].openings):undefined
    elevations.push({side,length,clearance,floors,screen})
  }
  const result={elevations,base,baseTone,age,prairie,panes,grille,shutter,belt:belt||skirt,streetNumber,detail}
  cache.set(h,result)
  return result
}

// Leave space on both sides of the trellis for casings, shutters and rain pipes.
function freePanel(length:number,openings:Opening[]) {
  let start=-length*.5+.43,x: number|undefined,gap=1.18
  function reserve(end:number) {
    if(end-start>gap){x=(start+end)*.5;gap=end-start}
  }
  for(const o of openings){
    const margin=o.shutters+.27
    reserve(o.l-margin)
    start=o.r+margin
  }
  reserve(length*.5-.43)
  return x
}
