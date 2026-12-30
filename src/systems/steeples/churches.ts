import type { Finish, Model, Point } from '../landmarks/model'
import { rect } from '../landmarks/sites'
import { base, brass, bronze, clear, copper, dark, grey, lime, mosaic, paint, patina, red, rubble, shale, slate, trim, umber } from './material'
import { Wall } from './stonework'
import { board, lamps, walk } from './landings'
import { aisle, buttress, campanile, collar, colonialLantern, cross, crossWing, gable, steeple, stoneTower } from './structure'

function parish(m:Model,x:number,z:number,w:number,d:number,eave:number,h:number,f:Finish) {
  const front=gable(m,x,z,w,d,eave,h,f,shale)
  const bays=Math.floor(w/3.12)
  for(let j=0;j<bays;j++){
    const u=w*((j+.5)/bays-.5)
    front.window(u,1.41,eave*.5,1.46,true,lime,clear,1)
    front.window(u,eave*.5+.55,eave-.866,1.46,true,lime,clear,1)
  }
  for(const s of [-1,1]){
    const wall=new Wall(m,x+w*.5*s,z,s,0)
    const n=Math.max(2,Math.round(d/3.85))
    for(let j=0;j<n;j++){
      const u=d*((j+.5)/n-.5)
      wall.window(u,1.51,eave*.5,1.47,true,lime,clear,1)
      wall.window(u,eave*.5+.65,eave-.809,1.45,true,lime,clear,1)
    }
    wall.box(0,.065,d,.183,eave*.5+.061,eave*.5+.222,lime)
  }
}

// English Gothic nave on the north side of an open court. The Lady
// Chapel and two-storey parish wing leave the void along Hinman open.
export function luke(m:Model){
  // The linear service lane crosses the east edge of the mapped masonry.
  // Pull the apse back from the paved edge, keeping the west wall fixed.
  const x=-9.651,z=1.337,w=12.847,d=44.023
  const west=gable(m,x,z,w,d,12.66,19.41,rubble,slate)
  aisle(m,x,z,w,d,12.66,9)
  for(const s of [-1,1]){
    buttress(west,s*6.08,13.04,lime,.819)
    buttress(west,s*4.103,10.22,rubble,.691)
    west.window(s*5.097,2.375,8.175,1.052,false,lime,clear,1)
    west.box(s*6.08,.148,.796,.65,12.83,13.772,lime)
    const [a,,b]=west.p(s*6.08,0,.148)
    m.loft(rect(.914,.914,a,b),rect(.11,.11,a,b),13.76,15.067,grey,lime)
  }
  west.portal(0,.817,3.14,false,lime)
  west.plaque(0,5.581,.211,4.71,.296,0)
  walk(m,x,24.987,3.56,38.12,-.00646,true)
  lamps(m,x,25.673,4.349)
  board(m,-3.78,34.317,0)
  west.window(0,6.346,15.556,6.674,false,lime,mosaic,5)
  // A small inset wheel sits in the tracery above the clustered lights.
  new Wall(m,x,z+d*.5+.221).wheel(0,12.806,1.292,lime,8)
  west.box(0,.08,8.31,.372,5.908,6.249,lime)
  cross(m,x,z+d*.5,20.736,1.427)
  const east=new Wall(m,x,z-d*.5,0,-1)
  east.window(0,4.219,14.167,5.941,false,lime,mosaic,4)
  for(const s of [-1,1])buttress(east,5.971*s,11.239,grey)
  // The transverse link is lower than the sanctuary. Its two masonry
  // arches look out onto the court, between the two projecting wings.
  parish(m,3.719,-5.269,12.52,22.1,7.884,11.305,grey)
  const chapel=gable(m,13.191,3.91,6.149,40.519,6.294,9.611,rubble)
  aisle(m,13.191,3.91,6.149,40.519,6.294,10,false,lime,clear,false)
  chapel.portal(0,.511,2.29,false,lime)
  walk(m,13.191,25.164,2.27,38.12,-.00646,true)
  chapel.wheel(0,6.23,1.099,lime,8)
  cross(m,13.191,24.177,10.604,1.094,bronze)
  m.box(-2.55,-9.2,4.25,4.25,7.52,15.05,rubble)
  collar(m,-2.55,-9.2,4.26,15,lime)
  m.drum(-2.55,-9.2,1.995,15,17.32,grey,8)
  steeple(m,-2.55,-9.2,4.049,17.31,m.b.height,copper)
}

