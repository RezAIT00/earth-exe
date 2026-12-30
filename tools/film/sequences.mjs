import {corner} from '../corner.mjs'

export const reels={
  waterfront:[
    ['conservatory',38,128,'Singapore · A meteor strikes the Flower Dome'],
    ['crossing',26,157,'Dubai · A boulder hits the footbridge and rebounds into Burj Lake'],
    ['canopywalk',9,103,'Singapore · A beam cuts through the illuminated Supertrees'],
    ['cantilever',56,192,'Dubai · An earthquake breaks the supports of Address Sky View'],
    ['basin',35,146,'Dubai · A wall of water overtakes the fountains'],
    ['conservatory',0,38,'Singapore · A last reflection before impact'],
  ],
  skylines:[
    ['thames',36,155,'London · A meteor hits the west tower and the walkways fall into the Thames'],
    ['esplanade',54,190,'Singapore · A surge overtakes the waterfront'],
    ['lattice',8,64,'Paris · Three lightning strokes hit the antenna'],
    ['shinjuku',85,216,'Tokyo · The twin towers tilt as the street gives way'],
    ['vortex',148,265,'Shanghai · The Pudong towers fall into a gravity well'],
    ['pinnacle',0,125,'Dubai · A pressure front races through downtown'],
    ['thames',0,36,'London · Light on the river before impact'],
  ],
  sixteen:[
    ['harbour',33,92,'A pressure front crosses the East River'],
    ['shatter',1,34,'One window in a Lower Manhattan storefront'],
    ['ignite',7,83,'Flames along the corner facade'],
    ['geyser',0,59,'A ruptured water main lifts the street'],
    ['wrecking',4,62,'The first swing over the rooftops'],
    ['boulder',28,117,'Granite falls into the neighborhood'],
    ['boulder',117,183,'The stone enters Lake Michigan'],
    ['laser',10,75,'A moving cut along the roofs'],
    ['hail',74,133,'Ice sweeps the Chicago Loop'],
    ['streetfire',12,80,'Lightning at street level'],
    ['faultline',5,100,'Seismic failure from the intersection'],
    ['sinkhole',57,125,'Foundations open'],
    ['sinkhole',125,176,'The lower basin'],
    ['impact',38,124,'A meteor reaches the lakefront'],
    ['twister',136,218,'The funnel crosses downtown'],
    ['front',89,182,'A tsunami inundates the neighborhood'],
    ['volcano',115,199,'Eruption in the Loop'],
    ['gravity',176,268,'The gravity well collapses'],
    ['atomic',0,124,'The pressure wave reaches the towers'],
    ['harbour',0,33,'A flash over the river'],
  ],
  corner:[['streetfire',0,225,'Lightning at the intersection']],
  fire:[
    ['impact',50,165,'Impact at the lakeshore'],
    ['streetfire',0,143,'Lightning at the intersection'],
    ['tower',31,82,'Approach over the west side'],
    ['skyline',82,200,'Structural failure from the east'],
    ['impact',27,50,'Approach through lake air'],
  ],
  district:[
    ['front',89,190,'Lakefront inundation'],
    ['hudson',58,164,'Marina'],
    ['woods',36,72,'Ferns'],
    ['light',15,54,'Between the oaks'],
    ['canopy',77,119,'Evanston'],
    ['streetfire',8,106,'Street strike'],
    ['impact',37,157,'Meteor and detonation'],
    ['front',31,89,'The crest'],
  ],
}

export const frameCounts={waterfront:600,skylines:720,corner:225,fire:450,district:600,sixteen:1440}

