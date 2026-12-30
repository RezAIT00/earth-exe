# District geography

The game includes ten district databases in [public/geo](../public/geo/). All ten use plain JSON. The six featured skylines include numeric arrays for background building records, land, roads and water. The [decoder](../src/core/map-pack.ts) restores the typed arrays in [MapData](../src/core/types.ts). Opening a bundled district loads only its own map and requires no external map service. Lower Manhattan also loads a local survey of building profiles. The loader can also call the named [fetchMap](../src/systems/geo/index.ts) export with a CityInfo and an AbortSignal for a user-selected location.

## Finding a district

The atlas searches a local [city index](../public/cities.json) of 31,854 populated places adapted from GeoNames. The first search using a non-Latin alphabet also loads [additional names](../public/geo/local-names.json) for 7,921 places. Both indexes are built by [the catalog tool](../tools/catalog.mjs). City and country, city and US state, and many local spellings are supported. Clicking the globe finds the closest indexed city. Selecting a built-in district uses its local map. Entering any other location streams the corresponding tiles.

For a neighborhood outside the index, paste latitude and longitude in decimal degrees into the same field. Examples include `35.681, 139.767` and `33.8688° S 151.2093° E`. Latitude must be within 80° of the equator after rounding. Longitude wraps at ±180°. Pins round to the nearest 0.001° locally. No device location permission is requested. Entering an online district requests tiles for that area from OpenFreeMap, so the provider can infer the general vicinity. The leaderboard labels a pin as `custom`. It receives neither the text typed into the field nor the pin coordinates.

If the selected district contains fewer than 15 buildings or has no roads, the atlas offers another choice. This is a neighborhood reconstruction. The number of buildings and roof details depends on source coverage. The four US districts have additional geographic surveys.

## Bundled skylines

The six geographic databases total about 16.11 MB before any HTTP compression. The game decodes a map only after a player selects it. Open **Credits** to download the editable JSON for a district. Coordinates use metres east and south of the listed origin. The [background encoder](../src/systems/geo/surround.ts) defines the OSK1 byte array. The foreground uses ordinary JSON footprints and road paths.

