# City post-processing

The fire passes preserve transmittance in the alpha channel of the current city target. The final pass reads it directly, including when temporal reconstruction uses history alpha for depth. This prevents a distant horizon, lens blur or a sunlight shaft from bleeding through a smoke column. The broad lightning glow is integrated along a view ray up to the nearest solid surface. The smaller attachment flare stays with the arc. Reduced motion suppresses the transient haze.

Create one `CityPost` per world with the default export from `src/systems/post`. Register it for events, resize and disposal like the other systems. Call `post.render()` once for each orbit or street frame. The globe keeps its own renderer path.

- Set the shared renderer to `ACESFilmicToneMapping` and `SRGBColorSpace`. The sky controls exposure, fog and illumination. Three r188 keeps offscreen targets in working linear space and enables tone mapping on the canvas. The finish shader uses Three's tone mapping and color conversion chunks once.
- Call `post.resize(cssWidth, cssHeight, effectivePixelRatio, displayRatio)` after the host sizes its canvas. Physical dimensions use the same floor as Three. This module only sizes its own targets.
- For startup, call `await post.compileAsync()` after updating the world matrices and choosing the post setting. This warms the actual linear city and display variants without drawing. Calling `renderer.compileAsync(scene, camera)` with the canvas bound warms only the direct city variant.
- Set `post.enabled = false` for a direct draw. Unsupported HDR targets, logarithmic depth and reversed depth select this path automatically. The original render target, cube face, mip level, clear flags and statistics reset setting are restored on exit.
- Call `post.dispose()` at world teardown. The renderer and city remain owned by the host.

## Passes and cost

The scene is submitted once. The following draw counts cover only the extra screen triangles. These estimates assume matching geometry and output dimensions. At 1920 × 1080 the attachment estimates include four bytes per depth texel and exclude driver overhead and the host canvas.

| Path | Additional draws | Attachments | Estimated storage |
| --- | ---: | --- | ---: |
| Desktop high | 6 | Full RGBA16F and depth24, two full RGBA16F histories, half RG16F contact and RGBA16F highlights, quarter and eighth RGBA16F glow | 62.5 MiB |
| Mobile, low or half-float-only | 1 | Full RGBA16F and depth24 | 23.7 MiB |
| Direct | 0 | None required | 0 additional allocations |

Tiers are selected at creation. Disabling a previously used pipeline leaves its allocations available for reuse until resize or disposal. No shader variants are created when a disaster starts.

### Temporal reconstruction

High quality uses eight subpixel positions in opposing pairs. The projection changes only during the city draw. Both lens matrices are restored before display and the world's subsequent reflection captures. An identical paused frame reuses the same inputs and phase. A camera cut, mode change, reset, large lighting or clock discontinuity, resize, direct render or failed draw invalidates history. The first draw then uses the original lens.

In Auto on high-tier desktop hardware, the geometry and contact passes may use a smaller buffer while the history, lens and highlights stay on the full display grid. Each display pixel finds its closest jittered input sample. A four-point reconstruction uses the fractional offset of that sample. When the history is stable the resolve gives extra weight to samples landing near the output centre. The ray for a lightning stroke or an ignition uses the geometry depth dimensions so these flashes stay attached during a scale change. There is no extra draw or additional history texture.

The output follows the same pixel cap used for full-size Auto. If the renderer cannot keep up at minimum geometry scale for several seconds it also reduces output in two stages. Sustained headroom restores output first. Mobile, fixed quality settings and direct rendering keep a single resolution. Run `node tools/clarity.mjs openings nyc chicago` with the development server running to capture the actual controls and an earlier matching camera. `node tools/reconstruction.mjs motion nyc` checks a pan, orbit, meteor, stop and reset across screen resolutions. Its errors measure differences from a native render, including any animated content. Frame times depend on the GPU and other active windows.

The history textures alternate between reading and writing. Each stores linear RGB and the view distance in metres. The resolve reprojects the unjittered pixel centre, using direction alone for the sky. A five-tap cubic filter preserves detail when the camera moves. For the current sample, a bilinear footprint in compressed luminance and chroma includes the diagonal corner facing the pixel centre. This removes a phase-dependent shift on gradients. Four axial neighbours and that corner also bound the history colour. The high path uses a gentler highlight compression curve to retain small reflections.

On a sloping surface the expected depth changes with each jitter phase. The shader estimates this change from the local depth derivatives and the two sample offsets. A depth mismatch or a colour change outside the local distribution reduces confidence. Near street level the nearer depth also flags pavement uncovered by a passing vehicle. The filter can keep history on stable trim even when individual samples vary sharply. Where history is unreliable, two samples along the edge reduce aliasing. Without per-object motion vectors, fine moving detail can still shimmer or briefly retain a previous colour.

### Contact and highlights

The half-resolution contact pass reconstructs the receiver normal from the smaller depth change on each axis. Twelve samples estimate nearby occlusion in metres. A fixed rotation pattern and a four-tap depth-aware resolve reduce shimmer and keep darkening on the receiver. The radius grows with distance to cover vehicles at street height and building foundations from orbit. Shading fades at long range and on bright emitters. Transparent surfaces that skip depth writes inherit the underlying receiver.

