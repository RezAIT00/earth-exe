# Earth.exe

[Play Earth.exe on OpenGame](https://opengame.io/g/ca7bsc23dz)

## Quick start

Use Node.js 22.12 or newer. Run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [localhost on port 5184](http://127.0.0.1:5184/). Run `npm run build` to create the web package in `dist`.

## First run

Pick a neighborhood, start a disaster, then walk through what remains. In **Evanston**, choose **Tsunami** and click the blocks between you and Lake Michigan. Press **Y** to follow the wave in replay. Drag to take the camera, press **B** to stop, then press **R** to restore the neighborhood. **J** drops you onto the waterfront trail. **X** starts a timed evacuation.

## Play without a server

Run `node tools/portable.mjs` after installing dependencies, then open `artifacts/Earth-Play.html` in a WebGL 2 browser. The ten built-in districts, disaster effects, search index and audio are embedded. Other locations require internet access. Personal scores stay on this computer.

See [release checks and capture instructions](docs/release.md).

## Places to try

Search for **Address Sky View** to aim at the suspended pool in Dubai. **Souk Al Bahar Bridge** opens a view across the footbridge toward the fountains. Try a boulder on the central canopy or a tsunami across **Burj Lake**. Switch to sunset to see the moving screens and lights. **Home** returns to the district view.

Search **OCBC Skyway** in Singapore and switch to street view to walk along the suspended deck. Try dropping a boulder onto the walkway, or search for **Flower Dome** to see the two glass conservatories from the water.

There are 52 [named viewpoints](src/core/landmark-views.ts) covering 62 individually breakable [architectural sites](docs/landmarks.md). Some views frame several structures. All ten included districts support offline play. Worldwide searches outside those districts depend on local map coverage.

## Play locally

The game uses WebGL 2. Enable hardware acceleration in the browser.

Choose **Skylines** on the globe. **Explore** opens the district for free play. **Play scene** launches one of six live disasters, from a lightning strike on the Eiffel Tower to a meteor hitting Tower Bridge. Drag to steer the camera. Select **Take over** or press **B** to keep playing in the wreckage. If you let the scene finish, free play starts automatically. Press **Y** to replay the camera move after the scene ends.

All six skylines are included in the game. Try the orbital beam on the middle tower at Marina Bay Sands in Singapore or hit the central span of Tower Bridge in London. Paris, Dubai, Shanghai and Tokyo have their own [landmarks and structural openings](docs/landmarks.md). Search for a specific building such as **One World Trade Center**, **Willis Tower**, **Address Sky View** or **Cocoon Tower** to start beside it. You can orbit, zoom and strike from the same view. Press **Home** or tap the reset-view icon for the wider skyline.

Lower Manhattan, the Chicago Loop, San Francisco's Financial District and Evanston's lakefront are bundled with the game. Press **/** on the globe to search 31,854 places. Try **New York, NY**, **東京** or a latitude and longitude such as **35.681, 139.767**. Select a match, then choose **Enter city**. Search runs locally. Locations outside the ten built-in districts stream OpenFreeMap tiles around the chosen point. A typed pin is rounded to the nearest 0.001° and loads the surrounding neighborhood. Coverage varies, and a district needs roads and at least 15 mapped buildings to play.

## Controls

| Action | Desktop | Landscape touch |
| --- | --- | --- |
| Browse all 16 powers | K, arrows, Enter | Tap All 16 or the selected power with the grid icon |
| Quick selection | 1–6 and Shift + 1–0 | Tap the tray or select a tile |
| Set strength | Drag the power slider | Tap the percentage and drag |
| Strike | Click the scene or press F for the center | Tap the scene |
| Orbit and move | Drag to orbit, right drag or WASD to move | Drag to orbit, two fingers to move |
| Zoom | Wheel or + / − | Pinch |
| Go to street level | V, or hold G and click a specific place | Street |
| Walk and look | WASD and drag | Left thumb to walk, right thumb to look |
| Sprint and vault low fallen trunks | Hold Shift while moving | Push the walking stick all the way |
| Jump | Space | Jump button |
| Look closer on foot | Z or wheel, C to kneel | Zoom and Kneel |
| Visit the lakefront trail in Evanston | J | Trail |
| Change daylight | L or Settings | Sun or Settings |
| Pause or change speed | P or T | Time controls |
| Start or stop replay | B | Replay or Stop |
| Replay with the camera following the action | Y | Replay, Follow, then Restart to see the first hit |
| Take over a scene | B or Take over | Take over |
| Restore city | R then confirm | Restore then confirm |
| Evacuate | X | Shield button |
| Hide or restore interface | H | Camera button, then two-finger tap |
| Settings and sound | Escape, M | Gear and speaker |

In evacuation mode, run through the three blue zones in order within 95 seconds. Rescue counts depend on nearby residents. Finishing quickly adds a bonus. The challenge uses scripted hazards and disables player strikes. Sandbox powers, slow motion and replay become available again when you leave the challenge.

## From a single pane to an entire district

Open **All 16** to see the full set. Up to eight disasters can be active together. [The power guide](docs/powers.md) covers aiming, combinations and the replay camera.

| Key | Power | Shift + key | Power |
| --- | --- | --- | --- |
| 1 | Meteor | Shift + 1 | Shatter |
| 2 | Earthquake | Shift + 2 | Ignite |
| 3 | Tornado | Shift + 3 | Water main |
| 4 | Tsunami | Shift + 4 | Wrecking ball |
| 5 | Black hole | Shift + 5 | Boulder |
| 6 | Lightning | Shift + 6 | Sinkhole |
| | | Shift + 7 | Orbital beam |
| | | Shift + 8 | Hailstorm |
| | | Shift + 9 | Volcano |
| | | Shift + 0 | Atomic blast |

## Graphics and physics

**Auto** adjusts pixel density to the frame budget. **Fast** and **Ultra** set fixed budgets. Changes to model detail apply on the next district load. The opening aerial view streams street-scale textures, storefront photos, vehicles and pedestrian meshes in the background. The [tree survey and trail](docs/forest.md), [damaged buildings](docs/facades.md), [fracture model](docs/fracture.md), [ground rupture](docs/faults.md), [fire](docs/fire.md), [water](docs/water.md) and [audio](docs/audio.md) have separate implementation notes.

Building footprints and streets come from geographic data. The facades, landscaping, inhabitants, structural loads, costs and water behavior are artistic reconstructions. This is a fictional simulation and is unsuitable for real-world planning or emergency use. See [attributions and asset licenses](public/credits.txt).

## Verification and packaging

- `npm test` and `npm run check` exercise the simulation and check TypeScript.
- `npm run build` writes the standalone browser package to `dist`. Serve it over HTTP. The game loads assets relative to its base URL.
- `node tools/release.mjs review` runs Playwright against the packaged files and writes local evidence under `artifacts`. It checks downloads, search, controls, all 16 powers, repeated loads, the six scenes and recovery from a graphics interruption. The byte tests block external HTTPS requests. The touch cases use browser emulation.
- With the development server running, `node tools/rescue.mjs rescue-desktop desktop` and `node tools/rescue.mjs rescue-touch touch` exercise the routes using keyboard, mouse and touch events. `node tools/soak.mjs cycles desktop` checks repeated world loads, overlapping strikes, replay, reset, and returns to the globe.
- `opengame check . --build --json` validates the package. This command does not release it.

The game runs on desktop and in landscape on phones and tablets. Verify the private preview on actual phones before publication.