The [panorama builder](../tools/geo/panorama.ts) uses the [OpenFreeMap](https://openfreemap.org/) snapshot from the district. The horizon extends the street pattern, coastline and mapped building silhouettes beyond the playable boundary. Dubai, Shanghai and Singapore use a 5,060 m radius for the surrounding tile grid. Paris, Tokyo and London use 4,320 m. Each city has a local ground image at 3072 pixels square and a lighter 1536 pixel version for phones or the low tier. The game loads one. The mosaic includes small roofs, a height-based afternoon shadow approximation, roads, parkland and transparent openings onto the water. Large surrounding buildings retain their own geometry. Sunlight on those facades responds to the time slider. The ground shade is baked.

Only the offline builder reads the extra tiles. It uses a named user agent, sequential requests and a per-area limit of 45 MB of decoded source data. The largest of these six extracts uses 51 source tiles and 24.06 MB in the local cache. See [OpenFreeMap offline terms](https://openfreemap.org/tos/). Online pin requests retain their separate 25 tile cap.

To rebuild the extracts from `artifacts/catalog/tiles`, use `node --import tsx tools/geo/pack-skylines.ts`. On a clean checkout add `--fetch-missing` to fetch the source metadata and missing tiles from OpenFreeMap. A fresh cache uses the currently available snapshot. Keep the metadata file and tiles together if you need to reproduce that exact version. Review the summaries before adding `--ship` to write the six databases under `public/geo` and the paired terrain textures under `public/fringe`. The packer rejects a partial tile cache. Run `node --import tsx --test tests/geo/skyline-packs.test.ts` to check the loader and reconstruction. These snapshots remain [ODbL data](../public/geo/LICENSE.txt).

## Credit and data license

Display **OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors (ODbL 1.0)** with a link to [OpenStreetMap copyright](https://www.openstreetmap.org/copyright). The [OSMF game attribution guide](https://osmfoundation.org/wiki/Licence/Attribution_Guidelines#Computer_games_and_simulations) permits visible credit in a menu or credits page. Provide access to the [data notice](../public/geo/LICENSE.txt) and editable district files. These adapted geographic databases are distributed under the [Open Database License 1.0](https://opendatacommons.org/licenses/odbl/1-0/). This notice concerns the geographic data.

## Snapshot and quality

The playable area is a square centred on the coordinates in the brief. The radius is its half-width in metres. Counts are from the original district files. Section counts use `prepareCity` before the optional Manhattan survey and landmark replacements. Tower counts include footprints at least 100 m tall. Several large buildings have a lower podium and a separate tower plan.

| File | Centre (latitude, longitude) | Radius | Plans | Named or addressed | Towers | Sections |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| [nyc.json](../public/geo/nyc.json) | 40.7095, −74.0113 | 1,650 | 4,396 | 3,158 | 156 | 8,814 |
| [chicago.json](../public/geo/chicago.json) | 41.8860, −87.6260 | 1,700 | 2,610 | 2,317 | 261 | 6,943 |
| [sf.json](../public/geo/sf.json) | 37.7925, −122.3989 | 1,600 | 6,959 | 4,837 | 93 | 9,408 |
| [evanston.json](../public/geo/evanston.json) | 42.0352, −87.6748 | 1,110 | 3,461 | 1,340 | 0 | 3,538 |

| District | Roads | Named roads | Bridge paths | Park polygons | Water polygons | Water holes | Water km² |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Lower Manhattan | 1,012 | 890 | 40 | 574 | 19 | 23 | 5.729 |
| Chicago Loop | 2,187 | 1,369 | 196 | 846 | 35 | 25 | 2.766 |
| San Francisco Financial District | 1,443 | 1,105 | 24 | 160 | 8 | 12 | 3.096 |
| Evanston lakefront | 305 | 128 | 0 | 55 | 1 | 0 | 1.435 |

A bridge path can be a single carriageway or a section of elevated road. A park can comprise several pieces divided by paths. Evanston uses a [separate municipal footprint and storey survey](../tools/geo/municipal.py). For the three downtown districts, each height has one primary source, counted below. Parts can use either a mapped height or a floor count.

| District | OSM height | Building parts | Floor count | Wikidata | City LiDAR | Published | Size or use estimate |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Lower Manhattan | 3,960 | 336 | 41 | 18 | 0 | 0 | 41 |
| Chicago Loop | 214 | 171 | 1,347 | 27 | 0 | 3 | 848 |
| Financial District | 4,734 | 101 | 292 | 1 | 1,096 | 0 | 735 |

## Inputs and conversion

* On 2026-12-29 the [Overpass API](https://overpass-api.de/api/interpreter) supplied OSM ways and multipolygon relations. The first snapshot times are 15:14:06 UTC for NYC and 15:15:08 UTC for Chicago and SF. A smaller second query retrieves multipolygon building parts and floor-only parts. The [queries](../tools/geo/source.py) include a margin around each district. Building and street geometry comes from whole OSM objects, avoiding cuts at tile boundaries.
* [OpenFreeMap](https://openfreemap.org/) supplied the water, landcover, landuse and transportation polygon layers using the [OpenMapTiles schema](https://openmaptiles.org/docs/schema/). The [tile metadata](https://tiles.openfreemap.org/planet) advertised snapshot 20261227_080001_pt. The offline conversion fetched 9, 4 and 9 zoom-14 tiles respectively, about 7.5 MB combined after decompression, using a single concurrent request, a named user agent and a disk cache. See [offline terms](https://openfreemap.org/tos/).
* Where OSM points to a Wikidata entity without a height tag, the builder looks for a [height statement](https://www.wikidata.org/wiki/Property:P2048) in metres or feet. [Wikidata structured data is CC0](https://www.wikidata.org/wiki/Wikidata:Copyright). These lookups are batched and cached.
* [DataSF Building Footprints](https://data.sf.gov/Geographic-Locations-and-Boundaries/Building-Footprints/ynuv-fyni) provides median LiDAR heights in metres under the [Public Domain Dedication and License](https://opendatacommons.org/licenses/pddl/1-0/). The historic plan must overlap at least two thirds of both its own area and the current plan. The builder only applies this source when the building lacks an explicit height or floor count.
* The OSM block of One Chicago lacks tower heights. The east tower uses [Goettsch Partners’ 295.8 m](https://www.gpchicago.com/news/one-chicago-wins-prestigious-2023-international-architecture-award/). The west tower uses [574 ft from Huen Electric](https://myrgroup.com/projects/one-chicago/). The [tower positions](https://chicagoyimby.com/2020/08/river-norths-one-chicago-square-is-now-one-third-complete.html) inform approximate cuts of the shared block, with an estimated ten-storey podium. The [Council on Vertical Urbanism](https://www.skyscrapercenter.com/building/id/4300) gives 140.2 m at 540 North Michigan Avenue.
* The projection uses local Web Mercator offsets scaled by the cosine of the centre latitude, with +X east and +Z south. Coordinates round to 0.1 m. Roads and land terminate at the district edge. Buildings with centres inside the district retain complete outlines. Tiny outbuildings, underground structures and roof-only objects are excluded. The contract has one outline per solid, so internal courtyards are filled. The converter separates substantial setback towers from broad podiums and resolves overlapping plans by volume. The 417 m roof on One World Trade Center precedes the landmark pass, which supplies its spire.
* Road widths use mapped widths where available. Otherwise the converter estimates from lanes, marked parking, cycle lanes or road class. It excludes tunnels and most private drives. Shared nodes survive simplification. The planar game cannot reproduce every multi-level interchange, underpass or rooftop park. One-storey construction sites use their current floor count.
* The offline converter unions buffered cover polygons before simplification, cuts out piers and above-water structures, retains islands as interior rings and trims park and plaza polygons around roads and buildings. The [topology audit](../tools/geo/verify.py) checks valid geometry, duplicate plans, excessive overlaps and bridge coverage. All 43 paths with over 10 m of centreline in water are flagged. The three maps passed validation and generated identical bytes on two consecutive cached builds.

## Rebuild and verify

Run these commands in the checkout with the project's Node packages installed. The PowerShell example keeps Python dependencies out of the system environment. Python 3.11, Shapely 2.1.2 and Node 25 were used for this snapshot.

```powershell
python -m pip install --target artifacts/geo/deps shapely==2.1.2
$env:PYTHONPATH = (Resolve-Path artifacts/geo/deps).Path
$env:PYTHONDONTWRITEBYTECODE = '1'
python tools/geo/build.py
python tools/geo/verify.py
node --import tsx --test tests/geo/maps.test.ts
```

Pass one or more of `nyc chicago sf` after `build.py` to rebuild a subset. The first run fetches missing sources. Later runs reuse `artifacts/geo/cache`. Retain that directory to reproduce the same snapshot. Fresh downloads can change as OSM and Wikidata evolve. If the pinned tile archive expires, read the snapshot identifier from the current OpenFreeMap TileJSON and pass `--snapshot YYYYMMDD_HHMMSS_pt`. The script writes each complete JSON file atomically.

## Live mode

The browser loader requests TileJSON and up to 25 vector tiles. The playable district loads three tiles at a time with a 30 second deadline and a 45 MB decode budget. Longitude wraps at the date line. OpenFreeMap receives tile coordinates and the browser's ordinary request metadata. The code does not request account credentials or call Overpass in the browser.

The same district tiles also provide the surrounding roads, parks, water and distant buildings. The renderer fills gaps beyond that survey with an approximate cityscape. The area beyond the playable boundary is scenery only. A separate low-priority request reads up to four overview tiles one at a time within the shared 25 tile cap. These extend the coast, parks and beaches out to 8.2 km in each direction. The loader skips this layer on a reported 2G or data-saving connection and abandons it after seven seconds, a failed response or more than 3.3 MB. The player can enter without waiting for it.

Six [featured skylines](landmarks.md) open at manually selected locations. Those sites use local plans, section elevations and structural supports on top of a local district extract. Coordinates in the surrounding area can load the same landmarks. A place name and a nearby map pin can start from different camera positions.

The [profile extractor](../src/systems/geo/profiles.ts) compares upper building parts against the parent lot. For buildings at least 19 metres high with enough mapped geometry it keeps up to twelve supported setbacks, rejecting narrow ducts and unrelated neighbors. A [regional finish selection](../src/core/finish.ts) varies the glass, masonry and precast panels around selected urban areas. Incomplete surveys still use estimates.

Live plans use the vector tiles’ render heights. The parser retains disjoint buildings grouped into one MVT feature, joins sliced plans, and folds visible building parts into their parent outlines. It caps buildings at 6,800 by volume. Road names are matched by way or shared segment. Live districts have less information about storeys, bridge decks, piers and addresses. Rare overlapping water features can remain where two distinct bodies meet. Availability and density depend on local OSM coverage. Use `node tools/world-tour.mjs Sydney Seattle` with the development server running to exercise the live loader in a browser.
