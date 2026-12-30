# Storm renderers

Register the default factory from `src/systems/storms/index.ts` once per city. It attaches a group to `ctx.root` and implements `update(frame)` and `dispose()`. Create it before the scene's shader warm-up so Three can compile the hidden pool too. The storm field is generated locally. Lighting comes from the sky system. The director owns damage and timing.

## Timing and placement

The director supplies the complete timeline through `frame.disasters`. Each update takes the tornado foot directly from the current XZ at street level. The upper vortex leans against the travel direction and bends around a moving centreline. Condensation descends during formation, dust builds at the foot, then the funnel retracts as the remaining lifetime falls below 1.62 seconds. Changes in real time alone have no effect.

Lightning attaches to the current XYZ, including a roof or facade pick. A deterministic branching path connects the exact pick to its cloud. The leader reaches the surface on tick 9. Return strokes reuse the main channel on ticks 25 and 52 with different illuminated forks and a short blue afterglow. Sky owns the corresponding scene lights. Reduced motion replaces the repeated pulses with one gentle envelope, slows cloud motion to 19% and hides flying scraps.

## Rendering budget

The funnel, dust and cloud shelf use bounded ray marches through one shared periodic 3D noise texture. The fragment shader integrates extinction and sun-facing density differences. It estimates depth from the visible portion of each volume so nearby opaque buildings can occlude it. Steep overhead views fade out the cloud shelf to keep the destruction visible.

| Resource | High | Low or mobile |
| --- | ---: | ---: |
| Noise texture, single-channel bytes | 262,144 | 64,000 |
| Samples per ray, depending on load | 12–28 | 8–14 |
| Folded scraps per detailed vortex | 984 | 244 |
| Lightning segments per strike | 1,024 | 256 |
| Detailed vortices at once | up to 4 | up to 2 |

On WebGL 2 with renderable floating point buffers and standard depth, [the shared atlas](../src/systems/storms/atlas.ts) integrates light and opacity in one half-float attachment and opacity-weighted view distance in another. Each volume has its own cell, which the scene pass resolves against the buildings. The same layer can hold the eruptive and atomic plumes. The atlas fits within 1,920 × 1,128 on high and 1,152 × 696 on low or mobile. The cell grid grows with the number of visible volumes. When three or more disasters overlap, a weighted load estimate can reduce the width and height of the occupied part of each cell to 72.5%. The backing textures stay allocated. Unsupported configurations draw the volumes directly.

The pool covers all eight director slots. Each strike uses two draws, one for the cloud and one for the instanced channel, halo and contact glow. A detailed tornado uses four scene draws. Offscreen integration runs separately. When the 16-draw budget is tight, older tornadoes fold the dust skirt into the funnel and omit separate litter, keeping their cloud and core. Inactive effects have no draws. The system releases shared geometries, the noise texture and each pooled material and bolt geometry on disposal.

## Verification

Run `node_modules/.bin/tsx --test tests/storms/storms.test.ts` and `node_modules/.bin/tsc --noEmit` from the project root. The tests cover the full 1,080-tick tornado path, roof attachment, strike timing, pause, reduced motion, every mixture of one to eight storms, pool reuse and disposal.

Both tiers also passed isolated OpenGL ES 3 compilation and linking through ANGLE. Standalone GPU renders against a simple block skyline covered street, orbit, overhead, daylight and night views. These checks exclude the live city's post-processing and frame rate on physical phones. With a single depth estimate per transparent volume, a building inside dense dust can show a sharper intersection than a depth-texture composite would produce. Low sample counts can show grain at close range.
