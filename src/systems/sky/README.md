# City lighting

The world calls `solarDirection` when daylight changes. The sky reads the resulting unit vector from `frame.sun` for the photographic dome, solar disc, light projection and cloud shadows. `Weather` publishes `frame.storm` and controls the transition between the local daytime, sunset and rain panoramas. The [sky notes](../../../docs/sky.md) describe the CC0 photographs, their conversion and the Evanston summer preset.

## Light and exposure

Lighting uses Three's linear working space. Output conversion stays with the renderer or post pass. The daylight key peaks at 6.14 above the skyline and 7.49 at street level before cloud attenuation. The ground-level hemisphere is stronger than the aerial fill to preserve shadow detail when the camera is between buildings. Direct light is warm, upward normals receive blue skylight, and nearby masonry returns warm light from the side opposite the sun. A single neutral PMREM capture follows the solar azimuth. It supplies an approximation of the ambient reflections through weather changes.

In clear Evanston daylight, the key stays closer to white and the ground fill picks up the lawns. The reflection probe keeps the photographed highlights while the visible sky softens the bright halo around the solar disc. Reducing probe intensity by 24.5% at full summer daylight compensates for the brighter panorama. The maximum cloud attenuation term falls from 0.39 to 0.125.

To check exposure independently of surface textures, render a horizontal 18% diffuse grey card above the city into a linear half-float target. Place a 2 m cube 4 m along the sun vector above the centre, and compare 7 × 7 pixel patches inside and outside its shadow. At daylight 1 in the NYC lab, the measured luminances were 0.069 in shade and 0.182 in sun. These are reference values for this position and cloud phase.

## Shadow and visibility budgets

| Feature | High | Low or mobile |
| --- | --- | --- |
| Directional shadow map | 3072² | 1536² |
| City street coverage and texel | 128 m, 4.17 cm | 128 m, 8.33 cm |
| Evanston street coverage and texel | 96 m, 3.125 cm | 96 m, 6.25 cm |
| Bilinear PCF samples | 9 | 4 |
| Moving street casters | Up to 12 Hz | Up to 5 Hz |
| Wind alone near a tree | Up to 9 Hz | Up to 4 Hz |
| Active fracture | Up to 18 Hz | Up to 8 Hz |
| Ground plan | 512² RGBA | 256² RGBA |
| Stationary plan refresh interval when dirty | 170 ms | 320 ms |

Camera or sun changes can force an immediate shadow refresh. The shadow focus snaps to whole texels in the light's tangent plane. Depth derivatives compensate for receiver slope across the filter. At the map edge, the shadow fades to an estimate of average building shade at street level.

Three r188 copies the visible alpha cutoff to the custom depth material on each draw. The sun's shadow callbacks temporarily raise the cutoff so filtered leaf clusters admit light. Street tree batches use 0.59 on high and 0.48 on low. Residential canopy batches use 0.51 and 0.43 respectively. The original callbacks and threshold are preserved. Wind refreshes use simulation time and respect reduced motion. Changes to the residential group invalidate the cache when new houses stream into view during a pause.

`irradiance.ts` stores the local building plan, canopy footprints and fixture contacts in RGB. Alpha holds a deterministic, repeating cloud field. Its movement follows simulation time and wind. A single draw-time update reads current street instance transforms after walking and LOD selection. The plan covers 160 m, shifts in 20 m increments and fades between 34 and 58 m from the camera. It skips work above 96 m. Building collapse removes the standing footprint and reset rebuilds it. Rubble uses the real shadow map. Residential tree coverage follows the instance scale and the fall flag in `growth.w`. Gateposts, mailboxes and utility poles contribute small ground contacts.

`lighting.ts` chains the original material callback and cache key on standard, Lambert and Phong shadow receivers. It augments the r188 directional and indirect lighting chunks locally. The hooks are restored on disposal. New root batches are picked up when the root child count changes. Custom ShaderMaterial lighting remains the responsibility of its owner. When upgrading Three, run `node_modules/.bin/tsx --test tests/sky/*.test.ts` to check shader insertion, timing, reset and resource lifetime, then inspect both quality settings in the lab.
