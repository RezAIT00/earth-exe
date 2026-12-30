# Fire rendering checks

The local atlas is generated entirely from procedural fields by `bake.py`.
Its six rows each contain eight successive 192 px frames, ordered from the
bottom up. The first three rows hold different rolling clouds, the fourth
holds torn soot and the last two hold flame tongues. RGB stores coverage,
visibility toward the sky and combustion potential. Keep the atlas in linear
data space. Baking requires Python, ModernGL, NumPy, Pillow and OpenGL 3.3.

Run from the project root. The last two commands render isolated fixtures with
the same instance data and shader source used by the game. Add `--low` to
both of them to test reduced detail. Output goes under `artifacts/fire/`.

```powershell
node_modules/.bin/tsx.cmd --test tests/fire/fire.test.ts
node_modules/.bin/tsx.cmd tools/fire/inspect.ts
python tools/fire/render_check.py
```

When the project lab is already running, check window alignment and the
transition to dust and soot in the city. Use `m=nyc&low=1` for the mobile
profile. The isolated renderer cannot check occlusion by window frames,
building setbacks or street furniture.

```powershell
node tools/photo.mjs fire/city-check "m=nyc" `
  "blast::w.reset();w.rig.lookAt(0,125,0,596,.51,.46,true);draw(.06);w.impact('meteor',0,94,0,1.24);advance(99)" `
  "cooling::advance(149)" `
  "window::w.reset();w.street(-30,-29,[-47,-17]);draw(.08);w.ctx.hit({type:'burn',radius:12,energy:.395,x:-46,y:5.4,z:-18,seed:77});advance(72)"
```

## Runtime limits

| Resource | High | Low or mobile |
| --- | ---: | ---: |
| Particle slots including trails and vents | 4,352 | 1,538 |
| Impact clusters | 8 | 8 |
| Lobes per cluster for sun visibility and hot gas scattering | 43 | 22 |
| Persistent section sources | 57 | 20 |
| Independent rubble fires | 16 | 6 |
| Pressure fronts | 8 | 3 |
| Estimated maximum particle coverage in screen areas | 6.25 | 3.25 |
| Draw calls with both batches active | 2 | 2 |

Each instance adds four floats for sun transmission, heat from nearby lobes,
projected shear and ground elevation. The camera budget uses projected area
before drawing. It does not include the annular pressure mesh or measure GPU
time. Low detail drops the extra near-field noise lookup. Self-shadowing is
estimated between lobes of the same impact. Neither the smoke nor the fires
alter scene lighting or structural heat.
