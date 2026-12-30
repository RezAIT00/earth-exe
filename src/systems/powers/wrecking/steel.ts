import { DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping } from 'three'
import { lerp, rng, saturate } from '../../../core/math'

// RG = tangent slope, B = mill scale, A = fresh scrapes. The same filtered
// noise field supplies the fine structure of the airborne dust.
export function millScale(map: DataTexture, low: boolean) {
  const random = rng(48671)
  const n = low ? 128 : 256, mask = n - 1
  const data = new Uint8Array(n * n * 4)
  const field = new Float32Array(n * n), gouge = new Float32Array(n * n)
  for (let cells = 4; cells <= n; cells *= 2) {
    const lattice = Float32Array.from({ length: cells * cells }, random)
    const gain = .67 * Math.pow(4 / cells, .4)
    for (let j = 0; j < n; j++) {
      const y = j * cells / n, row = Math.floor(y), v = y - row
      const a = row * cells, b = ((row + 1) % cells) * cells
      for (let i = 0; i < n; i++) {
        const x = i * cells / n, col = Math.floor(x), u = x - col, next = (col + 1) % cells
        const noise = lerp(lerp(lattice[a + col], lattice[a + next], u),
          lerp(lattice[b + col], lattice[b + next], u), v)
        field[i + j * n] += (noise - .5) * gain
      }
    }
  }
  // Gouges come in broken, roughly parallel fans with tapered ends.
  for (let i = 0; i < 74; i++) {
    const x = random() * n, y = random() * n, a = random() * Math.PI
    const length = n * (.019 + .28 * random() ** 3)
    const count = 1 + Math.floor(random() ** 3 * 6)
    for (let j = 0; j < count; j++) {
      const angle = a + random() * .075, c = Math.cos(angle), s = Math.sin(angle)
      const span = length * (.68 + random() * .45), offset = j * (1.1 + random() * 2)
      for (let step = 0; step < span; step += .5) {
        const u = step / span, side = offset + .71 * Math.sin(4 * u)
        const px = x + step * c - side * s, py = y + step * s + side * c
        const index = (Math.floor(px) & mask) + (Math.floor(py) & mask) * n
        const force = Math.min(1, u * 6, (1 - u) * 3) * (.4 + .6 * random())
        gouge[index] = Math.max(gouge[index], force)
      }
    }
  }
  const height = (x: number, y: number) => {
    const i = (x & mask) + (y & mask) * n
    return field[i] - gouge[i] * .42
  }
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = x + n * y
    data[4 * i] = 255 * saturate(.5 + height(x - 1, y) - height(x + 1, y))
    data[4 * i + 1] = 255 * saturate(.5 + height(x, y - 1) - height(x, y + 1))
    data[4 * i + 2] = 255 * saturate(.5 + field[i])
    data[4 * i + 3] = 255 * gouge[i]
  }
  map.name = 'Wrecking / hammer scale and scoring'
  map.image = { data, width: n, height: n }
  map.wrapS = map.wrapT = RepeatWrapping
  map.magFilter = LinearFilter
  map.minFilter = LinearMipmapLinearFilter
  map.anisotropy = low ? 1 : 4
  map.generateMipmaps = map.needsUpdate = true
}

export function steel(map: DataTexture) {
  const material = new MeshStandardMaterial({ normalMap: map })
  material.name = 'Wrecking / forged gunmetal'
  material.customProgramCacheKey = () => 'forged-steel-v1'
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute vec2 millFinish; varying vec2 vMill;\n' + shader.vertexShader
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n vMill = millFinish;')
    shader.fragmentShader = 'varying vec2 vMill;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec4 mill = texture2D(normalMap, vNormalMapUv);
        vec4 grit = texture2D(normalMap, vNormalMapUv*7.0 + vec2(.17,.53));
        float scaleField = mill.b*.72 + grit.b*.28;
        float scratch = min(1., mill.a + grit.a*.54);
        float worn = clamp(vMill.x + .27*(scaleField-.5) + .78*scratch, 0., 1.);
        float scaleRust = (1.-smoothstep(.12,.32,scaleField))*(1.-worn);
        float enamel = vMill.y * smoothstep(.26,.4,scaleField) * (1.-scratch);
        vec3 steelTone = mix(vec3(.065,.078,.09),vec3(.57,.607,.628),worn);
        steelTone = mix(steelTone,vec3(.24,.075,.029),scaleRust*.85);
        steelTone = mix(steelTone,vec3(.73,.296,.035),enamel);
        diffuseColor.rgb = steelTone*(.53+.93*scaleField)*smoothstep(-.38,.018,vMill.x);
      `)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = clamp(.526-.34*worn+.24*(.50-grit.b)+.27*scaleRust+.18*enamel,.215,.89);
      `)
      .replace('#include <metalnessmap_fragment>', `
        float metalnessFactor = (.69+.265*worn)*(1.-.83*scaleRust)*(1.-.94*enamel);
      `)
      .replace('#include <normal_fragment_maps>', `
        vec2 millSlope = ((mill.rg-.5)*.84 + (grit.rg-.5)*.54)*(1.-.49*worn);
        normal = normalize(tbn*vec3(millSlope,1.));
      `)
  }
  return material
}
