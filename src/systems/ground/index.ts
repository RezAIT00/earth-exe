import {
  DataTexture, Group, LessDepth, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  RepeatWrapping, TextureLoader, Vector4,
} from 'three'
import type { Texture } from 'three'
import type { Context, System } from '../../core/types'
import { buildGround, subgrade } from './geometry'
import type { Family } from './geometry'
import { common, masonry, paving, street, surface, waterFilm, reflected } from './shaders'
import { Frontage } from './frontage'
import { grove,treeId } from '../landmarks/garden-site'
import { Hardware } from './hardware'
import { Turf } from './turf'
import {surfaceCulling} from '../../core/surfaceCulling'

type Maps = Record<string, { value: Texture }>
type State = { gGrove?:{value:Vector4[]}; gDistrict: {value:Frontage['texture']}; gCenter: {value:Frontage['center']}; gStorm: {value:number}; gDay: {value:number}; gTime: {value:number}; gFront: {value:Frontage['texture']}; gOrigin: {value:Frontage['center']} }

function material(family: Family, maps: Maps, state:State, lite: boolean, evanston = false) {
  const mat = new MeshStandardMaterial({ roughness: .83, metalness: 0 })
  mat.name = 'Ground / ' + family
  const garden=family==='paving'&&!!state.gGrove
  mat.customProgramCacheKey = () => 'ground-v4-' + family+(garden?'-grove':'') + (lite ? '-lite' : '') + (evanston ? '-evanston' : '')
  mat.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, maps, state)
    const asphalt = family === 'street'
    const wall = family === 'masonry'
    const station = wall ? '' : 'flat varying vec2 gLimits;' + (evanston ? 'flat varying vec2 gFinish;' : '')
    const vertex = /* glsl */ `
      attribute vec2 groundUV;
      attribute vec2 groundCode;
      varying vec2 gWorld;
      varying vec2 gUV;
      flat varying vec2 gCode;
      ${station}
      ${wall ? '' : 'attribute vec2 stationLimits;'}
    `
    const init = /* glsl */ `
      gWorld = position.xz;
      gUV = groundUV;
      gCode = vec2(groundCode.x * .01, groundCode.y);
      ${evanston ? `
        float finish = floor(groundCode.y * .125);
        gCode.y = groundCode.y - 8. * finish;
        gFinish = vec2(1. - mod(finish,64.)/63., floor(finish/64.)/63.);
      ` : ''}
      ${wall ? '' : 'gLimits = stationLimits * .125;'}
    `
    shader.vertexShader = vertex + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n' + init)
    if (!wall) {
      shader.vertexShader = shader.vertexShader.replace('#include <beginnormal_vertex>', 'vec3 objectNormal = vec3(0.0,1.0,0.0);')
    }
    const head = common + station + (wall ? '' : waterFilm) + (asphalt ? 'uniform sampler2D gRepairs, gAsphalt, gAperture, gWear;' : 'uniform sampler2D gTurf;')
    const body = wall ? masonry : surface + (asphalt ? street : paving) + '\ntotalEmissiveRadiance+=diffuseColor.rgb*frontLight;'
    shader.fragmentShader = (garden?'#define GARDEN_LOOP\nuniform vec4 gGrove[12];\n':'') + (lite ? '#define GROUND_LITE\n' : '') + (evanston ? '#define EVANSTON_PAVING\n' : '') + head + '\n' + shader.fragmentShader
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n' + body)
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>',
      'normal = normalize(normal + (viewMatrix * vec4(relief,0.0)).xyz);')
    if (!wall) shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',reflected+'\n#include <opaque_fragment>')
    if (asphalt) shader.fragmentShader=shader.fragmentShader.replace('#include <metalnessmap_fragment>',
      '#include <metalnessmap_fragment>\nmetalnessFactor = ironness;')
  }
  return mat
}

