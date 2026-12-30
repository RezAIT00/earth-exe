# Residential debris

The Evanston loader registers the default factory from `src/systems/lumber/index.ts`. The factory uses the shared home plans. Only break and settle events for a mapped residence emit material. The general debris system still handles glass spray, stone chips and impacts. Its residence check skips tower girders, slab spray and piled concrete that would otherwise bury the timber wreckage.

## Behavior

- The front door starts at the mapped entrance. Trim, cladding, roofing and door colors come from the home. The high tier includes an upper interior door. Garages shed lumber and roofing without a front door or picket fence.
- Windows retain chipped glass, torn insect screens, bent sash bars and broken edges. Doors retain bevels, recessed panels, hinges, a knob and a sprung mail slot. Wood UVs follow the length of individual members. The diffuse and normal maps use [Raw Plank Wall by Dimitrios Savva](https://polyhaven.com/a/raw_plank_wall), released under CC0 by Poly Haven. The two WebPs total 139,160 bytes.
- A fixed step advances spin, air resistance, gravity, wall deflection, rebounds and wave flotation. Air and pavement queries reuse the existing debris physics helpers. Short bursts of plaster dust and contact masks share a single instanced draw.
- The solver supplies tilted section matrices. Vertical rays through their inverse transforms find resting surfaces. Broken framing fills the opening beneath the compressed shell. Torn shingles, loose siding, rafters, broken fencing, sheets of plaster and sub-meter chips extend into the yard.
- Charring follows the heat at break or landing. Local reflected firelight fades with simulation time and wetness. The existing fire system owns actual flames and smoke.
- The static groups use baked crevice shading. They are decorative and can intersect each other. They do not block a walker or change support calculations. Loose wood can float. Anchored roof and porch debris stays attached until its supporting section leaves the settled state. Retained pieces are bounded by rings, and the nearest groups receive the drawing budget.

## Tests

Run from the project root in PowerShell.

```powershell
node_modules/.bin/tsx.cmd --test tests/lumber/*.test.ts tests/debris/*.test.ts
node_modules/.bin/tsc.cmd --noEmit --target ES2022 --module ESNext --moduleResolution bundler --skipLibCheck --strict --verbatimModuleSyntax --types vite/client,node src/systems/lumber/index.ts tests/lumber/lumber.test.ts tests/lumber/load.ts
node_modules/.bin/tsx.cmd tests/lumber/load.ts
```

All 22 tests passed, including seven lumber tests. The suite checks geometry, dimensions, panel materials, eligibility, captured transforms, pause, reset, folded floors, buoyancy, crater contact, support loss, coexisting generic debris, buffer caps and disposal. The targeted strict check passed.

| Tier | Maximum draws per color pass | Maximum triangles | 2,400 events per step, median CPU | 95th percentile |
| --- | ---: | ---: | ---: | ---: |
| High | 7 | 108,179 | 0.393 ms | 0.591 ms |
| Low or mobile | 7 | 17,242 | 0.258 ms | 0.344 ms |

The diagnostic used 80 homes, 300 fixed steps and a 50-step warmup. These local Node timings exclude GPU work and all other systems. The final Chromium runs used the normal Evanston neighborhood loader on the existing Vite server at 1104 × 621. Neither logged shader errors or failed requests. Physical phone performance remains unmeasured.

The high-tier captures under `artifacts/lumber/proof/` show the house near (80.29, 7.45) on Michigan Avenue. Frames 01–03 show the intact home and first impact. Frames 04–08 show the settled wreckage, 09 shows reset, and 10–11 show a lightning ignition in daylight and at night. Corresponding low-tier captures are under `artifacts/lumber/proof-low/`.

To repeat the daylight street angle with the lab running, use a unique output directory. Add `&low=1` to the query to use the low tier.

```powershell
$env:W='1104'
$env:H='621'
$camera="window.cam=(x,y,z,u,v,f)=>{w.rig.update=()=>{w.camera.position.set(x,y,z);w.camera.lookAt(u,v,f);w.camera.near=.12;w.camera.fov=60;w.camera.updateProjectionMatrix();w.camera.updateMatrixWorld()};draw(.019)}"
$hit="w.ctx.hit({x:86,y:1,z:6,radius:10.7,energy:2.6,seed:3458,dx:.94,dz:-.17,type:'collapse'})"
node tools/photo.mjs "lumber/recheck-$([DateTime]::Now.Ticks)" "m=evanston" "01::$camera;cam(102.6,1.65,4.2,87,3,6);advance(4,.03)" "02::$hit;advance(5,.065)" "03::advance(13,.076);advance(64,.093);cam(99,1.67,9,90,1.5,6)"
```
