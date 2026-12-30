import type {XZ} from '../../core/types'
import type {Site} from './sites'
import {circle,rectangle,chamfered} from './plan'

export const shardPads:XZ[]=[[-26.2,-15],[-3.4,-36.7],[16.3,-26.8],[31.6,-9],[29,4.4],[21.2,23.8],[2.6,36],[-17.5,23.11],[-36,10.4]]
export const shardTips=[309.6,252,308.42,282,290,254,306.41,235,260]
export function shardPlan(y:number){
  // At the top the inner frame is exposed behind the separated glass fins.
  const k=1-.869*y/309.6
  return shardPads.map(([x,z]):XZ=>[x*k+.0045*y,z*k-.0027*y])
}

export function axeR(y:number){
  if(y>160)return Math.max(.28,Math.sqrt(Math.max(0,1-((y-160)/20)**2))*17.95)
  const t=y<72?(72-y)/72:(y-72)/88
  return 28.25-(y<72?3.83:10.3)*t**2.27
}
export function wedge(y:number){
  const south=29.05-Math.max(0,y-26)*.182
  return rectangle(48.56,south+16.6,0,(south-16.6)*.5)
}
export const bishop:XZ[]=[[-40.7,33.5],[-40.7,24],[-36.8,19.6],[-39.6,17.5],[-27.7,.1],[-24.7,-1.4],
  [-13.5,-19.3],[-10.2,-21.5],[2.1,-39],[14,-46.4],[22.5,-40.1],[24.7,-41.6],
  [33.3,-36],[35.2,-37.1],[44.1,-31.2],[37.4,-21.1],[31.1,-17.8],[20.7,-1],[17.7,14.2],
  [11.7,23.1],[1,29.4],[-9.4,27.2],[-12.8,33.5]]
export const bishopParts:XZ[][]=[
  [[-27.7,.1],[-15.1,-18.8],[-1,-27.8],[20.7,-1],[17.7,14.2],[11.7,23.1],[1,29.4],[-9.4,27.2]],
  [[-40.7,24],[-27.7,.1],[1,29.4],[-12.8,33.5],[-40.7,33.5]],
  [[-39.6,17.5],[-27.7,.1],[-9.4,27.2],[-16,33.5]],
  [[-24.7,-1.4],[-13.5,-19.3],[-1,-27.8],[20.7,-1],[-3,22]],
  [[-13.5,-19.3],[2.1,-39],[14,-46.4],[34.4,-32.3],[31.1,-17.8],[20.7,-1]],
  [[-6.77,-18.65],[24.7,-41.6],[33.3,-36],[31.1,-17.8],[20.7,-1]],
  [[16.9,-12.8],[35.2,-37.1],[44.1,-31.2],[37.4,-21.1],[31.1,-17.8]]
]
export const bishopH=[278,210,223,262,260,252,242]
export function gardenSize(y:number){
  const t=Math.min(y,143)/143
  return [19.42+7.29*t*t,21.75+11.88*t**2.24,4.16*t]
}
export function garden(y:number){
  const [w,d,q]=gardenSize(y)
  return rectangle(w*2,d*2,0,q)
}
export const hull:XZ[]=[[-92.3,.05],[-76,-4.51],[-54.6,-8.13],[-21.8,-10.36],[16.61,-10.98],[39.7,-10.4],
  [65.5,-8.74],[84,-5.14],[91.45,-2.63],[92.3,0],[91.45,2.63],[84,5.14],[65.5,8.74],[39.7,10.4],
  [16.61,10.98],[-21.8,10.36],[-54.6,8.13],[-76,4.51]]
const overlapped=[0,12,25,40,55,70,88,104,119,132,143]
const axeHeights=[0,18,37,57,78,100,121,136,150,160,168,174,178]
export const london:Site[]=[
  {id:'shard',name:'The Shard',lat:51.5044651,lon:-.0864901,angle:0,height:309.6,
    plan:shardPads,tiers:[20,52,83,114,143,176,205,231,252,264,277,295].map(y=>[y,shardPlan(y)])},
  {id:'axe',name:'30 St Mary Axe',lat:51.5144751,lon:-.080333,angle:0,height:180,
    plan:circle(28.54,36),plaza:circle(36.88,28),
    tiers:axeHeights.slice(1).map(y=>[y,circle(axeR(y),24)]),
    supports:[[0,[circle(24.82,24)]]]},
  {id:'leadenhall',name:'The Leadenhall Building',lat:51.5138822,lon:-.0822944,angle:-.4,height:224.5,
    plan:chamfered(48.65,58,2.37),pieces:[wedge(0),rectangle(43.2,12.9,0,-22.5)],
    tiers:[26,48,73,98,123,148,173,198,218].map(y=>[y,[...wedge(y).slice(2),[-24.28,-29],[24.28,-29]]]),
    supports:[[0,[rectangle(40.9,12.4,0,-22.3),rectangle(14.4,13.3,0,-10),
      ...[-1,1].flatMap(d=>[rectangle(3.8,36,d*22.38,1),rectangle(3.8,8,d*22.38,24)])]]]},
  {id:'bishopsgate',name:'22 Bishopsgate',lat:51.5143924,lon:-.0830175,angle:0,height:278,
    plan:bishop,pieces:bishopParts,tiers:[[223,[[-27.7,.1],[2.1,-39],[14,-46.4],[44.1,-31.2],[20.7,-1],[11.7,23.1],[1,29.4],[-9.4,27.2]]],
      [242,[[-27.7,.1],[2.1,-39],[14,-46.4],[34.4,-32.3],[20.7,-1],[11.7,23.1],[1,29.4],[-9.4,27.2]]],
      [260,bishopParts[0]]]},
  {id:'fenchurch',name:'20 Fenchurch Street',lat:51.5112699,lon:-.0835386,angle:9.6,height:160,
    plan:garden(143),pieces:[garden(4)],tiers:overlapped.slice(1).map(y=>[y,garden(y)]),
    supports:[[0,[garden(4)]]]},
  {id:'belfast',name:'HMS Belfast',lat:51.5065762,lon:-.0813101,angle:17.9,height:41,draft:4.2,
    plan:hull,tiers:[[8,rectangle(124,16)], [14,rectangle(91,14)],[22,rectangle(53,10,-9)],[31,rectangle(6,6,-27)]],
    supports:[[8,[rectangle(124,15.5),circle(4.8,10,-67,0),circle(4.8,10,65,0)]],
      [14,[rectangle(24,14,-29),rectangle(47,13,9)]],
      [22,[rectangle(13,10,-29),rectangle(6,6,14),rectangle(6,6,-5)]]]}
]
