import { Color, FogExp2, HemisphereLight, MathUtils, Vector3 } from 'three'
import type { Context, Frame, System } from '../../core/types'
import { createDome } from './dome'
import { createFlashes } from './flashes'
import { createLighting } from './lighting'
import { createSun } from './shadows'
import { Weather } from './weather'

// Working-space linear radiance at ACES exposure 1. The renderer or its
// final output pass owns the only display conversion.
const hazeDay = new Color(.474, .614, .761)
const clearHorizon = new Color(.339,.503,.707)
const hazeNight = new Color(.022,.036,.068)
const hazeSunset = new Color(.655, .359, .224)
const gold = new Color(1, .767, .512)
const sunset = new Color(1, .374, .128)
const moon = new Color(.36, .55, 1)
const skyDay = new Color(.46, .693, 1)
const skyNight = new Color(.31, .51, .92)
const groundDay = new Color(.51, .412, .332)
const groundNight = new Color(.58, .34, .24)
const lakeHorizon = new Color(.464, .664, .931)
const clearSun = new Color(1, .905, .76)
const clearFill = new Color(.525, .711, 1)
const lawns = new Color(.514, .533, .332)

export default function create(ctx: Context): System {
  const { scene, root } = ctx
  const low = ctx.tier === 'low' || ctx.mobile || ctx.renderer.capabilities.maxTextureSize < 4096
  const summer = ctx.city?.map?.id === 'evanston'
  const previousFog = scene.fog, previousBackground = scene.background
  const previousIntensity = scene.environmentIntensity
  const fog = new FogExp2(hazeDay, .00032)
  scene.fog = fog
  // During the opaque pass the dome has yet to render. Holes in the
  // skyline must read as the current horizon, even after sunset.
  if(previousBackground instanceof Color)scene.background=fog.color
  const fill = new HemisphereLight(skyDay, groundDay, 1.46)
  fill.name = 'Sky and street bounce'
  root.add(fill)
  const direction = new Vector3()
  const sun = createSun(ctx, low)
  const lighting = createLighting(ctx, low, direction, summer)
  const dome = createDome(ctx, fog.color, low, summer)
  const flashes = createFlashes(ctx, low)
  const weather=new Weather()
  const stormHaze=new Color(),stormSun=new Color(.47,.602,.78)
  const cinderHaze=new Color(.528,.356,.244)
  let disposed = false

  function update(frame: Frame) {
    weather.update(frame)
    const {storm,dust,flash}=weather
    const day = MathUtils.clamp(frame.daylight, 0, 1)
    const dusk = MathUtils.smoothstep(day,.095,.526)*(1-MathUtils.smoothstep(day,.586,.94))
    const ambient = day * (.5 + .5 * day)
    const sunlit = MathUtils.smoothstep(day, .04, 1)
    // Only clear summer afternoons use the open lakefront balance. Under a
    // storm or at golden hour the shared lighting curves take over.
    const clear = summer ? MathUtils.smoothstep(day, .598, .967) * (1 - storm) : 0
    direction.copy(frame.sun)
    if (direction.lengthSq() < 1e-10) direction.set(-.56, .52, .65)
    direction.normalize()

    stormHaze.setRGB(.196,.258,.304).multiplyScalar(.135+.68*day+flash*.86)
    fog.color.lerpColors(hazeNight, hazeDay, day * day).lerp(hazeSunset, dusk * .68)
      .lerp(clearHorizon, summer ? 0 : MathUtils.smoothstep(day,.65,.98)*(1-storm)*(1-dust))
      .lerp(lakeHorizon, clear)
      .lerp(cinderHaze,dust*.31*(.4+.6*day)).lerp(stormHaze,storm*.97)
    // World applies its shared marine-layer optical distance to these densities.
    fog.density = .00039 - .00007 * day + storm*.00031+dust*.000145 - .000061 * clear
    const street = 1 - MathUtils.smoothstep(ctx.camera.position.y, 12, 124)
    // Local adaptation when the sky fills only a small part of the view.
    // Keep night lamps, lightning peaks and the exposed skyline unchanged.
    const adaptation = street * ambient * (1 - storm)
    // Compensate for the stronger radiance of the open-sky PMREM.
    scene.environmentIntensity = (.064 + .279 * ambient)*(1-storm*.37)*(1 + .16 * adaptation)*(1 - .245 * clear)
    fill.color.lerpColors(skyNight, skyDay, ambient).lerp(clearFill, clear)
    fill.groundColor.lerpColors(groundNight, groundDay, ambient).lerp(lawns, clear)
    fill.intensity = (.277 + .735 * ambient + street * (.055 + .391 * ambient))*(1+.045*storm)+flash*.85+.128*adaptation
    sun.light.color.lerpColors(moon, gold, MathUtils.smoothstep(day,.12,.57)).lerp(sunset, dusk*.88).lerp(stormSun,storm*.88)
      .lerp(clearSun, clear)
    sun.light.intensity = (.27 + 5.87 * sunlit)*(1-.911*storm)*(1+.22*adaptation)+flash*1.7
    sun.update(frame, direction)
    lighting.update(frame, day, weather, clear)
    dome.update(frame, direction, day, dusk,weather)
    flashes.update(frame)
  }

  update(ctx.frame)
  return {
    update,
    restoreGraphics(){
      sun.restoreGraphics()
      lighting.restoreGraphics()
      dome.restoreGraphics()
    },
    onEvent(event) {
      weather.event(event,ctx.frame)
      sun.onEvent(event)
      lighting.onEvent(event)
      flashes.onEvent(event)
    },
    dispose() {
      if (disposed) return
      disposed = true
      flashes.dispose()
      lighting.dispose()
      dome.dispose()
      sun.dispose()
      fill.removeFromParent()
      fill.dispose()
      if (scene.fog === fog) scene.fog = previousFog
      if(scene.background===fog.color)scene.background=previousBackground
      scene.environmentIntensity = previousIntensity
    },
  }
}
