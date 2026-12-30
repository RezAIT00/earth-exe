# Build, test and capture

## Local builds

Run `npm ci` with a supported Node.js version, then `npm run check` and `npm test`. The browser checks use Playwright Chromium with hardware WebGL 2. The recording tools also use FFmpeg and ffprobe.

- `npm run dev` serves the development project on the configured Vite port, normally 5184. Developer cameras and simulation tests use that project.
- `npm run build` creates the production WebGL 2 package in `dist`. The build checks file signatures in the emitted directory and rejects nested archives. Serve the folder over HTTP with its relative paths intact. HTTP compression is fine. Leave meshes, animations, map JSON and lighting files as individual assets.
- `node tools/portable.mjs Earth-Play` builds a local desktop copy in `artifacts/Earth-Play.html`. All ten built-in districts are available offline. Other city and coordinate searches need network access when you enter a district.
- `opengame check . --build --json` rebuilds the distribution and checks the manifest and upload limits. This local check does not deploy anything.

## Verification

With the development project running, use `node tools/rescue.mjs routes-desktop desktop nyc evanston chicago sf`, then repeat with `routes-touch touch`. These use the actual keyboard, mouse and touch controls. `node tools/soak.mjs cycles desktop evanston,nyc,chicago,sf` exercises overlapping damage, camera changes, reset and repeated district loads. Set the environment variable `EXPANDED` to `1` to include the extra powers.

Run `node tools/release.mjs review bytes search devices desktop touch arsenal trails soak scenes recover` against the built distribution. It serves the production files on loopback temporarily, records their hashes, checks interaction and verifies that they stayed unchanged. The byte check blocks external downloads, verifies that pedestrians and riders share their mesh and colour transfers, and checks the 50 MB first-play target for each district. The atlas test verifies local city and coordinate search and recovery when the external tile service is unavailable. Browser emulation covers touch layouts, orientation, size and control behavior. It cannot measure the GPU, heat, memory pressure, sound or browser chrome of a physical phone.

For an independent browser check, install the two Playwright engines with `npx playwright install firefox webkit`. Run `node tools/release.mjs browser-qa engines` against the production files. It follows named searches into Dubai and Singapore, checks street view, triggers a meteor and restores the district. To test streamed tiles as well, set `LIVE_PLACES` to a JSON object such as `{"firefox":"São Paulo","webkit-touch":"Seoul"}` before running the check. Only the two extra districts use external requests. To check the standalone file offline, run `node tools/engines.mjs portable-qa file:///absolute/path/to/Earth-Play.html`. The WebKit test uses a simulated phone layout on the host machine.

To verify delivery through the installed OpenGame CLI, run `node tools/runtime-check.mjs review "$(npm root -g)"`. It starts `opengame dev` on loopback, checks the files against the release receipt, records the runtime headers, then shuts the process down. Append `--powers chromium webkit-touch` to also try all 16 powers, check each replay and play both modes there. No upload is made.

Use `node tools/export-web.mjs review Earth-Web` after the same build passes. The export checks the recorded hashes and ZIP contents. Rebuild the verification receipt if the distribution changes.

### Graphics interruption

With the development server running, use `node tools/recovery.mjs graphics`. This uses the browser's `WEBGL_lose_context` extension to interrupt a paused, damaged city, checks the counters and the rendered frame, then enters street view and returns to the globe. It exercises both desktop and emulated touch. To interrupt an in-progress load, use `node tools/recovery.mjs loading-check http://127.0.0.1:5184/ loading-touch`. Set `MODAL` to `1` to repeat the exercise while a settings dialog is open.

When a tab temporarily loses graphics, gameplay pauses. If the browser restores its context, the game reconstructs lighting, reflections and shadows from the world still in memory. An interrupted district load returns to the globe. Reload is available if the browser never restores graphics. A full page reload or a browser terminating the page loses the current round.

## Skyline scenes

Launch the development project and run `node tools/scene-play.mjs scene-check` to test all six cities through **Skylines → Play scene**. This cycles through small and large touch layouts and desktop input. It checks pausing, restarting, switching cameras, taking over, automatic return to free play and using another power. The test blocks remote map requests and runs file URLs with networking disabled. Set `STILL` to `1` to test reduced motion. The second argument accepts a URL, including a file URL for the standalone version.

The same six camera paths, light levels and strikes are defined in [the shot list](../src/core/skyline-shots.json). To refresh their menu artwork, run `node tools/film/scout.mjs scene-cards thames lattice esplanade shinjuku vortex pinnacle` followed by `node tools/film/scene-cards.mjs scene-cards`. Check that each image still shows its intended action. Record video only after the thumbnails are final, since the source fingerprint covers the public assets.

Use `node tools/harbor-cost.mjs` to compare the water reflection pass along the same camera path in London and Singapore. It measures 72 frames per configuration after warmup and synchronizes the GPU by reading a pixel. The recorded frame costs include this synchronization overhead.

## Gameplay footage

With the development server running, `node tools/film/capture.mjs shatter pack-shatter` renders a camera path specified in [takes.mjs](../tools/film/takes.mjs). The game advances by a fixed step per frame. The result measures the rendered appearance at the chosen resolution. Use frame timing from interactive tests to assess performance.

The multi-shot edit uses an identical source fingerprint for every take. For each distinct key in the `sixteen` sequence of [sequences.mjs](../tools/film/sequences.mjs), repeat the capture command with the matching key and `pack-` prefix. Run `node --import tsx tools/film/foley.mjs` to render the game sound effects and `node tools/film/edit.mjs Earth.exe-Powers-Share pack- sixteen` to assemble the reel. Run `node tools/film/review.mjs pack- sixteen` to identify abrupt lifts and low-detail frames within the cuts. Inspect the cut sheet, audio levels, decoded frame count, first frame and loop transition before sharing. The edit writes a matching credits file beside the MP4. Keep the map, imagery and asset credits with any shared footage.

The `skylines` edit lasts 24 seconds. Use the same six keys as the scene thumbnails and a `world-` prefix, for example `node tools/film/capture.mjs thames world-thames`. After capturing all six and generating the game sound effects, run `node tools/film/review.mjs world- skylines` and `node tools/film/edit.mjs Earth.exe-Skylines-Share world- skylines`. The first and last shots are consecutive portions of the same London recording. The capture uses the built-in OpenFreeMap district extracts, and each city's asset and data credits accompany the output.

The `waterfront` cut follows a meteor, a boulder, a beam, an earthquake and a tsunami. It loops across two consecutive frames of the same Singapore take. With the local development server running, capture and assemble it with the commands below. A fixed simulation clock keeps the 20 seconds of footage independent of the recording machine’s frame rate.

```powershell
foreach ($take in 'conservatory','crossing','canopywalk','cantilever','basin') {
  node tools/film/capture.mjs $take "bay-$take"
  if ($LASTEXITCODE -ne 0) { throw "Failed to capture $take" }
}
node --import tsx tools/film/foley.mjs
node tools/film/review.mjs bay- waterfront
node tools/film/edit.mjs Earth.exe-Waterfront-Share bay- waterfront
```

## Earth.exe showcase

The [45-second film guide](showcase.md) covers the two camera layouts, the score and effects, captions, and the 4K and HD exports.

## OpenGame

Check the active account, deployment allowance, project link and game list before using a deployment slot. An update to an already published game can go live immediately. The owner requires explicit consent for each sign-in, deployment and publication. Approval for creating one private preview covers that deployment only. Preserve the local project link after creation. Check the release status until processing finishes. Test the private preview on a desktop and on a physical phone in landscape before considering publication.
