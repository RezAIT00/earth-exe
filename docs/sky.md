# City sky and lighting

## Reflected skyline

[Window lighting](../src/systems/sky/glass.ts) combines the nearby facade ray query with a distant capture of the actual district on the desktop high tier. The first 160 meters are left to the near query to keep a building beside the camera from covering the horizon. Capture advances by one cube face per frame and keeps the target being written separate from the one in use. The low and mobile paths use the cheaper sky and nearby reflection model. Changing exposure, sun or damage can take several frames to reach every view.

## Daylight visibility

The [shared light path](../src/core/air.ts) reduces scattering in the first 3.15 km of clear air and over the roofline, then brings ground-level light back to the full marine layer beyond 5.72 km. It applies to towers, adjacent districts and the larger particle volumes. The [camera pass](../src/systems/post/optics.ts) uses depth to avoid adding another grey veil to that sunlit neighbourhood. The effect weakens while looking toward the sun and tapers away as buildings approach the distant haze. The skyline meets a cooler day horizon. A smooth adjustment to the elevation of the lower cumulus keeps the sun aligned with the lighting direction. A small contrast adjustment separates glazed panels from the neighboring stonework. It fades out for street views, cloud cover, twilight, the distant sky and bright highlights.

## Sky integration

Install the default factory from `src/systems/sky/index.ts` once per city. Update it after the camera, pass simulation events to `onEvent`, and call `dispose()` before replacing the city. The factory expects an identity root in world metres. It owns one sky mesh, a directional key and target, a hemisphere fill, a reflection probe and a fixed pool of local lights.

## Evanston afternoon

The factory selects summer daylight when `ctx.city.map.id === 'evanston'`. The street view at 27 seconds in the supplied reference guided the sky colour, the separation of white porch paint from white clouds and the dappled shade on grass. The reference contributes no texture data.

- A blue lakefront sky with scattered sunlit cumulus replaces the usual city daytime panorama. The visible dome compresses the bright area around the sun independently of the radiance used for reflections. The clear afternoon key is warm white, with cool overhead fill, a green component in the hemisphere bounce and more local reflected light under eaves facing open lawns.
- The strength of the clear-light adjustment is `smoothstep(.598, .967, daylight) * (1 - storm)`. As daylight falls or storms roll in, the key, hemisphere, probe intensity and fog converge on the shared settings. The existing sunset and rain photographs take over. At night the summer cloud mask uses sky luminance with the solar halo removed.
- At full clear daylight fog density falls from the city value of 0.00032 to 0.000259 per metre. Before the world's additional optical-distance adjustment, the exponential-squared model retains about 96% of contrast at 800 m. The dome blends into the same fog colour at the horizon. Night density is 0.00039 before weather.
- The street shadow projection covers 96 m, centred 17 m forward at a height of 5 m. Its texels span 3.125 cm on high or 6.25 cm on low. An extra receiver bias prevents self-shadow patterns on thin, double-sided clapboard. New house batches invalidate the shadow map even while paused. Wind and leaf cutouts affect tree shadows. Falling crowns leave the contact field. Small fixtures such as gateposts, mailboxes and distribution poles contribute local occlusion at their feet.

## Photographs and conversion

