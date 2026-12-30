import {
  DataTexture, DynamicDrawUsage, Frustum, Group, InstancedBufferAttribute, InstancedMesh,
  Matrix4, MeshBasicMaterial, MeshDepthMaterial, MeshStandardMaterial, PlaneGeometry,
  RGBADepthPacking, Sphere, Vector3,
} from 'three'
import { lerp } from '../../core/math'
import type { Context, Frame } from '../../core/types'
import { figure, wardrobe } from './figure'
import { clip, poseAtlas } from './gait'
import type { Residents } from './people'
import { heights, pedestrians } from './actors'

// The colour and sun-depth passes sample exactly the same two poses. The
// material still uses Three's normal lighting, environment, fog and tone mapping.
const header = `
attribute vec4 jointDye;
attribute vec4 personState;
uniform highp sampler2D crowdPose;
uniform highp sampler2D crowdDye;
vec4 jointAt(float joint) {
  return mix(texelFetch(crowdPose, ivec2(joint, personState.x), 0),
             texelFetch(crowdPose, ivec2(joint, personState.y), 0), personState.z);
}
`
const skin = `
  vec4 pigment = texelFetch(crowdDye, ivec2(jointDye.w, personState.w), 0);
  vec4 localBone = jointAt(jointDye.x);
  if (jointDye.z > 0.) localBone = mix(localBone, jointAt(jointDye.y), jointDye.z);
  if (jointDye.x == 3. || jointDye.x == 8.) {
    localBone = mix(localBone, jointAt(0.), smoothstep(.81, .955, position.y));
  }
  vec4 balance = jointAt(13.);
  mat2 limb = mat2(localBone.x, localBone.y, -localBone.y, localBone.x);
  float twist = (jointDye.x == 1. || jointDye.x == 6. || jointDye.x == 7.
                || jointDye.x == 11. || jointDye.x == 12.) ? balance.y : 0.;
  mat2 torso = mat2(1., -twist, twist, 1.);
`
function animate(material: MeshStandardMaterial | MeshDepthMaterial, poses: DataTexture, dyes: DataTexture) {
  material.onBeforeCompile = shader => {
    shader.uniforms.crowdPose = { value: poses }
    shader.uniforms.crowdDye = { value: dyes }
    shader.vertexShader = header + shader.vertexShader
      .replace('void main() {', 'void main() {' + skin)
      .replace('#include <color_vertex>', '#include <color_vertex>\n vColor.rgb *= pigment.rgb;')
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        objectNormal.yz = limb * objectNormal.yz;
        objectNormal.xz = torso * objectNormal.xz;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (pigment.a > 1.5) {
          float center = sign(position.x) * .219;
          float taper = mix(.69, .87, smoothstep(.86, 1.15, position.y));
          transformed.x = center + (transformed.x - center) * taper;
          transformed.z *= taper;
        }
        transformed.yz = limb * transformed.yz + localBone.zw;
        transformed.xz = torso * transformed.xz;
        transformed.x += balance.x * smoothstep(.1, .95, position.y);
        if (jointDye.x == 7. || jointDye.x == 12.) {
          transformed.x -= sign(position.x) * .115 * balance.z * (1. - smoothstep(.74, 1.128, position.y));
        }
        transformed = mix(vec3(0., 1., 0.), transformed, min(1., pigment.a));`)
  }
  material.customProgramCacheKey = () => 'crowds/pose-v1'
}

function penumbra() {
  const pixels = new Uint8Array(32 * 32 * 4)
  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++) {
    const d = ((x - 15.5) ** 2 + (y - 15.5) ** 2) / 240
    const i = (y * 32 + x) * 4
    pixels[i] = pixels[i + 1] = pixels[i + 2] = 255
    pixels[i + 3] = 255 * Math.max(0, 1 - d) ** 2
  }
  const texture = new DataTexture(pixels, 32, 32)
  texture.needsUpdate = true
  return texture
}

export function crowdRenderer(ctx: Context, residents: Residents) {
  const group = new Group()
  group.name = 'Pedestrians'
  const low = ctx.tier === 'low' || ctx.mobile
  const capacities = low ? [10, 32, 360] : [24, 92, 1100]
  const poses = poseAtlas(), dyes = wardrobe()
  const cloth = new MeshStandardMaterial({ vertexColors: true, roughness: .84 })
  const depth = new MeshDepthMaterial({ depthPacking: RGBADepthPacking })
  animate(cloth, poses, dyes)
  animate(depth, poses, dyes)
  const batches = capacities.map((capacity, level) => {
    const geometry = figure(level)
    const state = new InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(DynamicDrawUsage)
    geometry.setAttribute('personState', state)
    const mesh = new InstancedMesh(geometry, cloth, capacity)
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.name = ['Pedestrians • street', 'Pedestrians • block', 'Pedestrians • distance'][level]
    mesh.count = 0
    mesh.frustumCulled = false
    mesh.raycast = () => {}
    mesh.castShadow = level === 0 || (level === 1 && !low)
    mesh.receiveShadow = true
    mesh.customDepthMaterial = depth
    group.add(mesh)
    return { mesh, state, capacity }
  })
  const soft = penumbra()
  const contact = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new MeshBasicMaterial({ map: soft, color: 0x120f0d, opacity: .44, transparent: true,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, depthWrite: false }),
    capacities[0] + capacities[1] + 3 * (low?42:100))
  contact.count = 0
  contact.name = 'Pedestrians • ground contact'
  contact.instanceMatrix.setUsage(DynamicDrawUsage)
  contact.frustumCulled = false
  contact.raycast = () => {}
  group.add(contact)
  ctx.root.add(group)
  const cast = pedestrians(group,low,ctx.detail)

  const view = new Frustum(), sphere = new Sphere(new Vector3(), 1.45)
  const matrix = new Matrix4(), scale = new Vector3()
  const sole = new Matrix4(), contacts = new Float32Array(6)
  // Static outlines were clipped with a clearance buffer when the graph was
  // built. Recheck a resident after half a metre of travel. Dynamic flood
  // heights are independent of the graph and always checked at draw time.
  const clear = new Float32Array(residents.people.length * 2).fill(Infinity)
  function flush(mesh: InstancedMesh) {
    if (!mesh.count) return
    const a = mesh.instanceMatrix
    a.clearUpdateRanges()
    a.addUpdateRange(0, mesh.count * 16)
    a.needsUpdate = true
  }

  function draw(frame: Frame) {
    const camera = ctx.camera, c = camera.position
    const zoom = camera.zoom / Math.tan(camera.fov * Math.PI / 360)
    const close = (low ? 8 : 13) * zoom, mid = (low ? 24 : 41) * zoom
    const far = Math.min(740, (low ? 193 : 301) * zoom)
    group.visible = frame.mode !== 'globe' && Math.abs(c.y - 1) < far
    for (const b of batches) b.mesh.count = 0
    cast.begin()
    if (!frame.paused) residents.refreshStreet()
    contact.count = 0
    if (!group.visible || !residents.available) return
    camera.updateMatrixWorld()
    view.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const y2 = (c.y - 1) ** 2, limit = far * far
    const people = residents.people
    for (let i = 0; i < people.length; i++) {
      const p = people[i]
      if (p.rescued) continue
      const d2 = (c.x - p.x) ** 2 + (c.z - p.z) ** 2 + (p.path.deck?(c.y-p.path.y-1)**2:y2)
      if (d2 > limit) continue
      const t = residents.blend(i)
      const x = lerp(p.oldX, p.x, t), z = lerp(p.oldZ, p.z, t)
      sphere.center.set(x, p.path.y+1, z)
      if (d2 > 36 && !view.intersectsSphere(sphere)) continue
      if (frame.mode === 'street' && (c.x - x) ** 2 + (c.z - z) ** 2 < .2) continue
      let level = d2 < close * close ? 0 : d2 < mid * mid ? 1 : 2
      while (level < 3 && batches[level].mesh.count >= capacities[level]) level++
      if (level === 3) continue
      const ground=p.path.deck?ctx.walkSurface?.(x,z):ctx.groundDamage?.(x,z)??(ctx.localWood&&x>=358&&z>=153?ctx.walkSurface?.(x,z):undefined)??p.path.y
      if (ground===undefined||ctx.waterHeight(x, z) > ground + .08) continue
      if ((x - clear[2 * i]) ** 2 + (z - clear[2 * i + 1]) ** 2 > .25) {
        if (ctx.city.at(x, z, 1) || (!p.path.deck&&ctx.city.waterAt(x, z))) continue
        clear[2 * i] = x; clear[2 * i + 1] = z
      }
      const phase = lerp(p.oldPhase, p.phase, t), speed = lerp(p.oldSpeed, p.speed, t)
      const bend = lerp(p.oldBend, p.bend, t)
      const breadth = p.height * p.build
      matrix.makeRotationY(lerp(p.oldYaw, p.yaw, t))
      matrix.scale(scale.set(breadth, p.height, p.height))
      matrix.setPosition(x, ground + .003, z)
      const feet = d2 < close * close * .64 ? contacts : undefined
      if (level === 2 || !cast.add(matrix, p.style, d2 < close * close * .32, phase, speed, bend, frame.time, feet)) {
        const { mesh, state } = batches[level]
        const slot = mesh.count++, at = slot * 4
        clip(state.array as Float32Array, at, phase, speed, bend)
        state.array[at + 3] = p.style
        matrix.scale(scale.setScalar(heights[p.style % 4] / 1.76))
        mesh.setMatrixAt(slot, matrix)
      } else if (feet) {
        // Short-range occlusion follows each heel and toe through the stride,
        // fading as the foot leaves the pavement. Same batch as body contact.
        for (let k = 0; k < 6; k += 3) {
          const weight = 1 - feet[k+1] / .12
          if (weight < .08) continue
          sole.makeTranslation(feet[k],.007,feet[k+2]).premultiply(matrix)
          sole.scale(scale.set(.32 * weight, 1, .54 * weight))
          contact.setMatrixAt(contact.count++, sole)
        }
      }
      if (level !== 2) {
        matrix.makeScale(.94 * breadth, 1, .98 * p.height)
        matrix.setPosition(x, ground + .009, z)
        contact.setMatrixAt(contact.count++, matrix)
      }
    }
    for (const b of batches) {
      if (!b.mesh.count) continue
      flush(b.mesh)
      b.state.clearUpdateRanges()
      b.state.addUpdateRange(0, b.mesh.count * 4)
      b.state.needsUpdate = true
    }
    cast.flush()
    flush(contact)
  }

  function dispose() {
    cast.dispose()
    group.removeFromParent()
    for (const { mesh } of batches) {
      mesh.dispose()
      mesh.geometry.dispose()
    }
    contact.dispose()
    contact.geometry.dispose()
    contact.material.dispose()
    soft.dispose()
    poses.dispose()
    dyes.dispose()
    depth.dispose()
    cloth.dispose()
  }
  return { draw, dispose }
}