export function hemenway(m:Model){
  const front=gable(m,-14.636,0,13.244,32.266,9.576,15.394,umber,shale)
  aisle(m,-14.636,0,13.244,32.266,9.576,6,false,umber)
  front.portal(0,.663,3.06,false,lime,1)
  walk(m,-14.636,17.417,3.07,21.367,.0087)
  walk(m,-5.67,14.023,2.361,21.367,.0087)
  front.wheel(0,9.074,2.674)
  for(const s of [-1,1]){
    buttress(front,s*5.763,9.622,umber,1.038)
    front.window(s*4.296,2.04,8.5,1.243,false,lime,clear,1)
  }
  cross(m,-14.636,16.19,16.819,1.546)
  parish(m,3.746,1.802,22.46,22.146,8.507,11.596,red)
  parish(m,18.049,-2.676,6.398,12.986,7.257,9.089,umber)
  gable(m,-5.92,-12.48,3.416,7.61,6.41,8.51,umber)
  stoneTower(m,-5.67,9.572,6.51,m.b.height,umber)
  new Wall(m,-5.67,12.827).portal(0,.666,2.34,true,lime)
}

// The Ridge Avenue tower stands on its own narrow projection. Leave
// the west end polygonal around the apse and its attached sacristies.
export function nicholas(m:Model){
  const x=-.434
  const front=gable(m,x,.077,16.508,39.785,12.473,20.309,red,slate)
  for(const s of [-1,1]){
    const facade=new Wall(m,x+8.254*s,13.218,s,0)
    for(let i=-1;i<=1;i++)facade.window(i*4.058,2.853,11.179,2.228,false,lime,mosaic,2)
    for(let i=-1.5;i<=1.5;i++)buttress(facade,i*4.058,11.66,red)
    front.portal(5.946*s,.816,1.877,false,lime)
    front.window(5.946*s,5.75,12.122,2.16,false,lime,mosaic,2)
    buttress(front,7.777*s,12.879,red,.764)
    const [a,,b]=front.p(7.777*s,0,.236)
    m.drum(a,b,.564,12.748,13.629,lime,8)
    m.drum(a,b,.679,13.629,16.702,copper,8,.04)
  }
  crossWing(m,-.036,-.841,25.045,14.443,11.398,18.616,red)
  gable(m,.378,-11.377,15.112,6.31,10.199,15.056,red)
  m.drum(.33,-18.8,5.403,.09,10.497,red,10,5.403,lime)
  m.drum(.33,-18.8,5.691,10.49,15.61,slate,10,.332,copper)
  for(const s of [-1,1])gable(m,8.29*s-1.96,-16.549,6.278,7.704,5.328,7.848,umber)
  const z=20.598,w=7.69
  campanile(m,x,z,w,27.266,red)
  const gate=new Wall(m,x,z+w*.5)
  gate.portal(0,1.074,3.048,false,lime,2)
  walk(m,x,26.019,3.842,30.16,-.1654)
  for(const s of [-1,1])walk(m,x+5.946*s,21.243,2.15,30.16,-.1654)
  gate.wheel(0,9.225,2.126)
  gate.box(0,.089,w,.304,11.715,11.952,lime)
  steeple(m,x,z,w,27.267,m.b.height,patina)
}