All source HDRIs are from [Poly Haven](https://polyhaven.com/license) under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). The [credits](credits-sky.txt) list each artist and source. The converted sky panoramas are also CC0. Only the HDR photographs supply pixel data. The lower hemispheres are discarded, leaving the skyline to the game.

Save the linked 4K HDR files under `artifacts/sky/` using the filenames below. The two daylight converters check each file's SHA-256 before processing.

| Source | Local filename | Output |
| --- | --- | --- |
| [Rustig Koppie (Pure Sky)](https://polyhaven.com/a/rustig_koppie_puresky) · [4K HDR](https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/rustig_koppie_puresky_4k.hdr) | `rustig_koppie_puresky_4k.hdr` | Summer blue sky |
| [Sunflowers (Pure Sky)](https://polyhaven.com/a/sunflowers_puresky) · [4K HDR](https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/sunflowers_puresky_4k.hdr) | `sunflowers_puresky_4k.hdr` | Summer cloud banks |
| [Kloofendal 48d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_48d_partly_cloudy_puresky) · [4K HDR](https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/kloofendal_48d_partly_cloudy_puresky_4k.hdr) | `48-4k.hdr` | City daylight |
| [Kloofendal 38d Partly Cloudy (Pure Sky)](https://polyhaven.com/a/kloofendal_38d_partly_cloudy_puresky) · [4K HDR](https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/kloofendal_38d_partly_cloudy_puresky_4k.hdr) | `38-4k.hdr` | City daylight |

Run `node_modules/.bin/tsx tools/sky/summer.ts` for Evanston or `node_modules/.bin/tsx tools/sky/pack.ts` for city daylight. The summer converter locates each sun by its flux and remaps the primary latitude to the shared afternoon elevation, whose tangent is 0.44. A red-to-blue ratio selects white cumulus in the second photograph away from the sun. The converter balances the two exposures and stores each linear channel as `log2(1 + 8L) / 6` in WebP, preserving radiance up to 7.875. The separate `tools/sky/weather.mjs` script obtains [Qwantani Sunset](https://polyhaven.com/a/qwantani_sunset_puresky) and [Approaching Storm](https://polyhaven.com/a/approaching_storm) and produces the shared gold and rain layers.

Runtime requests one daytime file plus gold and rain, all from the local Vite base URL. Evanston adds no runtime requests, texture units, lights or render passes compared with the other cities.

| Tier | Day panorama | Summer bytes | City bytes | Gold and rain widths |
| --- | --- | ---: | ---: | --- |
| High | 4096 × 1024 | 317,474 | 372,262 | 2048 each |
| Low, mobile or texture limit below 4096 | 2048 × 512 | 124,656 | 147,442 | 1024 each |

## Render contract

- Three r188 works in linear colour. The renderer owns exposure and the final display conversion. The sky uses Three's tone mapping and colour-space chunks for direct rendering and remains linear when rendered into the post system's half-float target.
- The world updates `frame.sun` using `solarDirection`. The sky reads the same vector as water glints and the shadow camera. The dome ignores camera translation, draws at the far plane without writing depth and wraps longitude derivatives across the seam. The 0.53° solar disc follows the light. Wind moves the clouds on the simulation clock and freezes for reduced motion. A procedural atmosphere covers loading or a failed daytime download.
- A single isolated PMREM capture uses 256-pixel faces and a muted lower hemisphere. The generator is released immediately. The filtered texture rotates with solar azimuth and changes intensity with daylight and weather. Its cloud shapes stay fixed. Devices lacking a renderable half-float attachment retain the directional and hemisphere lights.
- The [lighting notes](../src/systems/sky/README.md) cover shadow filtering, refresh limits, local occlusion and material hooks. One cached directional map favours nearby geometry. Far beyond its bounds, building shade is approximate.
- Two unshadowed point lights on high or one on low select nearby bright flashes from meteors, lightning and fires. Reduced motion suppresses repeated lightning pulses and scales flash strength. The system emits no simulation damage.
- Disposal stops fetches, closes decoded images, releases the sky, lights, shadow resources, contact field and probe, and detaches listeners and material hooks. It restores the previous fog, environment, rotation, intensity and renderer shadow settings.

## Verification

Run `node_modules/.bin/tsx --test tests/sky/*.test.ts`. The tests cover the sky assets, solar alignment, daylight and weather transitions, shadow stability, foliage and fixture contacts, streaming while paused, events, reset and disposal. The PMREM lifecycle unit test uses a mock capture.

For a visual check with the existing development lab running, use `node tools/photo.mjs sky/ev-check 'm=evanston' "01::w.street(217.4,789.7,[214.4,714.7]);advance(6,.045);draw(.07)"`. Check that the log names Evanston. Repeat with `m=evanston&low=1` for the low tier. Look for clean siding in sun, openings in leaf shadows, detail in cloud highlights and an uninterrupted transition at the lake horizon.
