import type {CityInfo} from './types'

export const enum FinishRegion {Default,Pacific,Coast,Thames,Paris}
// These are local art directions. A pin and a city-name search in the same
// neighborhood should receive the same cladding and probability of glazing.
const districts:[number,number,FinishRegion,number][]=[
  [35.69,139.69,FinishRegion.Pacific,38],[34.69,135.5,FinishRegion.Pacific,21],
  [31.235,121.50,FinishRegion.Pacific,26],[22.3,114.16,FinishRegion.Pacific,25],
  [1.29,103.85,FinishRegion.Pacific,15],[37.56,126.98,FinishRegion.Pacific,23],
  [25.19,55.27,FinishRegion.Coast,39],[24.47,54.39,FinishRegion.Coast,29],
  [25.295,51.50,FinishRegion.Coast,20],[51.51,-.09,FinishRegion.Thames,13],
  [48.86,2.34,FinishRegion.Paris,10]
]
export function localFinish(map?:CityInfo){
  if(!map)return FinishRegion.Default
  for(const [lat,lon,t,radius] of districts){
    if(Math.abs(map.lat-lat)>.4)continue
    if(Math.hypot(map.lat-lat,(map.lon-lon)*Math.cos(lat*Math.PI/180))*111.32<=radius)return t
  }
  return FinishRegion.Default
}

export function cladding(region:FinishRegion,height:number,t:number){
  // Existing modular profiles range from flush panel glass (0), masonry (1,2),
  // precast office strips (3), dark curtain wall (4) and flats (5) to sheds.
  switch(region){
    case FinishRegion.Pacific:
      if(height>100)return t<.48?0:t<.82?3:t<.96?4:1
      if(height>33)return t<.23?0:t<.73?3:t<.82?4:t<.94?1:5
      return t<.48?3:t<.69?5:t<.8?1:t<.89?0:t<.94?2:6
    case FinishRegion.Coast:
      if(height>84)return t<.51?0:t<.73?3:t<.82?4:t<.97?1:5
      return t<.39?3:t<.65?1:t<.82?5:t<.9?0:6
    case FinishRegion.Thames:
      if(height>=80)return t<.61?0:t<.84?3:t<.92?4:1
      if(height>=35)return t<.32?0:t<.57?3:t<.82?1:t<.91?4:2
      return t<.21?3:t<.52?1:t<.77?2:t<.91?5:0
    case FinishRegion.Paris:
      if(height>63)return t<.42?0:t<.88?3:1
      return t<.64?1:t<.78?5:t<.94?3:2
  }
}
