# Earth.exe showcase

The 45-second film goes from the globe to street level and back. This repository includes the capture and editing tools. Footage, the original soundtrack and final exports are separate production assets.

The footage was captured in the browser with the game's own WebGL renderer. The camera paths are specific to the film. Each frame advances the simulation by 1/30 second. Recording time varies with the GPU. The results show the effects and scenery, and should not be used to estimate performance. All media stays outside the playable package.

## Reproduce the edit

Run these commands from the project root. Keep the original WAV and its accompanying provenance file together in `artifacts/film/earth-showcase/score`. The mixer expects one stereo 48 kHz WAV lasting exactly 45 seconds. The score is an independent film asset. Building the game does not recreate it.

Use Node.js with the project dependencies, Playwright Chromium with hardware WebGL 2 and WebCodecs AVC, FFmpeg and FFprobe 8.1, and Python with NumPy, SciPy, SoundFile, FontTools and Brotli. The shots were filmed on Windows with D3D11. Start the existing Vite development server with `npm run dev`. The capture runner uses port 5184 or `LAB_URL`.

To shoot fresh footage, first back up the takes you want to keep. Camera and event timings are in [shots.mjs](../tools/film/showcase/shots.mjs). The recorder checks the game files before and after each take. Keep the source and assets unchanged throughout. The two globe cameras are separate takes to leave space for the opening and closing type in each layout.

```powershell
node tools/film/showcase/record.mjs record master dive feed entry fern grove bay lake tocho neon night london storm tidal fall twister neoncut vortex peak
```

To recut from the existing captures, start here. [cut.mjs](../tools/film/showcase/cut.mjs) uses a first frame and an exclusive end frame for each shot. [feed.mjs](../tools/film/showcase/feed.mjs) sets the horizontal tracking points for the 4:5 frame. The titles are drawn separately with the game's own typefaces. The mixer combines the original score and game effects at 1,600 audio samples per frame.

```powershell
python tools/film/showcase/fonts.py
node tools/film/showcase/titles.mjs hook pivot title top-hook f-pivot top-title
node --import tsx tools/film/foley.mjs
python tools/film/showcase/mix.py
node tools/film/showcase/companion.mjs
foreach ($layout in 'X','Feed','4K') {
  node tools/film/showcase/edit.mjs $layout
  if ($LASTEXITCODE -ne 0) { throw "Export failed for $layout" }
  node tools/film/showcase/verify.mjs $layout
  if ($LASTEXITCODE -ne 0) { throw "Review failed for $layout" }
}
```

For local review, use the `proof` and `proofFeed` layouts. Verify the subject framing and text on both. The meteor enters the Tower Bridge shot just before the 20-second impact. Keep the last orbit frame immediately before the first one in the source take. After any timing changes, adjust [mix.py](../tools/film/showcase/mix.py) and [companion.mjs](../tools/film/showcase/companion.mjs) to match.

The verification reports in `artifacts/film/earth-showcase` record hashes, timings, frame counts, frame changes, peak levels and integrated loudness. The final exports are H.264 with stereo AAC and fast start. None of these commands posts a video, deploys the game or publishes a release.