// Tallmadge & Watson's Colonial Revival church faces Raymond Park.
// Freestanding tapered Tuscan columns carry the entablature, pediment
// and a white lantern over a dark red brick sanctuary.
export function congregational(m:Model){
  const x=-.259,z=6.123,w=18.297,d=33.145
  const e=gable(m,x,z,w,d,12.628,17.084,umber,slate,trim)
  aisle(m,x,z,w,d,12.628,7,true,trim,clear,false)
  for(const s of [-1,1]){
    const side=new Wall(m,x+s*w*.5,z,s,0)
    for(let i=-3;i<=3;i++){
      const u=i*d/7
      side.box(u,.116,.341,.108,11.608,12.209,trim)
      side.box(u,.082,2.883,.263,1.56,1.914,trim)
    }
    side.box(0,.153,d,.394,11.999,12.564,trim)
    e.window(7.749*s,2.106,10.944,1.564,true,trim,clear,1)
    e.portal(3.77*s,1.247,2.13,true,trim)
  }
  e.portal(0,1.247,2.59,true,trim,3)
  for(const a of [-3.77,0,3.77])e.window(a,6.483,10.679,1.938,true,trim,clear,2)
  const front=z+d*.5
  m.box(x,front+2.346,12.642,4.74,.117,1.241,base,lime)
  for(let j=0;j<7;j++){
    const y=1.229-j*.154
    m.box(x,front+4.84+j*.331,12.291,.366,.093,y,base,lime)
  }
  for(const s of [-1,1]){
    const a=x+5.924*s
    m.beam([a,2.088,front+4.6],[a,1.072,front+6.894],.069,bronze)
    for(const t of [0,.5,1])m.box(a,front+4.6+2.294*t,.057,.065,.108,2.094-1.016*t,bronze)
  }
  for(const a of [-5.31,-3.099,-1.06,1.06,3.099,5.31]){
    const u=x+a,b=front+3.976,n=m.high?18:10
    m.box(u,b,1.117,1.117,1.242,1.507,trim)
    m.drum(u,b,.549,1.507,1.667,paint,n,.469)
    m.drum(u,b,.431,1.667,10.433,trim,n,.357)
    m.drum(u,b,.381,10.43,10.628,paint,n,.544)
    m.box(u,b,1.082,1.082,10.621,10.914,trim)
    if(m.high)m.detail(()=>{
      for(const y of [1.668,10.205,10.392])m.drum(u,b,y<2?.478:.392,y,y+.054,paint,16)
    })
  }
  m.box(x,front+2.216,12.719,4.713,10.913,11.986,trim,trim,paint)
  for(const h of [11.13,11.9])m.box(x,front+2.262,12.95,4.751,h,h+.156,paint,trim)
  const p=new Wall(m,x,front+4.641)
  m.face([p.p(-6.476,12.061),p.p(6.476,12.061),p.p(0,15.31)],paint)
  for(const s of [-1,1]){
    const a=p.p(6.496*s,12.113,.093),b=p.p(0,15.385,.093)
    const u:Point=[a[0],a[1],front],v:Point=[b[0],b[1],front]
    m.face(s>0?[a,u,v,b]:[u,a,b,v],slate)
    p.bar(6.487*s,12.122,0,15.34,.095,.253,trim,.291)
    p.bar(5.243*s,12.365,0,14.952,.092,.086,trim)
  }
  p.bar(-6.522,12.082,6.522,12.082,.073,.229,trim,.269)
  p.ring(0,13.324,.085,.557,.16,trim,32)
  m.face(p.circle(0,13.324,.557,24).slice(0,24).map(([a,b])=>p.p(a,b,.062)),dark)
  p.bar(-.577,13.324,.577,13.324,.161,.062,trim)
  p.bar(0,12.761,0,13.887,.161,.062,trim)
  if(m.high)m.detail(()=>{for(let i=-22;i<=22;i++)p.box(i*.283,.048,.148,.135,11.603,11.88,trim)})
  colonialLantern(m,x,19.124,m.b.height)
  walk(m,x,29.673,5.69,35.524,-.0924,true)
  lamps(m,x,30.511,6.181)
  gable(m,0,-17.666,9.411,12.942,9.779,13.185,umber,shale)
  m.drum(-.212,-23.848,3.372,.128,7.715,umber,12,3.372,trim)
  m.drum(-.212,-23.848,3.538,7.713,9.276,copper,12,.196)
}