// Align the leading edge of the pressure wave to source frame 60 (Evanston)
// and frame 48 (Manhattan). Shattering glass reaches the listener afterwards.
function strike(s,frame,urban=false){
  s('blast',frame,128,2,0,0,34)
  s('boom',frame+2,139,urban?-2:0,0,0,33)
  s('crack',frame+6,73,-3,0,0,18)
  s('wall',frame+16,92,-4,0,1,24)
  s('slab1',frame+25,32,-3,0,0,7)
  s('glass',frame+32,60,-1,0,0,12)
  s('stones1',frame+42,44,-3,0,0,7)
  s('inferno',frame+21,95,-7,urban?3.1:6.4,34,31,'lowpass=f=5400')
  s('distant',frame+58,65,-4,0,0,14)
  if(urban){
    s('steel3',frame+26,108,-2,.35,10,20)
    s('roll',frame+48,106,-1,1.13,23,35)
    s('slab3',frame+90,30,-4,0,1,9)
  }else s('siren',frame+59,76,-13,0,21,36,'lowpass=f=1250')
}


function powersMix(cuts,s,count){
  // All times are native frames. For the loop, split the same harbour stems
  // at the cut so the next playback continues the pressure front in sync.
  const [open,glass,fire,jet,hammer,rock,lake,beam,ice,storm,quake,pit,shelf,meteor,wind,surf,vent,gravity,blast,tail]=cuts
  const seam=(key,at,n,gain,offset,fade,release,filter)=>{
    const first=tail.frames-at
    s(key,tail.start+at,first,gain,offset,fade,0,filter)
    s(key,0,n-first,gain,offset+first/30,0,release,filter)
  }
  seam('gust',0,tail.frames+open.frames+5,-5,11.1,12,15)
  seam('blast',12,tail.frames+open.frames-9,-1,0,0,16)
  seam('boom',15,tail.frames+open.frames-10,-2,0,0,18,'lowpass=f=2800')
  seam('@sub',16,37,-3,0,0,8)
  seam('surf',20,tail.frames+open.frames-22,3,4.1,10,10)
  s('roll',2,open.frames+8,-5,2.21,7,18)
  s('steel2',17,open.frames-13,-8,.03,4,15)

  const cue=(c,k,frame,n,db,off=0,fade=1,release=8,eq='')=>{
    const start=c.start+frame
    const size=Math.min(n,count-start)
    if(size>1)s(k,start,size,db,off,fade,Math.min(release,size-fade),eq)
  }
  const sync=(c,k,frame,n,db,off=0,fade=0,release=8,eq='')=>
    cue(c,k,frame-c.from,n,db,off,fade,release,eq)
  cue(glass,'traffic',-4,fire.start+fire.frames-glass.start+15,-9,7.1,6,17)
  sync(glass,'@snap',10,9,-6,0,0,3)
  sync(glass,'glass',10,42,1,0,0,12)
  sync(glass,'tinkle2',14,19,1,0,0,5)
  sync(glass,'tinkle1',24,27,-2,0,0,8)
  cue(fire,'@shock',0,51,-6,.03,1,13)
  cue(fire,'inferno',-7,fire.frames+19,1,4.81,22,16)
  cue(fire,'siren',12,fire.frames-1,-12,.28,19,22,'lowpass=f=2100')
  cue(fire,'slab3',25,35,-7,.01,1,13)
  cue(fire,'crack',42,38,-8,.12,0,12)
  cue(jet,'gust',-7,jet.frames+34,-9,6.4,22,27)
  sync(jet,'steel1',9,31,-3)
  sync(jet,'slab2',10,35,-4)
  sync(jet,'@main',11,65,0,.01,3,20)
  sync(jet,'surf',13,jet.frames+12,4,.6,11,26)
  cue(hammer,'steel3',-4,hammer.frames+17,-5,.11,7,14)
  cue(hammer,'@links',2,20,1,0,0,3)
  cue(hammer,'@links',18,20,0,0,0,5)
  sync(hammer,'steel1',38,31,0)
  sync(hammer,'boom',39,52,-2,0,0,24,'lowpass=f=1800')
  sync(hammer,'wall',40,56,-1,0,0,20)
  sync(hammer,'slab1',41,30,-1)
  cue(rock,'gust',-8,rock.frames+lake.frames+16,-6,9.1,17,24)
  sync(rock,'@fly',31,18,-2)
  sync(rock,'blast',42,89,-1,0,0,37)
  sync(rock,'@sub',42,36,-4,0,0,6)
  sync(rock,'wall',45,79,-2,0,1,21)
  sync(rock,'stones2',48,57,1,0,0,16)
  sync(rock,'slab3',79,34,-3)
  cue(lake,'roll',-10,lake.frames+18,-4,2.3,11,24)
  cue(lake,'stones4',-3,46,-6,.33,6,17)
  sync(lake,'boom',146,67,-2,0,0,29,'lowpass=f=810')
  sync(lake,'surf',148,67,6,3.75,5,28)
  sync(lake,'@main',150,55,-4,.1,6,26)
  cue(beam,'@beam',-5,61,-3,0,5,7)
  cue(beam,'@beam',48,44,-4,.15,7,14)
  cue(beam,'@shear',0,beam.frames+2,-5,0,12,11)
  for(let k=0;k<beam.frames;k+=14){
    cue(beam,'@snap',k,10,-6-k/23,0,0,3)
    cue(beam,'slab'+(1+(k/14)%4),k+2,29,-7,0,0,11)
  }
  cue(beam,'inferno',8,beam.frames+13,-7,5.5,19,18)
  cue(ice,'gust',-12,ice.frames+32,-3,3.4,24,23)
  cue(ice,'howl',-6,ice.frames+27,-4,3.7,17,16)
  cue(ice,'@pellets',-7,ice.frames+13,1,0,11,8)
  for(const at of [0,6,18,39,44,51]){
    cue(ice,'@ice',at,7,-4,0,0,2)
    cue(ice,at%2?'plate':'stones4',at+1,19,at===39?-4:-9,0,0,7)
  }
  corner(s,storm.start,storm.from,storm.frames)
  cue(quake,'traffic',-6,quake.frames+16,-10,1.63,14,21)
  cue(quake,'roll',-14,quake.frames+pit.frames+37,0,2.9,20,30)
  cue(quake,'distant',0,71,-4,0,1,23)
  cue(quake,'steel3',5,quake.frames+27,-5,.15,13,20)
  for(const at of [10,27,45,63,82]){
    cue(quake,'slab'+(at%4+1),at,28,-4,0,0,9)
    cue(quake,'@sub',at+1,30,-8,0,0,12)
  }
  cue(quake,'glass',39,47,-1,0,0,16)
  cue(pit,'plate',1,25,-4)
  for(const at of [60,95]){
    sync(pit,'wall',at,57,-2,0,1,24)
    sync(pit,'stones3',at+3,43,-2,0,1,9)
    sync(pit,'@sub',at,35,-4)
  }
  cue(shelf,'boom',-4,shelf.frames+13,-3,0,1,24)
  cue(shelf,'stones4',-6,shelf.frames+11,0,.21,8,14)
  cue(shelf,'wall',3,shelf.frames,-4,.14,2,19)
  cue(meteor,'gust',-12,meteor.frames+42,-3,10.7,8,24)
  sync(meteor,'@air',33,35,0,1,7,4)
  sync(meteor,'@fly',45,17,-1,0,0,3)
  strike(s,meteor.start+60-meteor.from)
  cue(wind,'howl',-13,wind.frames+32,1,3.52,23,23)
  cue(wind,'gust',-6,wind.frames+35,-1,4.13,24,18)
  cue(wind,'steel2',13,58,-6,.04,9,22)
  cue(wind,'stones3',29,43,-4,0,6,15)
  cue(wind,'@shear',6,76,-8,0,11,20)
  cue(surf,'surf',-11,surf.frames+29,5,3.12,17,23)
  cue(surf,'roll',-5,surf.frames+33,-1,.73,22,29)
  cue(surf,'wall',19,90,-5,.18,4,28,'lowpass=f=1250')
  cue(surf,'glass',51,54,-3,.03,0,18)
  cue(vent,'blast',-6,vent.frames+19,-3,0,0,23)
  cue(vent,'inferno',-6,vent.frames+28,-4,1.1,18,21)
  cue(vent,'distant',8,69,-4,0,2,20)
  cue(vent,'stones1',17,42,-6,.01,1,12)
  cue(vent,'boom',46,76,-4,.06,2,29)
  cue(gravity,'steel3',-12,gravity.frames+9,-1,.19,16,17)
  cue(gravity,'howl',-9,gravity.frames+12,-3,4.8,23,16)
  sync(gravity,'blast',188,50,-3,.13,6,3,'areverse')
  sync(gravity,'@shock',239,53,-1,0,0,19)
  sync(gravity,'boom',240,68,-1,0,0,25)
  cue(blast,'@snap',1,10,-1,0,0,4)
  cue(blast,'@sub',3,36,-2,0,0,8)
  cue(blast,'blast',3,blast.frames+3,0,0,0,25)
  cue(blast,'boom',8,blast.frames+7,0,0,0,39,'lowpass=f=1150')
  cue(blast,'wall',22,91,-1,0,1,22)
  cue(blast,'distant',46,71,0,0,2,20)
  cue(blast,'roll',30,blast.frames-5,0,2.33,23,23)
  cue(blast,'gust',57,blast.frames-54,-1,11.08,19,12)
}

