import { DoubleSide, MathUtils, MeshLambertMaterial, MeshStandardMaterial, Vector2, Vector3 } from 'three'
import type { Context, Frame, System } from '../../core/types'
import { homeSites } from '../homes/layout'
import { maps } from './arrays'
import {read as debrisMap} from '../debris/finish'
import { lotLight } from './entrance'
import { lotTexture } from './lots'
import { glazing } from './glazing'
import { surface } from './surface'
import { shading } from './shading'
import {districtShade} from './district'

const varying = /* glsl */ `
varying vec2 vHouseUV;
varying vec3 vHouseRest;
flat varying vec4 vHousePart;
`
const attributes = /* glsl */ `
attribute float finish;
attribute float seed;
attribute vec2 damage;
`
const uniforms = /* glsl */ `
uniform highp sampler2DArray hFinishes;
uniform highp sampler2DArray hRelief;
uniform highp sampler2DArray hViews;
uniform sampler2D hRubble;
uniform sampler2D hBrokenNormal;
uniform vec3 hWeather;
uniform vec2 hWind;
`

export type HomeMaterial = System & { material: MeshStandardMaterial; distant:MeshLambertMaterial }

/** Both finishes share their images and the same floor transforms. */
export default function homeMaterial(ctx:Context):HomeMaterial {
  const low=ctx.mobile||ctx.tier==='low'
  const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,roughness:.72})
  material.name='Evanston / residential finishes'
  const texture=maps(low)
  const rubble=debrisMap('rubble-diff',low),brokenNormal=debrisMap('rubble-nor',low,true)
  const homes=ctx.city?.buildings?.length ? homeSites(ctx.city) : []
  const lots=homes.length?lotTexture(homes):undefined
  const weather={value:new Vector3()},wind={value:new Vector2()}
  let disposed=false
  const variant=(low?'mobile':'full')+(lots?'-homes':'-standalone')
  material.customProgramCacheKey=()=>'evanston/finishes/'+variant+'-v3'
  const distant=new MeshLambertMaterial({vertexColors:true,side:DoubleSide})
  distant.name='Evanston / distant finishes'
  distant.customProgramCacheKey=()=>'evanston/distant-v1'
  for(const target of [material,distant])target.onBeforeCompile=shader=>{
    shader.uniforms.hFinishes=texture.slots.finishes
    shader.uniforms.hRelief=texture.slots.relief
    shader.uniforms.hViews=texture.slots.views
    shader.uniforms.hWeather=weather
    shader.uniforms.hRubble={value:rubble}
    shader.uniforms.hBrokenNormal={value:brokenNormal}
    shader.uniforms.hWind=wind
    if (lots) shader.uniforms.hLots={value:lots}
    shader.vertexShader=varying+attributes+shader.vertexShader.replace('#include <uv_vertex>',`
      #include <uv_vertex>
      vHouseUV=uv;
      vHouseRest=position;
      vHousePart=vec4(finish,seed,damage);
    `)
    if(target===distant){
      shader.fragmentShader='#define HOUSE_LOW\n'+varying+uniforms+shader.fragmentShader
        .replace('void main() {',surface+'\nvoid main() {')
        .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+districtShade)
      return
    }
    const switches=(low?'#define HOUSE_LOW\n':'')+(lots?'#define HOUSE_LOTS\n':'')
    shader.fragmentShader=switches+varying+uniforms+shader.fragmentShader
      .replace('void main() {',surface+lotLight+glazing+'\nvoid main() {')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n'+shading)
      .replace('#include <aomap_fragment>',`
        #include <aomap_fragment>
        reflectedLight.indirectDiffuse*=homeAO;
        reflectedLight.indirectSpecular*=mix(.54,1.,homeAO);
      `)
  }
  function update(f:Frame) {
    if (disposed) return
    weather.value.set(MathUtils.clamp(f.daylight,0,1),MathUtils.clamp(f.storm??0,0,1),f.reducedMotion?0:f.time)
    if (f.wind) wind.value.copy(f.wind).normalize()
  }
  update(ctx.frame)
  return {
    material,distant,update,
    dispose() {
      if (disposed) return
      disposed=true
      texture.dispose();rubble.dispose();brokenNormal.dispose()
      lots?.dispose()
      material.dispose();distant.dispose()
    },
  }
}
