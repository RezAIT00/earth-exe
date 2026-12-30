# Fire, impact and concrete dust

The default factory in `src/systems/fire/index.ts` takes the existing scene context. The host forwards events, calls `update(frame)` after camera movement, and calls `dispose()` on district unload. The system owns two regular instanced batches and creates a third when flames reach a nearby opening. It reads the simulation clock and section state. Sky owns the receiver materials. Both systems share a small set of uniforms for light and shadow.

## Behavior

- A meteor **hit** starts a hot core, rolling outer lobes, delayed rising gas, cooling soot, sparks and a decelerating pressure front. The initial surface position of the wave uses the hit's XZ. A roof impact delays ground arrival by height divided by 343 m/s. A water strike uses the sampled water height and omits the concrete wake.
- A **vehicle** event starts a smaller force-scaled combustion burst. **Break** ejects dust from the fracture point. **Settle** sends thicker, wider sheets outward from the contact height.
- **Section heat** drives a bounded set of persistent sources. The system ranks them by heat, proximity and camera visibility. Each source uses a seeded spot on the perimeter or roof, transformed by the current section matrix. Released smoke follows changing wind through exponential drag. Burning sources stop emitting when the slab disappears or cools. Sky flashes and incoming objects belong to other systems.
- The effects advance in simulation seconds. Pausing still allows camera movement and depth sorting. A UI reset empties the batches, clears heat transfer and restores burst allowances.
- **Window fires** use the same bay measurements and broken-glass thresholds as the facades. After a failure, anchors can also follow the broken edges of surviving slabs. Ray marching through each visible flame uses the local wind and the current orientation of the opening. Water, flooded pavement and ground height determine which low flames remain visible.
- **Firelight and sound** follow a small set of glowing clusters. The sky material adds bounded diffuse and specular light, and suspended soot casts a soft moving shadow. The audio mixer follows the strongest audible cluster with a single crackling loop. Light changes are smoothed in simulation time. The sound mix uses the camera's position and heading.
- The **ground** opens on the impact tick. The floor of a dry crater stays above the offshore wave crests beneath the scene. The displaced edge rises and catches scattered, cooling material. Quake ridges follow their own arrival times.

## Original texture and shading

`public/fire/billows.png` is generated locally by `tools/fire/bake.py`. It contains 48 frames at 192 × 192 pixels in an 8 × 6 grid. The baker marches through a procedural vortex and a separate flame field, integrating coverage, visibility toward the sky and flame potential into the RGB channels. There are no third-party textures or source images. The PNG contains linear scalar data and must remain in Three's `NoColorSpace`.

The runtime shader interpolates neighboring frames and distorts the flow using a small seeded turbulence texture. A 32³ periodic field of eddies drives volumetric flame jets. On desktop, the main gas material also uses this field for self-shadowed folds and hot reaction fronts. Varying light direction, sky exposure and gas temperature determine the color in linear space. The normal Three shader chunks handle fog, tone mapping and output conversion. A procedural fallback runs while the PNG loads.

The first batch draws a textured, shallow convex surface per smoke lobe, sheet, flame tongue or ember. It sorts instances back to front, tests opaque depth and leaves depth writes disabled. The second batch draws the pressure crest on a rippled annulus. A third batch draws flames coming from windows and torn plates. Smoke and flame attenuation is written into the city target's alpha channel so the distant sky and lens effects respect the foreground. The effect approximates volumes. Opaque intersections can show a seam at very close range, and the pressure front samples the surface at the impact origin. No scene color or depth capture is required.

## Limits

| Limit | High | Low or mobile |
| --- | ---: | ---: |
| Active burning sections | 57 | 20 |
| Simultaneous fireballs reserved | 8 | 8 |
| Pressure fronts | 8 | 3 |
| Particle slots across all pools | 4,352 | 1,538 |
| Visible structural jets | 112 | 52 |
| Steps per jet | 5 | 3 |
| Radiating groups | 4 | 2 |
| Estimated particle coverage in screen areas | 6.25 | 3.25 |
| Draw calls at full load | 3 | 3 |

Separate fixed pools keep ground dust from replacing the initial blast. The particle budget uses estimated projected area, near-camera fades and a priority cutoff. It excludes the pressure geometry and does not measure actual GPU time. The particle and pressure meshes start with zero instances so the host can warm their shaders.

## Verification

Run from the project root with the existing project dependencies.

```powershell
node_modules/.bin/tsx.cmd --test tests/fire/*.test.ts
node_modules/.bin/tsc.cmd --noEmit
```

The tests cover event ownership, pause, deterministic reset, airborne and water impacts, moving slabs, wind, dust, vehicles, projected area, depth order, simultaneous impacts and all atlas borders. They also exercise heat transport, group reassignment, vent locations, reduced motion, plume shadows and cooling.

For optional offscreen checks, use a local Python environment with ModernGL, NumPy, Pillow and an OpenGL 3.3 context. The TypeScript helper exports the real mesh and instance buffers with Three's shader chunks expanded. The Python helper uses desktop GLSL bindings and a linear floating-point buffer with ACES output. It renders isolated views on a neutral background under `artifacts/fire/`. Append `--low` to both inspection commands for the low tier. These checks do not exercise browser drivers, city occlusion or the full post-processing chain.

```powershell
node_modules/.bin/tsx.cmd tools/fire/inspect.ts
python tools/fire/render_check.py
```

To regenerate the bundled atlas from the procedural source, run `python tools/fire/bake.py`. The game requires only the bundled PNG and the TypeScript module at runtime.
