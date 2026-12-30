# Harbor rendering checks

Run the following from the project root.

```powershell
& node_modules/.bin/tsc.cmd --noEmit --pretty false --target ES2022 --module ESNext --moduleResolution Bundler --verbatimModuleSyntax --strict --skipLibCheck tests/water/water.test.ts
& node_modules/.bin/tsx.cmd --test tests/water/water.test.ts
```

The tests exercise indexed geometry, both quality tiers, water queries through a complete disaster, launch routing and capsizing, paused camera movement, damage to the reflection chart, night and storm uniforms, GPU resource ownership and reflection fallback.

## Gameplay inspection

With the existing lab on port 5184, the shared photo harness can reproduce these views. Use a fresh output directory for each run.

```powershell
$env:W='1066'
$env:H='600'
node tools/photo.mjs water/check_desktop "m=nyc" "skyline::w.rig.lookAt(-390,30,-270,730,.14,-1.83,true);draw(0)" "quay::w.rig.lookAt(-563,0,-242,51,.19,-.63,true);draw(0)" "front::w.rig.lookAt(-527,39,-221,392,.27,-1.93,true);draw(0);w.impact('wave',-503,0,-213,1);advance(47,.1)" "flood::advance(30,.1)" "recession::advance(58,.1)"
node tools/photo.mjs water/check_low "m=nyc&low=1&day=.01" "skyline::w.rig.lookAt(-390,30,-270,730,.14,-1.83,true);draw(0)"
node tools/photo.mjs water/check_impact "m=nyc" "impact::w.impact('meteor',-1020,0,-580,1);w.rig.lookAt(-1020,60,-580,415,.38,1.04,true);advance(31,.1)"
```

Check the log for WebGL errors. Inspect the wake from the stern and side, follow the receding front to street level, and check the horizon and shoreline for hard seams. A desktop browser running the low tier verifies the reduced shader and draw path. Device-specific thermal and frame-time measurements still require hardware.

## Current rendering budget

The ocean draws once. A shoreline strip adds one draw below the height cutoff, following the water side of the map polygons. Launches use an instanced hull batch, a close-up fittings batch and one curved wake mesh. Fittings are retained within 285 m on high and 126 m on low. The surge, impact crown and spray remain separate instanced batches.

The high tier can copy the already-rendered opaque half-float target once per frame, up to three million pixels. It skips direct rendering, multisampling, steep overhead cameras and views with no detected water. The copy supplies facade colours for reflections located by the height chart. Out-of-frame facades and the low tier use approximate colours. There is no mirrored scene render or CPU pixel readback. The water system owns the copy and borrows sky textures without disposing them.