// The Romanesque church and its square corner tower are across Chicago
// Avenue from Lake Street Church. Keep the arcade open in front of the doors.
export function presbyterian(m:Model){
  const main=gable(m,2.736,-1.722,20.244,47.763,11.68,18.11,grey,shale)
  aisle(m,2.736,-1.722,20.244,47.763,11.68,9,true,grey,clear)
  gable(m,-9.807,-17.498,7.093,16.648,9.071,12.418,rubble)
  stoneTower(m,-9.29,18.605,7.655,m.b.height,grey)
  const tower=new Wall(m,-9.29,22.433)
  tower.portal(0,.824,2.294,true,lime)
  tower.wheel(0,8.173,1.971)
  main.wheel(0,11.486,3.398,lime,12)
  for(const s of [-1,1]){
    main.window(s*5.417,6.339,11.168,1.236,true,lime,clear,1)
    buttress(main,s*7.535,10.916,grey,1.071)
  }
  const arc=new Wall(m,2.104,25.751)
  m.box(2.104,23.892,16.947,3.732,.114,.672,base,lime)
  m.box(2.104,23.892,17.098,3.792,5.656,6.713,rubble,lime,base)
  m.box(2.104,23.892,17.344,4.029,6.604,6.899,lime)
  for(let i=0;i<5;i++){
    const u=(i-2)*3.279
    main.portal(u-.632,.685,1.986,true,grey)
    const line=arc.arc(u,4.369,1.31,1.31,m.high?10:5)
    arc.mould(line,line,-.93,.006,base)
    arc.mould(line,arc.arc(u,4.369,1.609,1.609,m.high?10:5),.006,.21,lime)
    for(let j=1;j<line.length;j++){
      const [x,y]=line[j-1],[a,b]=line[j]
      m.face([arc.p(x,y),arc.p(a,b),arc.p(a,5.929),arc.p(x,5.929)],rubble)
    }
  }
  for(let j=0;j<=5;j++){
    const x=(j-2.5)*3.279
    arc.box(x,-.385,.887,1.184,.659,1.149,grey)
    arc.box(x,-.406,.664,1.073,1.149,4.196,grey)
    arc.box(x,-.431,.843,1.188,4.139,4.39,lime)
  }
  for(let j=0;j<3;j++)arc.box(0,.21+j*.338,14.967,.342,.114,.626-j*.151,lime)
  arc.plaque(0,6.032,.162,5.971,.481,4)
  walk(m,2.104,26.624,6.192,38.391,.0135)
  walk(m,-9.29,24.037,2.807,38.391,.0135)
  lamps(m,2.104,27.682,6.908)
  board(m,-3.839,35.2,4)
  cross(m,2.736,22.137,19.628,1.642,brass)
}

export function lake(m:Model){
  const e=gable(m,-1.168,-.857,16.879,36.328,11.089,18.864,rubble,shale)
  aisle(m,-1.168,-.857,16.879,36.328,11.089,7)
  const x=-7.48,z=14.61,w=5.83
  campanile(m,x,z,w,24.117,rubble)
  steeple(m,x,z,w,24.117,m.b.height,shale)
  new Wall(m,x,z+w*.5).portal(0,.784,2.118,false,lime)
  e.portal(2.328,.919,2.78,false,lime)
  walk(m,1.16,18.931,3.57,31.8,.1602)
  walk(m,-7.48,18.94,2.413,31.8,.1602)
  lamps(m,1.16,20.358,4.179)
  board(m,5.853,27.471,5)
  e.window(2.328,6.228,13.493,4.126,false,lime,mosaic,3)
  for(const s of [-1,1]){
    e.window(2.328+s*3.298,6.011,10.822,1.298,false,lime,clear,1)
    buttress(e,2.328+s*4.523,10.8,rubble,.607)
  }
  e.box(2.328,.152,9.394,.37,5.649,5.907,lime)
  cross(m,-1.168,17.354,20.248,1.497,bronze)
  gable(m,8.226,14.781,2.445,5.462,9.813,12.92,grey)
  parish(m,.257,-11.748,26.423,14.129,8.329,11.943,grey)

}
