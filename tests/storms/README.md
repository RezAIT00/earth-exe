# Storm renderer checks

Run the two focused checks from the project root.

```powershell
node_modules/.bin/tsx.cmd --test tests/storms/storms.test.ts
node_modules/.bin/tsc.cmd --noEmit --skipLibCheck --strict --target ES2022 --module ESNext --moduleResolution Bundler --isolatedModules --verbatimModuleSyntax src/systems/storms/index.ts tests/storms/storms.test.ts
```

The tests advance the real director, including all 1,080 tornado ticks and all three lightning strikes. They verify the exact attachment point, seeded replay, pause, reduced motion, flash propagation across storms, resource release and the 16-draw ceiling for every mix of one through eight storms.

## Current rendering budget

| Per effect | High | Low or mobile |
| --- | ---: | ---: |
| Shared noise volume, one byte per voxel | 64³ | 40³ |
| Samples per ray by distance and active count | 8–28 | 8–14 |
| Folded scraps per detailed tornado | 984 | 244 |
| Detailed tornadoes at once | 4 | 2 |
| Segments per lightning strike | 1,024 | 256 |

The funnel, lowered cloud, ground dust and airborne scraps use the same event clock. Fewer samples and less small-scale turbulence are used at distance. Older tornadoes under heavy load use a combined dust skirt. The sky system supplies the lighting for solid geometry. Each volume receives the strongest active discharge from the same frame. Lightning has no additional scene lights.

## Visual regression

With the existing development server running on port 5184, this short capture covers the skyline, street, harbor, overlapping lightning and reset. Use the query `m=nyc&low=1` for the mobile tier.

```powershell
$env:W='1066'
$env:H='600'
node tools/photo.mjs storms/recheck "m=nyc" `
  "01::w.impact('tornado',45,0,-65,1.1);advance(48,.07);w.rig.lookAt(-20,295,-177,1240,.09,.26,true);draw(.03)" `
  "02::w.street(-24,-15,[-24,-260]);draw(.05)" `
  "03::w.reset();w.rig.lookAt(-380,283,620,1216,.113,-1.28,true);draw(0);w.impact('tornado',-395,0,642,1.21);advance(38,.075)" `
  "04::w.impact('lightning',-328,90,596,1.4);advance(3,.05)" `
  "05::w.reset();draw(0)"
```

Check that the taper meets the shelf without a hard cut, the dust stays attached to the moving ground position and the lightning briefly illuminates both dust and vapor. Check that the reset removes all storm geometry.

The live-city captures in `artifacts/storms/final` and `artifacts/storms/finalLow` used Chromium with ANGLE on a desktop GPU. The low tier does not measure phone frame rate. A single weighted depth per ray approximates occlusion at building edges, and close views can show some grain.
