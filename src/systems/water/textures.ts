import * as THREE from 'three'
import { clamp, lerp, rng } from '../../core/math'
import type { City, XZ } from '../../core/types'

// A tile of short, wind-biased wave slopes, with independent turbulence and
// fine bubble masks packed into BA. Generated once per city, in linear space.
export function waveTexture() {
  const n = 256, random = rng(41733)
  const texels = new Uint8Array(n*n*4)
  const tile = Float32Array.from({length:n*n}, random)
  const slopes = new Float32Array(n*n*2)
  const c = new Float32Array(n), s = new Float32Array(n)
  // Integer frequencies wrap exactly. Rotate the phase for each wave using
  // separability so there are no per-pixel trigonometric calls.
  for (let j=0; j<40; j++) {
    const k = 4 + random()**2*40
    const angle = (random() + random() - 1)*1.9
    const u = Math.round(k*Math.cos(angle)), v = Math.round(k*Math.sin(angle))
    const phi = random()*Math.PI*2
    for (let x=0; x<n; x++) {
      c[x] = Math.cos(2*Math.PI*u*x/n+phi)
      s[x] = Math.sin(2*Math.PI*u*x/n+phi)
    }
    for (let y=0; y<n; y++) {
      const a = Math.cos(2*Math.PI*v*y/n)/k, b = Math.sin(2*Math.PI*v*y/n)/k
      for (let x=0; x<n; x++) {
        const w = c[x]*a-s[x]*b, i = 2*(y*n+x)
        slopes[i] += u*w
        slopes[i+1] += v*w
      }
    }
  }
  function noise(x:number,y:number,count:number) {
    const ix = Math.floor(x), iy = Math.floor(y)
    const x0 = ix & (count-1), y0 = (iy & (count-1))*n
    const x1 = (ix+1) & (count-1), y1 = ((iy+1) & (count-1))*n
    x -= ix
    y -= iy
    x *= x*(3-2*x)
    y *= y*(3-2*y)
    return lerp(lerp(tile[y0+x0],tile[y0+x1],x),lerp(tile[y1+x0],tile[y1+x1],x),y)
  }
  for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
    const i = y*n+x
    const u = (x+13*noise(x/32,y/32,8))/n, v = (y+12*noise(x/32+3,y/32,8))/n
    const f = .44*noise(8*u,8*v,8)+.28*noise(16*u,16*v,16)
      +.17*noise(32*u,32*v,32)+.11*noise(64*u,64*v,64)
    const fine = noise(64*u,64*v,64)*.64 + tile[i]*.36
    texels[i*4] = clamp(128+slopes[i*2]*13,0,255)
    texels[i*4+1] = clamp(128+slopes[i*2+1]*14,0,255)
    texels[i*4+2] = clamp(128+(f-.5)*385,0,255)
    texels[i*4+3] = clamp(255-590*Math.abs(fine-.51),0,255)
  }
  const t = new THREE.DataTexture(texels,n,n)
  t.name = 'Water | capillary waves and foam'
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.magFilter = THREE.LinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

// A top-down map in metres for short reflected rays, lee wakes and shore break.
// R/G/B store roof height at three footprint widths. A stores the coastline.
// Coarser footprints reduce holes between ray samples on long, grazing views.
export function coastTexture(city:City, low:boolean) {
  const n = low ? 256 : 512
  const extent = city.map.radius*1.12
  const scale = n/(2*extent)
  const bytes = new Uint8Array(n*n*4)
  const owners = new Uint32Array(n*n)
  const scratch = new Uint8Array(n*n)
  const intersections:number[] = []
  function rasterize(outline:XZ[], water:number, owner=0) {
    let bottom = n, top = 0
    for (const v of outline) {
      bottom = Math.min(bottom, Math.ceil((v[1]+extent)*scale-.5))
      top = Math.max(top, Math.ceil((v[1]+extent)*scale-.5))
    }
    const h = owner ? city.buildings[owner-1].height : 0
    for (let j=Math.max(bottom,0); j<Math.min(top,n); j++) {
      const z = (j+.5)/scale-extent
      intersections.length = 0
      for (let i=0, k=outline.length-1; i<outline.length; k=i++) {
        const a=outline[k], b=outline[i]
        if ((a[1]>z) !== (b[1]>z)) {
          const x = lerp(a[0], b[0], (z-a[1])/(b[1]-a[1]))
          intersections.push(clamp(Math.ceil((x+extent)*scale-.5),0,n))
        }
      }
      if (intersections.length>2) intersections.sort((a,b)=>a-b)
      else if (intersections[0]>intersections[1]) intersections.reverse()
      for (let k=1; k<intersections.length; k+=2) {
        for (let x=intersections[k-1]; x<intersections[k]; x++) {
          const at = j*n+x
          if (!owner) bytes[at*4+3] = water
          else if (!owners[at] || h>city.buildings[owners[at]-1].height) owners[at] = owner
        }
      }
    }
  }
  for (const a of city.map.areas) if (a.kind==='water') {
    rasterize(a.outline,255)
    if (a.holes) for (const hole of a.holes) rasterize(hole,0)
  }
  for (const b of city.buildings) rasterize(b.outline,0,b.id+1)
  const t = new THREE.DataTexture(bytes,n,n)
  t.name = 'Water | skyline and coastline'
  t.magFilter = t.minFilter = THREE.LinearFilter

  function dilate(src:number, dst:number, step:number) {
    for (let y=0; y<n; y++) for (let x=0; x<n; x++) {
      const i = y*n+x, p = 4*i+src
      scratch[i] = Math.max(bytes[p], x>=step ? bytes[p-step*4] : 0, x<n-step ? bytes[p+step*4] : 0)
    }
    const row = n*step
    for (let i=0; i<scratch.length; i++) {
      bytes[4*i+dst] = Math.max(scratch[i], i>=row ? scratch[i-row] : 0, i<scratch.length-row ? scratch[i+row] : 0)
    }
  }

  // Rebuild only after structural damage. Keep the shore mask on the CPU so
  // changing a skyline never requires another polygon scan or any GPU readback.
  function refresh() {
    let changed = !t.version
    for (let i=0; i<owners.length; i++) if (owners[i]) {
      const b = city.buildings[owners[i]-1]
      let height = b.collapsed ? 0 : b.height
      if (b.integrity<1 && !b.collapsed && b.sections.length) {
        let j=b.sections.length-1
        while (j>=0 && b.sections[j].phase!=='intact') j--
        height = j<0 ? 0 : b.sections[j].y1
      }
      const h = Math.min(255,Math.round(height*.5))
      if (bytes[i*4]!==h) {
        bytes[i*4] = h
        changed = true
      }
    }
    if (changed) {
      dilate(0,1,1)
      dilate(1,2,2)
      t.needsUpdate = true
    }
  }
  refresh()
  function navigable(x:number,z:number) {
    if (Math.abs(x)>=city.map.radius || Math.abs(z)>=city.map.radius) return false
    const at = Math.floor((z+extent)*scale)*n+Math.floor((x+extent)*scale)
    return bytes[4*at+3]===255 && bytes[4*at+1]===0
  }
  return {texture:t, extent, refresh, navigable}
}
