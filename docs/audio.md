# EARTH.EXE audio

The bank contains 28 recordings, with synthesized effects for contact, air, glass, ice and other transients. The offline renderer measures all 16 powers and two groups of eight simultaneous powers on each voice budget. The measurements cannot predict a particular phone's speaker response.

## Integration

Call the named export `unlockAudio()` from `src/systems/audio/index.ts` **synchronously on the first trusted pointer or keyboard gesture**, before awaiting the city load. The default `create(ctx)` returns an `AudioSystem`. Call its `unlock()` on later gestures to resume interrupted audio, including after returning from the background. Both use one persistent Web Audio context. The unlock pulse is silent so a stored mute is respected before the world exists.

Forward `onEvent`, `update(frame)` and `dispose()` through the usual world lifecycle. Send an update on entry to pause or on losing visibility, even if rendering stops. The host controls volume and mute through the frame. Pausing fades the master and freezes sources, while muting leaves simulation and bed playback clocks running. Reset fades out the old events. Disposing a city disconnects its nodes and keeps decoded samples ready for the next city. There are no global event listeners.

The 28 MP3s under `public/audio/` total 2,447,393 bytes. Local fetches use Vite's base URL. Up to three files load concurrently. Procedural transients and turbulence cover initial decoding or missing files. The decoded bank at 48 kHz is approximately 39 MiB before procedural buffers and graph overhead. No music, streaming, sign-in or remote runtime dependencies.

## Cue map

| Trigger | Layers and timing |
| --- | --- |
| Meteor | Incoming Doppler flyby, accelerating air and shear. Contact triggers a broadband snap, firecracker blast, falling sub, delayed distant demolition, rock wall and flying debris. |
| Quake | Distant demolition leads into a moving low thunder bed. Each radial pulse drives one of four concrete strikes, a pressure thump and occasional falling masonry. |
| Tornado | Rotating wind and howl move with the funnel over a thunder roll. Intermittent pebbles and rushing debris cross the stereo field. |
| Wave | Surf tracks the nearest point on the moving wave front. Slow thunder, pressure bursts and alternating low explosions mark crests. |
| Singularity | A strained metal frame yields to tightening turbulence and reversed blast audio. The reverse follows simulation speed toward 7.8 s, just ahead of the 8 s pressure release. |
| Lightning | Each hit drives a separate electrical transient and a distance-delayed recorded clap or crack. Stronger strokes add a synthesized low thump. |
| Shatter | The fracture surface selects breaking glass, pavement or water. A glass hit includes a second trail of smaller falling fragments. |
| Ignite | A snap and short rush precede the sustained fire. |
| Water main | A metallic burst, pressure vent and water noise mark the pipe failure. |
| Wrecking ball | Chain links, strained steel and three timed impact cues follow the swing. |
| Boulder | Air, heavy impacts and rolling stone follow the path. A water entry cuts the dry roll and adds a deep impact and two surf layers. |
| Sinkhole | The advancing shelf drives low rumbling, masonry breaks and slides. |
| Orbital beam | A pitched beam follows the cut. Snaps and fragments follow each new surface. |
| Hailstorm | Pellets and wind play under distinct large ice impacts. |
| Volcano | A ground rumble and sustained combustion bed sit below individual ejecta. |
| Atomic blast | A transient burst, sustained low-frequency pressure and wind follow the expanding shock. |
| Fire | A single spatial layer tracks the strongest audible fire. Its range, tone and loudness follow the radiating area of burning rooms, debris and vehicles. Other active fires reinforce the sound. The layer fades as the remaining fuel cools. |
| Fracture, ground contact, traffic | Steel strain, moving concrete, falling boulders, tumbling pebbles, two glass breaks and two tinkling tails. The strongest nearby contact of each material wins a short cooldown. |
| Environment and UI | Stereo Manhattan traffic and gusts respond to height, daylight and camera mode. A recorded ambulance or synthesized motor siren follows an emergency with a cooldown. Short mechanical clicks acknowledge UI actions. |

The bed, world effects, power impacts and interface have distinct paths. Impacts have their own compressor and briefly lower the city and debris. Biquad filtering, pitch, stereo position and attenuation follow the camera. Two filtered reflections are stronger in street view. A 23 Hz high-pass, linked master compressor and soft ceiling handle overlaps. The desktop budget is 35 active sources and six extra fade slots. Low tier and phones use 19 plus six. Motion cues, velocity and filters follow the live world without per-building audio nodes.

## Recording credits and terms

`inferno.mp3` is a mono edit of an original 13.8-second OpenAI Sound generation for Earth.exe. The mixer crossfades its loop points. The Freesound credits below apply to the other recordings.