function skylineMix(cuts,s,count){
  const [river,bay,paris,tokyo,shanghai,dubai,loop]=cuts
  const cue=(c,k,at,length,db,offset=0,attack=1,release=8,filter='')=>
    s(k,c.start+at,length,db,offset,attack,release,filter)
  // The loop point is inside one continuous recording, before the meteor
  // passes the camera. Keep the audio sample clock continuous there too.
  for(const [k,db,offset] of [['gust',-4,9.8],['surf',-4,2.4]]){
    cue(loop,k,0,loop.frames,db,offset,13,0)
    s(k,0,55,db,offset+loop.frames/30,0,29)
  }
  cue(river,'@fly',1,19,-2,0,0,4)
  cue(river,'@air',0,22,-3,.94,6,4)
  const hit=51-river.from
  cue(river,'blast',hit,112,1,0,0,31)
  cue(river,'boom',hit+2,113,-2,0,0,31)
  cue(river,'@sub',hit+1,36,-5,0,0,10)
  cue(river,'crack',hit+9,63,-2,0,0,21)
  cue(river,'inferno',hit+11,60,-5,6.3,12,19)
  cue(river,'steel3',hit+23,86,-2,.29,9,16)
  cue(river,'slab2',hit+32,36,-3,0,0,9)
  cue(river,'glass',hit+48,46,-5,0,0,11)
  cue(river,'wall',hit+58,56,-1,.17,3,19)
  cue(river,'surf',hit+52,80,6,3.42,16,17)
  cue(river,'stones3',hit+76,34,-4,0,1,10)
  cue(bay,'surf',-6,157,5,1.1,17,29)
  cue(bay,'roll',-18,166,-1,.74,23,22)
  cue(bay,'gust',-6,148,-4,4.23,27,35)
  cue(bay,'boom',48,76,-4,.22,11,23,'lowpass=f=1400')
  cue(bay,'steel2',63,66,-5,.32,11,21)
  cue(bay,'wall',83,59,-3,.17,2,16)
  cue(bay,'glass',93,47,-3,0,1,12)
  cue(paris,'gust',-6,83,-6,10.9,11,21)
  for(const at of [14,22,35])cue(paris,'@snap',at,11,at===14?-2:-6,0,0,4)
  cue(paris,'clap',16,94,1,0,0,22)
  cue(paris,'@sub',19,37,-2,0,1,9)
  cue(paris,'distant',33,61,-4,0,0,22)
  cue(tokyo,'roll',-10,162,0,2.05,24,31)
  cue(tokyo,'traffic',-4,108,-10,3.8,8,31)
  cue(tokyo,'steel3',2,119,-3,.22,14,25)
  cue(tokyo,'siren',10,122,-13,.28,24,38,'lowpass=f=1800')
  for(const at of [0,23,53,72,95]){
    cue(tokyo,'slab'+(1+at%4),at,35,-4,0,0,9)
    cue(tokyo,'@sub',at+1,34,-6,0,0,11)
  }
  cue(tokyo,'glass',41,53,-2,0,0,13)
  cue(tokyo,'wall',58,91,-1,0,1,24)
  cue(tokyo,'boom',78,65,-3,.1,1,24)
  cue(tokyo,'stones4',98,53,-3,.17,0,21)
  cue(shanghai,'howl',-16,144,-2,3.8,24,29)
  cue(shanghai,'steel3',-6,112,-2,.47,16,15)
  cue(shanghai,'@shear',4,86,-8,0,12,9)
  cue(shanghai,'blast',38,56,-3,.12,11,4,'areverse')
  cue(shanghai,'@shock',94,48,-1,0,0,26)
  cue(shanghai,'boom',94,45,-1,0,0,21,'lowpass=f=1600')
  cue(dubai,'@snap',18,9,-3,0,0,3)
  cue(dubai,'@sub',19,37,-1,0,0,10)
  cue(dubai,'blast',21,123,1,0,0,34)
  cue(dubai,'boom',26,120,0,0,0,31,'lowpass=f=1260')
  cue(dubai,'wall',41,88,-1,0,1,23)
  cue(dubai,'distant',72,72,-2,0,1,19)
  cue(dubai,'roll',38,109,0,1.51,19,30)
  cue(dubai,'gust',74,76,-2,8.3,19,29)
  if(loop.start+loop.frames!==count)throw Error('Unexpected loop position')
}
function waterfrontMix(cuts,s,count){
  const [dome,bridge,grove,towers,wave,loop]=cuts
  const at=(c,k,frame,length,db,offset=0,attack=1,release=8,filter='')=>
    s(k,c.start+frame-c.from,length,db,offset,attack,release,filter)
  if(loop.start+loop.frames!==count||loop.to!==dome.from)throw Error('Waterfront loop does not join')
  // Both ends share the same source samples at the edit boundary.
  for(const [k,gain,offset] of [['surf',-4,2.8],['gust',-6,8.5]]){
    at(loop,k,0,loop.frames,gain,offset,17,0)
    s(k,0,59,gain,offset+loop.frames/30,0,25)
  }
  at(dome,'@fly',38,19,-1,0,0,4)
  at(dome,'@air',38,27,-5,.61,7,10)
  at(dome,'blast',49,94,1,0,0,20)
  at(dome,'@sub',50,37,-3,0,0,10)
  at(dome,'boom',51,94,-2,0,0,25)
  at(dome,'glass',54,58,0,0,0,14)
  at(dome,'steel2',57,67,-3,.06,2,13)
  at(dome,'tinkle2',63,24,-5,0,0,7)
  at(dome,'inferno',58,73,-5,4.16,13,22)
  at(dome,'stones3',90,38,-3,.14,4,17)
  at(bridge,'surf',21,153,3,2.1,16,23)
  at(bridge,'@fly',36,19,0,0,0,4)
  at(bridge,'crack',48,52,0,0,0,17)
  at(bridge,'boom',49,87,-2,0,0,23)
  at(bridge,'slab3',50,33,-2,0,0,6)
  at(bridge,'stones4',54,44,-3,.31,3,14)
  at(bridge,'steel1',62,32,-2,0,1,12)
  at(bridge,'roll',63,104,-3,2.09,14,25)
  at(bridge,'@main',84,65,-4,0,4,25)
  at(bridge,'boom',85,73,-1,0,0,29,'lowpass=f=840')
  at(bridge,'surf',87,81,6,3.85,4,21)
  at(grove,'gust',4,116,-7,6.15,12,26)
  at(grove,'@beam',23,62,-3,0,2,8)
  at(grove,'@shear',24,78,-5,0,10,15)
  at(grove,'@beam',72,41,-5,.16,8,14)
  at(grove,'inferno',29,93,-4,3.8,13,26)
  for(const f of [24,37,56,77]){
    at(grove,'@snap',f,10,-5,0,0,3)
    at(grove,'slab'+(1+f%4),f+2,28,-7,0,0,10)
  }
  at(towers,'roll',44,174,0,1.65,19,28)
  at(towers,'steel3',50,117,-2,.13,14,27)
  at(towers,'traffic',55,130,-12,8.3,14,24)
  at(towers,'crack',69,65,-3,0,0,15)
  at(towers,'glass',74,57,0,0,0,17)
  at(towers,'steel2',94,62,-1,0,1,17)
  at(towers,'wall',102,89,-1,0,2,22)
  at(towers,'siren',108,91,-13,.28,24,32,'lowpass=f=1800')
  for(const f of [87,111,143,166]){
    at(towers,'@sub',f,33,-5,0,0,13)
    at(towers,'slab'+(1+f%4),f+2,34,-4,0,0,9)
  }
  at(towers,'boom',146,66,-2,.04,1,19)
  at(wave,'surf',22,150,5,1.94,24,27)
  at(wave,'gust',25,141,-5,10.22,17,26)
  at(wave,'roll',42,129,-1,2.11,22,38)
  at(wave,'boom',62,81,-3,.14,10,31,'lowpass=f=1300')
  at(wave,'wall',72,67,-3,.11,5,26)
  at(wave,'steel2',91,52,-4,.33,5,22)
  at(wave,'distant',106,65,-6,0,2,25)
}
export function mixReel(name,cuts,s,count){
  if(name==='waterfront')return waterfrontMix(cuts,s,count)
  if(name==='skylines')return skylineMix(cuts,s,count)
  const starts=cuts.map(c=>c.start)
  if(name==='sixteen')return powersMix(cuts,s,count)
  if(name==='corner')return corner(s,0,0,count)
  if(name==='fire'){
    const [,street,city,,tail]=starts
    const hit=60-50
    // Air crossing the loop seam is from a continuous recording.
    const head=count-tail
    s('gust',tail,head,1,10.7,17,0)
    s('gust',0,39,1,10.7+head/30,0,24)
    strike(s,hit)
    corner(s,street,0,143)
    s('gust',city-13,39,-2,11.2,23,14)
    s('traffic',city-8,105,-11,5,17,34)
    strike(s,city+48-31,true)
    return
  }
  if(name!=='district')throw Error('Unknown sequence')
  const [,ny,fern,,drone,street,meteor,loop]=starts
  s('surf',loop,count-loop,3,1.6,26,0)
  s('surf',0,ny+51,3,1.6+(count-loop)/30,0,45)
  s('gust',1,142,-5,9.1,20,37,'lowpass=f=3600')
  s('roll',23,157,-2,0,8,55)
  s('wall',42,96,-5,0,3,33,'lowpass=f=1500')
  s('glass',69,49,-5,0,0,12)
  s('surf',ny-19,fern-ny+28,5,.48,26,18)
  s('boom',ny+11,101,-2,0,0,34)
  s('steel2',ny+44,58,-3,0,7,17)
  s('wall',ny+55,60,-4,0,2,19)
  s('stones1',ny+67,43,-4,0,0,8)
  s('gust',fern-9,drone-fern+62,-9,2.9,18,35,'highpass=f=150')
  s('traffic',fern+11,street-fern+8,-12,2.2,34,22)
  corner(s,street,8,98)
  const hit=meteor+60-37
  s('howl',hit-60,63,-3,7.2,54,5)
  s('gust',hit-34,37,2,11.2,31,5)
  strike(s,hit)
}