export default function create(ctx: Context): System {
  const lite = ctx.tier === 'low' || ctx.mobile
  const group = new Group()
  group.name = 'Ground'
  let disposed = false
  const loader = new TextureLoader()
  const maps: Maps = {}
  function data(uniform: string, name: string, green: number, blue: number) {
    // Neutral material until local image decoding finishes. Also supports headless geometry tests.
    const blank = new DataTexture(new Uint8Array([128, green, blue, 255]), 1, 1)
    blank.needsUpdate = true
    const slot = maps[uniform] = { value: blank as Texture }
    if (typeof document === 'undefined') return
    const url = import.meta.env.BASE_URL + (name.includes('asphalt')?'materials/'+name+'.webp':'ground/' + name + '.jpg')
    loader.load(url, tex => {
      if (disposed) {
        tex.dispose()
        return
      }
      tex.name = 'Ground / ' + name
      tex.wrapS = tex.wrapT = RepeatWrapping
      tex.magFilter = LinearFilter
      tex.minFilter = LinearMipmapLinearFilter
      tex.anisotropy = lite ? 2 : 4
      tex.needsUpdate = true
      slot.value = tex
      blank.dispose()
    })
  }
  data('gAsphalt','worn_asphalt-diff',128,128)
  data('gAperture','worn_asphalt-nor',128,255)
  data('gAggregate', 'aggregate', 128, 128)
  data('gWeather', 'weather', 128, 0)
  data('gRepairs', 'repairs', 0, 0)
  data('gTurf', 'turf', 128, 128)
  data('gMineral', 'mineral', 128, 128)
  if (!lite) data('gSlopes', 'slopes', 128, 158)
  data('gWear', 'wear', 128, 144)
  const frontage=new Frontage(),district=new Frontage(5)
  const state:State = {
    gDistrict:{value:district.texture},gCenter:{value:district.center},
    gFront:{value:frontage.texture},gOrigin:{value:frontage.center},
    gStorm:{value:0},gDay:{value:1},gTime:{value:0},
  }
  const garden=ctx.city.map.id==='g1880252'?grove.map((p,i)=>ctx.city.buildings.find(b=>b.landmark===treeId(i))):undefined
  if(garden)state.gGrove={value:grove.map(([x,z,,,radius])=>new Vector4(x,z,radius*1.31,0))}
  const evanston = ctx.city.map.id === 'evanston'
  const materials = {
    street: material('street', maps, state, lite, evanston),
    paving: material('paving', maps, state, lite, evanston),
    masonry: material('masonry', maps, state, lite),
  }
  const hardware=lite ? undefined : new Hardware(maps.gAggregate,state.gStorm,ctx.city.map.radius)
  const pieces=buildGround(ctx.city.map,hardware)
  const turf=lite ? undefined : new Turf(pieces,state.gTime,state.gStorm)
  for (const piece of pieces) {
    const mesh = new Mesh(piece.geometry, materials[piece.family])
    mesh.name = materials[piece.family].name
    mesh.receiveShadow = true
    group.add(mesh)
  }
  const base = subgrade(ctx.city.map)
  const cull=surfaceCulling(ctx.camera,pieces.map(p=>p.geometry))
  const backing = new MeshBasicMaterial({
    color: 0x494746, depthFunc: LessDepth, polygonOffset: true, polygonOffsetFactor: 0, polygonOffsetUnits: 4,
  })
  if (base) {
    const mesh = new Mesh(base, backing)
    mesh.name = 'Ground / subgrade'
    // Opaque surfaces already populate depth. Early Z rejects covered pixels.
    mesh.renderOrder = 10
    group.add(mesh)
  }
  if(hardware)group.add(hardware.mesh)
  if(turf)group.add(turf.mesh)
  ctx.root.add(group)
  return {
    update(frame) {
      cull()
      // Water in low spots fills over time. A lightning flash can turn the
      // sky overcast immediately, while streets drain gradually afterwards.
      const rain=frame.storm ?? 0,held=state.gStorm.value
      const fill=rain>held?.64:.094
      state.gStorm.value=held+(rain-held)*(1-Math.exp(-Math.max(0,frame.dt)*fill))
      state.gDay.value=frame.daylight
      state.gTime.value=frame.time
      if(garden)for(let i=0;i<garden.length;i++){
        const b=garden[i]
        state.gGrove!.value[i].w=b&&!b.collapsed&&b.sections[0].phase==='intact'?b.id+1:0
      }
      const {x,y,z}=ctx.camera.position
      if (y<278) district.update(ctx.city,x,z,frame.time)
      if (y<42 && !lite) frontage.update(ctx.city,x,z,frame.time)
      hardware?.update(x,y,z)
      turf?.update(x,y,z)
    },
    onEvent(e) {
      if(e.kind==='ui'&&e.action==='reset')state.gStorm.value=0
      frontage.event(e)
      district.event(e)
    },
    dispose() {
      if (disposed) return
      disposed = true
      group.removeFromParent()
      for (const piece of pieces) piece.geometry.dispose()
      base?.dispose()
      backing.dispose()
      hardware?.dispose()
      turf?.dispose()
      frontage.texture.dispose()
      district.texture.dispose()
      for (const mat of Object.values(materials)) mat.dispose()
      for (const slot of Object.values(maps)) slot.value.dispose()
      group.clear()
    },
  }
}
