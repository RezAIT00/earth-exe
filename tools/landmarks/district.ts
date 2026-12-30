// Prepare the same footprint, survey and cuts as the game when checking
// or baking a district. Keep this Node-only loader out of the player build.
import {readFileSync} from 'node:fs'
import {prepareCity} from '../../src/core/city'
import {prepareBridges} from '../../src/systems/bridges/sites'
import {prepareHomes} from '../../src/systems/homes/layout'
import {prepareLandmarks} from '../../src/systems/landmarks'
import type {MapData} from '../../src/core/types'

export function district(id:string){
  const file='public/geo/'+id+'.json'
  const raw=readFileSync(file)
  const map=JSON.parse(raw.toString()) as MapData
  if(id==='nyc'){
    const survey=JSON.parse(readFileSync('public/geo/nyc-survey.json','utf8'))
    for(const key in survey)if(map.buildings[+key])map.buildings[+key].steps=survey[key]
  }
  prepareBridges(map)
  prepareLandmarks(map)
  prepareHomes(map)
  return prepareCity(map)
}
