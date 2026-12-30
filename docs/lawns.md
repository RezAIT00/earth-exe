# Evanston residential landscaping

The standalone system in `src/systems/lawns` runs only in Evanston. It reads
`homeSites(city)` after the world prepares the buildings. It owns no navigation
or collision data. Public road and sidewalk widths come from the existing road
generator. The same polygon sweep subtracts water, parks, beaches, railway land,
public paving, buildings and road ribbons before emitting any lawn or path.

Grass and shop courts are at 0.174 m. Garden walks and drives are at 0.179 m.
Walks follow the door and porch coordinates. Driveways use the assigned side
and width. Some have two wheel tracks with grass between them. A short tapered
apron reaches the curb from the gutter where there is space. This leaves
the original curb profile intact. A conflicting registered street fixture,
an intersection, or a short or awkwardly angled curb can suppress an apron.

Shopfront paving uses the footprint's oriented rectangle and the facing streets
within the shop placement range. This includes mixed-use apartment blocks and
recessed doors. A protected strip around each house keeps the nearest front
garden when several buildings share a block. These boundaries approximate lot
lines. Individual retail leases and municipal driveway permits are unknown.

At walking height, a 26 m distance field follows the camera. It controls the
exposed soil along concrete and the density of grass. Close stems use separate
triangles and curved tips. A second band uses cutout clumps with individual
filaments. Low graphics omit the second band and use fewer close stems.
Wind follows simulation time. The landscape mirrors the eight impact cuts and
water-limited radius in the scars system, including reset. Update the matching
radius rule in `finish.ts` if that profile changes.

## Size and checks

Five local WebP maps total 1,098,158 bytes. The high tier uses at most four
landscape draws per main view, the low tier three, and overhead views two.
On the 3,461-building district without registered prop exclusions, the high
tier used 7,030,015 bytes of geometry attributes and indices including the
two reusable blade batches. This is runtime storage, separate from the asset
download and decoded textures.

Run `node --import tsx --test tests/lawns/lawns.test.ts` to check coverage,
updated shop locations, road and park exclusions, prop clearance, movement,
damage and disposal. The local visual harness was checked in Chromium on
desktop using high and low rendering, daylight, night, impact and reset.
Physical phone performance remains unmeasured.

The scan preparation script is `node tools/lawns/materials.mjs`. It reads the
local Evanston survey from `artifacts/aerial/evanston-1110-4096.jpg`, reuses
cached ground scans when present, and downloads missing source scans to its own
artifact folder. See [material credits](credits-lawns.txt).
