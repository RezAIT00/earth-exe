import * as T from 'three'
import { rng, saturate } from '../../../core/math'
import type { Disaster, Frame } from '../../../core/types'
import { BLOWS, type Target } from './swing'

// All active rigs submit to the same three small buffers. Positions and
// velocities are evaluated from the blow's clock, including skipped frames.
function sheets(name: string, capacity: number, vertex: string, fragment: string, additive = false) {
  const g = new T.InstancedBufferGeometry()
  g.setIndex([0, 1, 2, 0, 2, 3])
  g.setAttribute('position', new T.Float32BufferAttribute([-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3))
  const attribute = (key: string) => {
    const attr = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
    attr.setUsage(T.DynamicDrawUsage)
    g.setAttribute(key, attr)
    return attr
  }
  const center = attribute('originRadius'), axis = attribute('trailAge')
  g.instanceCount = 0
  const material = new T.ShaderMaterial({
    name, transparent: true, depthWrite: false, fog: true,
    blending: additive ? T.AdditiveBlending : T.NormalBlending,
    uniforms: { ...T.UniformsUtils.clone(T.UniformsLib.fog), scaleMap: { value: null }, daylight: { value: 1 } },
    vertexShader: `
      #include <fog_pars_vertex>
      attribute vec4 originRadius, trailAge;
      varying vec2 localUV;
      varying vec4 params;
      void main(){
        localUV = position.xy;
        params = trailAge;
        vec4 mvPosition = modelViewMatrix * vec4(originRadius.xyz, 1.);
        ${vertex}
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      #include <fog_pars_fragment>
      varying vec2 localUV;
      varying vec4 params;
      uniform sampler2D scaleMap;
      uniform float daylight;
      void main(){
        ${fragment}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  })
  const mesh = new T.Mesh(g, material)
  mesh.name = name
  mesh.visible = mesh.frustumCulled = false
  return {
    mesh, reset() { g.instanceCount = 0 },
    push(x: number, y: number, z: number, r: number, a: number, b: number, c: number, t: number) {
      const i = g.instanceCount++
      center.setXYZW(i, x, y, z, r)
      axis.setXYZW(i, a, b, c, t)
    },
    flush(daylight: number) {
      material.uniforms.daylight.value = daylight
      mesh.visible = g.instanceCount > 0
      if (mesh.visible) center.needsUpdate = axis.needsUpdate = true
    },
    dispose() { g.dispose(); material.dispose() }
  }
}

export function contacts(root: T.Group, map: T.DataTexture, low: boolean, capacity: number) {
  const sparks = low ? 42 : 94, clouds = low ? 14 : 30
  const shade = sheets('Wrecking / contact penumbra', capacity, `
      mvPosition += modelViewMatrix * vec4(position.x * originRadius.w, 0., -position.y * originRadius.w, 0.);
    `, `
      float d = dot(localUV,localUV);
      float opacity = exp(-5.2*d)*(1.-smoothstep(.58,1.,d));
      gl_FragColor = vec4(.009,.012,.016, opacity*params.w);
    `)
  const dust = sheets('Wrecking / masonry dust', capacity * clouds, `
      float a = params.x + params.y * params.w;
      float c = cos(a), s = sin(a);
      mvPosition.xy += mat2(c,s,-s,c)*position.xy*originRadius.w;
      params.z *= smoothstep(.3, 1.8, -mvPosition.z / originRadius.w);
    `, `
      vec2 p = localUV*.31 + params.x*.75;
      float t = params.w;
      float base = texture2D(scaleMap,p).b;
      vec2 drift = vec2(.14*t, -.11*t+base*.24);
      float eddy = texture2D(scaleMap,p*1.91+drift).b;
      float fines = texture2D(scaleMap,p*4.81-drift+eddy*.12).b;
      float density = .48*base+.34*eddy+.18*fines;
      float edge = dot(localUV,localUV);
      float alpha = smoothstep(.1,.98,density*1.43+.26-edge)*(1.-smoothstep(.44,.97,edge));
      vec3 powder = mix(vec3(.19,.158,.134),vec3(.79,.694,.583),density);
      powder *= (.16+.84*daylight)*(.76+.4*eddy);
      gl_FragColor = vec4(powder,alpha*params.z);
    `)
  const steel = sheets('Wrecking / hot scale', capacity * sparks, `
      vec2 travel = (modelViewMatrix * vec4(trailAge.xyz, 0.)).xy;
      float extent = length(travel);
      vec2 tangent = extent > .0001 ? travel/extent : vec2(1.,0.);
      float width = max(originRadius.w, -.00072*mvPosition.z);
      mvPosition.xy += tangent * (position.x*(extent+width)-extent)
        + vec2(-tangent.y,tangent.x)*position.y*width;
      params.x = smoothstep(.8,3.,-mvPosition.z);
    `, `
      float hot = 1.-params.w;
      float core = exp(-8.*localUV.y*localUV.y)*(1.-smoothstep(.38,1.,abs(localUV.x)));
      float halo = .19*pow(max(0.,1.-dot(localUV,localUV)),2.);
      vec3 radiance = vec3(8.8,1.2+3.3*hot,.19+hot*hot*1.17);
      gl_FragColor = vec4(radiance,(core+halo)*params.x*hot*(.69+.29*localUV.x));
    `, true)
  dust.mesh.material.uniforms.scaleMap.value = map
  shade.mesh.renderOrder = 1
  dust.mesh.renderOrder = 2
  steel.mesh.renderOrder = 3
  const batches = [shade, dust, steel]
  for (const batch of batches) root.add(batch.mesh)

  function emit(d: Disaster, aim: Target, frame: Frame) {
    const { nx, nz, up, r } = aim, horizontal = Math.sqrt(1 - up * up)
    for (let i = 0; i < BLOWS.length; i++) {
      const time = d.age - BLOWS[i] / 60
      if (time < -1e-7 || time >= 1.4) continue
      const random = rng(d.seed ^ Math.imul(BLOWS[i], 991))
      const count = frame.reducedMotion ? Math.floor(sparks * .26) : sparks
      for (let j = -clouds; j < count; j++) {
        const hot = j >= 0
        const age = Math.max(0, time) - (j % 3 === 0 ? 0 : random() * .11)
        const life = hot ? .22 + random() * .49 : .81 + random() * .47
        const t = age / life
        const angle = random() * 2 * Math.PI, spread = .06 + random() * .34
        const size = random(), drift = random(), weight = .62 + random() * .38
        if (t < 0 || t >= 1) continue
        const speed = r * (1 + i * .105) * (hot ? 2.2 + 3.8 * size : 1.2 + 2.2 * size)
        const side = Math.cos(angle), vertical = Math.sin(angle)
        const forward = up * vertical - spread * horizontal
        const vx = (nz * side + nx * forward) * speed
        const vz = (-nx * side + nz * forward) * speed
        const vy = (horizontal * vertical + up * spread) * speed
        const drag = hot ? 1.36 : 3.03
        const attenuation = Math.exp(-drag * age)
        const distance = (1 - attenuation) / drag
        const x = d.ox + vx * distance, z = d.oz + vz * distance
        const y = d.y + vy * distance
        if (hot) {
          const fall = y - 8.7 * age * age + .1
          if (fall < .03) continue
          const streak = .024 * weight * attenuation
          steel.push(x, fall, z, r * (.009 + drift * .011),
            vx * streak, vy * streak - .41 * weight * age, vz * streak, t)
        } else {
          const gust = t * age * .46
          const rise = r * t * (.11 + .21 * drift)
          const size = r * (.14 + .65 * Math.sqrt(t)) * weight
          const opacity = (.52 + .13 * drift) * (1 - t ** 1.6) * (frame.reducedMotion ? .58 : 1)
          dust.push(x + frame.wind.x * gust, Math.max(.17 * size, y + rise - age * age * 3), z + frame.wind.y * gust,
            size, angle, (drift - .5) * 2.5, opacity, saturate(t))
        }
      }
    }
  }
  return {
    shade, emit,
    reset() { for (const batch of batches) batch.reset() },
    flush(frame: Frame) { for (const batch of batches) batch.flush(frame.daylight * (1 - .52 * (frame.storm ?? 0))) },
    dispose() { for (const batch of batches) batch.dispose() }
  }
}
