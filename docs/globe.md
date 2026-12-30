# Orbital location selector

The default export from `src/systems/globe/index.ts` takes the shared Three.js renderer, its canvas, and a quality tier. It owns one scene, a perspective camera, one triangle and a shader that intersects the Earth and cloud layer analytically. It leaves the renderer's output settings, size, lighting, render target, and lifecycle to the caller.

## Integration

```ts
const earth = createGlobe(renderer, canvas, tier)
earth.focus(city.lat, city.lon, true)
earth.onPick = (lat, lon) => selectCoordinates(lat, lon)
earth.setActive(true)

// Once per frame, after the host has sized its renderer
earth.render(realDt)
const { x, y, visible } = earth.project(city.lat, city.lon)
```

- Input starts **inactive**. `setActive(true)` installs pointer and wheel handlers only on the supplied canvas. `setActive(false)` releases captures, restores the prior touch action, and removes the handlers. Rendering remains available for transitions.
- `render(dt)` takes seconds. Project labels after rendering. Coordinates are CSS pixels from the top left of the canvas, independent of drawing-buffer resolution. The visibility flag tests both the horizon and the viewport.
- `focus(lat, lon, instant = false)` uses degrees north and east, including negative values south and west. The animated path crosses the date line along the shorter arc. Set `instant` for the initial view or reduced motion.
- `zoomToCity(t)` takes **absolute** progress from 0 to 1. After focusing, advance it over about 1.8 seconds. The camera pitches toward the horizon as it descends, keeping the target centered. Call `zoomToCity(0)` on return. Gesture input is suspended above zero. Wheel and pinch use a separate zoom range.
- `onPick` receives latitude and longitude as separate numbers on a click or tap that intersects the surface. It ignores drags, pinches, cancellations, and open space.
- `ready` resolves to a boolean once the three global maps settle. The optional regional image streams independently. `dispose()` removes listeners and frees geometry, material, and textures. The renderer and canvas remain owned by the host.

The sphere uses a geocentric approximation. The sun follows the selected region to maintain an afternoon composition. Weather and the light boundary are artistic, with no live weather or local-time feed. The three featured locations have regional imagery and a final altitude of about 205 km. Other locations use the global maps and a wider approach to avoid magnifying low-resolution pixels.

## Data and attribution

**Globe imagery courtesy of NASA Earth Observatory.** NASA's [Earth Science reuse guidance](https://science.nasa.gov/earth/faq/) permits reuse of these materials, including commercial reuse, except where otherwise indicated. The source pages below identify NASA publications and show no separate copyright restriction on the downloaded imagery. These local derivatives are color adjusted, resampled, and compressed. NASA does not endorse the game.

- The [Blue Marble Next Generation base map](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/base-map/) provides August 2004 Terra/MODIS surface imagery. Credit NASA Earth Observatory and Reto Stöckli. The [global composite](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/august/world.200408.3x21600x10800.jpg) supplies the overview. The 500 m [A1](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/august/world.200408.3x21600x21600.A1.jpg) and [B1](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-base/august/world.200408.3x21600x21600.B1.jpg) tiles supply the three regional crops.
- [NASA Earth Observatory topography and bathymetry](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/topography-bathymetry-maps/) supplies [GEBCO elevation](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/topography/gebco_08_rev_elev_21600x10800.jpg) for east and north terrain slopes and [GEBCO bathymetry](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bathymetry/gebco_08_rev_bath_21600x10800.jpg) for the regional coastal tint.
- The [Black Marble 2016 maps](https://science.nasa.gov/earth/earth-observatory/earth-at-night/maps/) provide [grayscale night lights](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/imagerecords/144000/144897/BlackMarble_2016_3km_gray.jpg). Credit NASA Earth Observatory and the Suomi NPP VIIRS team.
- The [Blue Marble 2002 collection](https://science.nasa.gov/earth/earth-observatory/the-blue-marble-true-color-global-imagery-at-1km-resolution/) provides the [cloud composite](https://assets.science.nasa.gov/content/dam/science/esd/eo/content-feature/bluemarble/images/cloud_combined_2048.jpg). Credit NASA Earth Observatory, Reto Stöckli and Robert Simmon.

## Local assets and checks

All runtime assets are under `public/globe/` and resolve relative to Vite's base URL. High tier uses 4096 × 2048 surface and terrain maps, a 2048 × 1024 cloud map, and a single 1920 × 1536 regional image. Low tier halves each dimension. The maximum nominal RGBA8 texture allocations including mipmaps are about 111 MiB and 28 MiB respectively, excluding browser image caches. At most one regional texture remains assigned to the shader.

Run `node --import tsx tools/globe/prepare.ts` from the project root to regenerate the packaged files with Sharp. Only this offline tool downloads original data, caching it in `artifacts/globe/`. The terrain texture packs the two signed slope components into red and green and night radiance into blue. Both terrain and clouds use data sampling. Only the surface and regional color maps use sRGB sampling.

Run `node --import tsx --test tests/globe/*.test.ts` to check coordinate transforms, horizon culling, screen picking, inertial movement, touch and wheel controls, lifecycle, and decoding both texture sets.