Each source pixel crosses a soft brightness threshold before downsampling, preserving small hot lights. Two successively wider filters supply the inner and outer glow. Bright reflections can bloom too. A separate subtle sun response samples the projected disc's radiance and clear sky depth at five points in the vertex shader.

### Display and events

High quality restores a little local contrast at display time, outside the history loop. Mobile and low use a spatial edge filter with no jitter or history. The finish shader applies the sun response and colour grade, followed by a neutral falloff reaching 6% in the extreme corners, ACES, display conversion and static dither of at most half an 8-bit step.

The largest projected active singularity by weighted radius bends background samples around the horizon defined in `systems/anomaly`. The last strong meteor hit produces a 0.68-second expanding disturbance. Both use simulation time, respect foreground depth and fade at the image boundary. Reduced motion disables both displacements. A reset clears the stored impact.

## Verification

Run `node --import tsx --test tests/post/pipeline.test.ts` for submission counts, target sizes, output routing, warmup, fallback, cleanup, camera and cube state restoration, phase alignment, history invalidation and event projection.

During implementation, the GLSL generated by Three r188 for contact, extraction, spread and both finish variants compiled and linked on local ANGLE OpenGL ES 3.0 with a D3D11 backend. Offscreen synthetic tests exercised the passes on the GPU. At exposure 1 the center of an 18% gray patch measured 128/255 and a white patch measured 226/255 on both quality paths. Contact shading darkened the near edge of a receiver with no change on the foreground plate or a separate sloped plane. The sun veil disappeared behind an occluder. Lens and shock tests left foreground pixels and pixels outside the affected area unchanged.

### Integrated Evanston comparison

With the project lab already running on port 5184, run `node tools/post/compare.mjs snapshot` once before editing post. The command refuses to overwrite an existing baseline. Run `node tools/post/compare.mjs` after editing, or pass `low quick` to check mobile output. Captures and measurements stay under `artifacts/post/`. Both pipelines run on each simulation tick. The world captures its reflection face after the second city draw.

The test measures display luma on a 0–255 scale. For a hold or pan, the temporal error is the mean absolute difference from the previous frame after accounting for camera rotation. There is no single 2D transform for a sideways walk, so that test compares against a fresh image rendered at twice the width and height with no history, then sampled on the original canvas. This four-sample comparison is an approximation. Procedural shaders, ambient occlusion and texture filtering can also vary with resolution. The mean horizontal and vertical absolute gradient provides a separate check on contrast.

The following results use 16 measured frames per sequence after ten warmup frames. The simulation advances at 60 Hz. The pan moves about 0.67 pixels per frame at the centre and the walk moves 2.4 cm per frame. Each pair below gives the original value followed by the revised one. Raw measurements and paired PNGs are in `artifacts/post/evanston/`.

| Region | Hold, temporal MAE | Pan, temporal MAE | Walk, RMS error vs reference |
| --- | ---: | ---: | ---: |
| Parked sedan | 2.22 → 1.61 | 2.53 → 2.09 | 9.90 → 9.64 |
| Grille and lights | 4.40 → 2.57 | 4.74 → 3.19 | 14.32 → 12.91 |
| Leaf canopy | 2.41 → 1.50 | 3.79 → 2.86 | 26.33 → 23.73 |

Mean gradients in the three regions stayed within 3.3% of the originals. Moving traffic was tested at a second location. Across 81,641 pixel samples where the reference changed by more than 25 levels, RMS error against the current reference fell from 22.98 to 22.30. This gives an indirect check for lag. The traffic lane's raw frame-to-frame RMS rose from 14.77 to 14.93, which also includes actual motion.

The low path produced byte-identical frames in all 24 comparisons on desktop Chromium with the mobile flag. Physical phone timing remains untested. The integrated night, aerial, meteor and reset checks finished without WebGL errors. An identical repeat frame matched exactly.

### Timing

Run `node tools/post/compare.mjs timing` for a longer timing check. At 1066 × 600 on Chromium, ANGLE D3D11 and AMD Radeon Graphics, 30 alternating batches gave the following median wall times per draw sequence. A one-pixel read fences each batch. The full measurement rotates the camera with simulation held and excludes reflection capture. The isolated measurement uses a test-only renderer adapter to reuse the city colour and depth textures while exercising all six screen passes. The adapter leaves the live renderer methods untouched.

| Scope | Draw sequences per batch | Original | Revised |
| --- | ---: | ---: | ---: |
| City and post | 5 | 35.55 ms | 36.71 ms |
| Post only | 20 | 4.01 ms | 3.23 ms |

These values include scheduling noise on a shared GPU. Whole-frame times ranged from 29.40 to 69.10 ms. The shorter ten-batch capture run measured 35.16 → 41.09 ms for the full render and 3.21 → 3.15 ms for post alone. The results do not establish a speedup. The revised high path adds one current-colour lookup per pixel, with no additional draws or targets. See `artifacts/post/timing/measurements.json` and `artifacts/post/evanston/measurements.json` for the individual batches.