Each linked Freesound page identified its recording under [CC0 1.0 Universal](https://creativecommons.org/publicdomain/zero/1.0/) when obtained. CC0 dedicates the work to the public domain to the extent permitted by law, with a fallback license. Copying, modification and redistribution, including commercial use, are allowed without attribution. Credits are retained here for provenance. See the [legal text](https://creativecommons.org/publicdomain/zero/1.0/legalcode.en) for the terms and limitations, including other rights and warranties.

These are edits of Freesound's public high-quality MP3 previews. The source links below identify the creator, recording and license. The build tool reads the exact preview URL from the source page and checks the CC0 deed. Edits include excerpting, filtering, gain adjustment, peak control, mono folding of positional cues, fades, and MP3 re-encoding. Runtime treatment also includes crossfading loop boundaries, reversal, pitch changes and layering with original procedural effects.

| Local file stem | Creator | Recording |
| --- | --- | --- |
| traffic | blaukreuz | [120308_Manhattan59th01.wav](https://freesound.org/people/blaukreuz/sounds/212197/) |
| gust | SamsterBirdies | [Heavy gusts of wind](https://freesound.org/people/SamsterBirdies/sounds/565140/) |
| howl | decembered | [Strong Wind](https://freesound.org/people/decembered/sounds/509560/) |
| surf | Tom_Kaszuba | [Waves Crashing on shore](https://freesound.org/people/Tom_Kaszuba/sounds/659001/) |
| roll, clap | TRP | [Close thunder in Stratford](https://freesound.org/people/TRP/sounds/717907/) |
| crack | TRP | [Thunder with light rain in Toronto](https://freesound.org/people/TRP/sounds/717909/) |
| blast | SamsterBirdies | [Large explosion](https://freesound.org/people/SamsterBirdies/sounds/592000/) |
| boom | SamsterBirdies | [Huge explosion](https://freesound.org/people/SamsterBirdies/sounds/591998/) |
| distant | AugustSandberg | [Concrete demolition](https://freesound.org/people/AugustSandberg/sounds/270300/) |
| slab1–4 | peridactyloptrix | [Digger smashing concrete (edited)](https://freesound.org/people/peridactyloptrix/sounds/222884/) |
| stones1–4 | AlanCat | [rockfall2a.wav](https://freesound.org/people/alancat/sounds/389303/) |
| wall | spookymodem | [Falling Rock.wav](https://freesound.org/people/spookymodem/sounds/202098/) |
| steel1–3 | hinchinbrook | [Metallic Groan](https://freesound.org/people/hinchinbrook/sounds/496836/) |
| plate | unfa | [Glass Break](https://freesound.org/people/unfa/sounds/221528/) |
| glass | 221Beimesche | [Glass Shattering and Falling](https://freesound.org/people/221Beimesche/sounds/336425/) |
| tinkle1 | FunWithSound | [Glass Tinkle 2](https://freesound.org/people/FunWithSound/sounds/390730/) |
| tinkle2 | FunWithSound | [Glass Tinkle 3](https://freesound.org/people/FunWithSound/sounds/390732/) |
| siren | TRP | [Distant ambulance pass in Toronto](https://freesound.org/people/TRP/sounds/717560/) |

## Checks and reproducibility

From the project root, run the following commands in PowerShell.

```powershell
node_modules/.bin/tsx.cmd --test tests/audio/system.test.ts
python tools/audio/master.py --check
node_modules/.bin/tsx.cmd tools/audio/render.ts
python tools/audio/levels.py
```

The first test compares filenames with the bank, then exercises the real system and disaster director against a clocked stand-in for Web Audio. It covers pre-decode input, resume, camera motion, slow time, pause, mute, reset, disposal, shared context reuse and 192,000 material events. The second command decodes every shipped MP3, checks peak and RMS limits and writes `artifacts/audio/bank.json`. The highest four-times oversampled file peak was −6.42 dBTP.

The last two commands render a 24 kHz stereo approximation of the production graph and measure the exported PCM. FFmpeg decodes the shipped clips. Compressor behavior is approximated and controls are sampled every 100 samples, so browser and hardware readings may differ. Raw output, audition WAVs and `levels.json` go to `artifacts/audio/`. The controls scenario checks mute, pause, quarter volume and recovery. Each stress scene overlaps eight powers with vehicle impacts and repeated break, glass and settle events. The second set includes the other eight powers. The glass test also checks the first two seconds and the peak above ambient, because a single fracture only takes a fraction of a second.

| Full-volume offline scenario | Integrated LUFS | Peak, dBTP (4×) |
| --- | ---: | ---: |
| Street ambience | −29.15 | −19.11 |
| Meteor at street level | −16.40 | −3.32 |
| Meteor from the aerial camera | −20.87 | −4.83 |
| Earthquake | −18.81 | −5.14 |
| Tornado | −17.25 | −4.59 |
| Tsunami | −17.80 | −4.24 |
| Black hole | −19.43 | −3.72 |
| Lightning | −19.53 | −3.46 |
| Shatter | −25.58 | −4.96 |
| Ignite | −23.20 | −7.34 |
| Water main | −19.60 | −6.15 |
| Wrecking ball | −18.50 | −4.43 |
| Boulder on land | −18.53 | −4.94 |
| Boulder into water | −16.33 | −2.85 |
| Sinkhole | −18.86 | −4.57 |
| Orbital beam | −21.39 | −7.79 |
| Hailstorm | −21.60 | −3.96 |
| Volcano | −17.09 | −4.86 |
| Atomic blast | −17.79 | −3.61 |
| Desktop, group one | −15.02 | −3.07 |
| Phone budget, group one | −16.85 | −3.71 |
| Desktop, group two | −16.02 | −3.64 |
| Phone budget, group two | −17.80 | −3.62 |

The test tools use FFmpeg, NumPy, SciPy, SoundFile and pyloudnorm. Only for rebuilding the bank, running `python tools/audio/master.py` without `--check` uses the cached sources in `artifacts/audio/` or retrieves missing originals and page metadata with Requests and Beautiful Soup. The game and the offline checks work with the bundled assets alone.
