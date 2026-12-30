"""Rebuild cached, georeferenced EARTH.EXE districts. See docs/geo.md."""
import argparse
import json
import math
import re
import subprocess
from collections import Counter, defaultdict

import shapely as sh
from shapely import Polygon, LineString, STRtree
from shapely.ops import split

from source import ROOT, PUBLIC, CACHE, CITIES, load_osm, wikidata_heights, sf_lidar

SNAPSHOT = '20261227_080001_pt'
CREDIT = 'OpenFreeMap · © OpenMapTiles · © OpenStreetMap contributors (ODbL 1.0)'
# One footprint can only describe a single exterior and one height. Preserve
# the integrated ground plans of towers which have a custom mesh in-game.
SINGLE = {'One World Trade Center', 'Willis Tower', 'Transamerica Pyramid',
          'Salesforce Tower', 'World Trade Center Transportation Hub - Oculus'}
SKIP = {'roof', 'no', 'canopy', 'tent', 'greenhouse', 'ruins', 'collapsed',
        'shed', 'carport', 'kiosk', 'guardhouse', 'bridge', 'entrance'}
DEFAULT_WIDTH = {'motorway': 11.5, 'trunk': 10, 'primary': 12, 'secondary': 10.5,
                 'tertiary': 9.5, 'residential': 7.6, 'service': 4.5,
                 'pedestrian': 5.0, 'living_street': 6.5, 'unclassified': 7.5}
MIN_AREA = {'park': 64, 'sand': 50, 'water': 90, 'plaza': 95, 'rail': 500, 'industrial': 500}


def number(value, fallback=0.):
    match = re.match(r"^\s*(-?\d+(?:\.\d+)?)", value or '')
    if not match:
        return fallback
    n = float(match[1])
    unit = value[match.end():].strip().lower()
    if unit.startswith(("'", "ft", "feet")):
        return n * .3048 + (number(unit[1:]) * .0254 if unit[0] == "'" else 0.)
    return n


def polygons(g):
    if g.geom_type == 'Polygon':
        if not g.is_empty:
            yield g
    elif g.geom_type in ('MultiPolygon', 'GeometryCollection'):
        for part in g.geoms:
            yield from polygons(part)


def clean(g):
    if not g.is_valid:
        g = sh.make_valid(g)
    return max(polygons(g), key=lambda p: p.area, default=Polygon())


def coords(points, closed=True):
    return [[round(x, 1), round(z, 1)] for x, z in (points[:-1] if closed else points[:])]


def info(key):
    name, lat, lon, radius, _ = CITIES[key]
    return dict(id=key, name=name, lat=lat, lon=lon, radius=radius, country='United States')


def addresses(t):
    return t.get('name:en') or t.get('name') or (
        t['addr:housenumber'] + ' ' + t['addr:street']
        if 'addr:street' in t and 'addr:housenumber' in t else None)


def height(t):
    h = number(t.get('height'))
    levels = number(t.get('building:levels'))
    if t.get('building') == 'construction' and levels == 1:
        return 5., 'levels'
    if 0 < h < 700:
        return h, 'height'
    if t.get('wiki_height'):
        return t['wiki_height'], 'wikidata'
    if levels > 0:
        step = {'office': 3.95, 'commercial': 3.9, 'apartments': 3.15,
                'residential': 3.15, 'parking': 3.05}.get(t.get('building'), 3.5)
        return min(levels * step + 1.5, 450), 'levels'
    if t.get('lidar'):
        return t['lidar'], 'lidar'
    return 0., 'estimate'


def fill_sf_heights(buildings, project):
    zones, heights = [], []
    for row in sf_lidar():
        h = number(row.get('hgt_median_m'))
        if 2.7 <= h <= 260:
            for rings in row['shape']['coordinates']:
                g = Polygon(project({'geometry': [dict(lon=x, lat=y) for x, y in rings[0]]}))
                zones.append(clean(g))
                heights.append(h)
    index = STRtree(zones)
    for g, t in buildings:
        if height(t)[0]:
            continue
        # Old LiDAR can disagree with new development. Only transfer a height
        # when both plans share at least two thirds of their area.
        best = 2/3
        for i in index.query(g):
            q = zones[i]
            ratio = g.intersection(q).area / max(g.area, q.area)
            if ratio >= best:
                best = ratio
                t['lidar'] = heights[i]


def fallback(t, area):
    # Keep estimates stable and modest. No random towers in sparse data.
    return {'garage': 4, 'warehouse': 9, 'parking': 12, 'transportation': 9,
            'train_station': 9, 'industrial': 10, 'house': 8.5, 'service': 5,
            'school': 15, 'apartments': 18, 'hotel': 28, 'office': 30,
            'commercial': 22, 'church': 21}.get(t['building'], min(22, 4 + math.sqrt(area) * .57))


def parts_of(g, parts, index):
    matches = []
    for i in index.query(g):
        p, t = parts[i]
        h, _ = height(t)
        if h > 0 and p.area >= 30 and g.contains(p.representative_point()):
            clipped = g.intersection(p)
            if clipped.area >= .65 * p.area:
                matches.append((h, clipped))
    return sorted(matches, key=lambda v: -v[0])


def massing(g, t, pieces):
    """Use the substantial upper floors. Avoid extruding a whole block to spire height."""
    base, method = height(t)
    # These sites lack tagged heights in the December extract. The two
    # One Chicago tower positions are approximate cuts of the mapped block.
    if not base and not pieces:
        if t.get('wikidata') == 'Q48969627' and g.area > 6000:
            x0, z0, x1, z1 = g.bounds
            east = g.intersection(sh.box(x1-48, z1-45, x1+1, z1+1))
            west = g.intersection(sh.box(x0-1, z0-1, x0+40, z0+34))
            podium = g.difference(east.union(west))
            return [(clean(east), 295.8, 'published'), (clean(west), 175., 'published'),
                    (clean(podium), 36.5, 'levels')]
        if t.get('name') == 'Chicago Marriott Downtown Magnificent Mile':
            return [(g, 140.2, 'published')]
    main = [(h, p) for h, p in pieces if p.area >= min(180, max(45, .04 * g.area))]
    top = main[0][0] if main else 0
    if top > base and not (base > 0 and top < base * 1.15):
        base, method = top, 'parts'
    if not base:
        base = fallback(t, g.area)
    name = addresses(t)
    if base < 73 or top < .8 * base or name in SINGLE or g.area < 650:
        return [(g, base, method)]
    # Distinct tower + podium only when tagged geometry supports both.
    high = [p for h, p in pieces if h >= base * .66 and p.area < g.area * .89]
    low = [(h, p) for h, p in pieces if h < base * .66]
    if not low and number(t.get('building:levels')) and 'height' not in t:
        level_h = number(t['building:levels']) * 3.5 + 1.5
        if level_h < base * .55:
            low = [(level_h, g)]
    if not high or not low:
        return [(g, base, method)]
    tower = clean(sh.union_all(high).buffer(.45, join_style='mitre').buffer(-.45, join_style='mitre').intersection(g))
    if tower.area < max(155, .10 * g.area) or tower.area > g.area * .80:
        return [(g, base, method)]
    tower = Polygon(tower.exterior)
    wings = list(polygons(g.difference(tower)))
    # Split an annular podium into two simple outlines to respect Footprint.
    if any(q.interiors for q in wings):
        x, z = tower.representative_point().coords[0]
        cut = LineString([(x-1000,z),(x+1000,z)])
        wings = [q for wing in wings for q in split(wing, cut).geoms]
    result = [(tower, base, method)]
    for wing in sorted(wings, key=lambda p: -p.area)[:4]:
        if wing.area < max(100, .045 * g.area) or 2 * wing.area / wing.length < 2:
            continue
        overlap, h = max((p.intersection(wing).area, h) for h, p in low)
        if overlap > .10 * wing.area:
            result.append((wing, h, 'parts'))
    return result if len(result) > 1 else [(g, base, method)]


def outlines(e, project):
    if e['type'] == 'way':
        pts = project(e)
        if len(pts) >= 4 and pts[0] == pts[-1]:
            yield clean(Polygon(pts))
    else:
        # Closed or split outer ways may form multiple disjoint buildings.
        outer = [LineString(project(m)) for m in e['members']
                 if m.get('geometry') and m['role'] in ('', 'outer')]
        if outer:
            yield from polygons(sh.polygonize(outer))


def buildings(elements, project, district, key):
    buildings, parts = [], []
    for e in elements:
        t = e['tags']
        if not ('building' in t or 'building:part' in t):
            continue
        if t.get('location') in ('underground', 'underwater') or number(t.get('layer')) < 0:
            continue
        for g in outlines(e, project):
            if g.area < 25 or not district.covers(g.centroid):
                continue
            if t.get('building:part', 'no') != 'no':
                parts.append((g, t))
            if 'building' in t and t['building'] not in SKIP and g.area >= 44:
                if t.get('height') == '0' or (t.get('building:levels') == '0' and 'height' not in t):
                    continue
                buildings.append((g, t))
    if key == 'sf':
        fill_sf_heights(buildings, project)
    index = STRtree([p for p, _ in parts])
    candidates = []
    for g, t in buildings:
        pieces = parts_of(g, parts, index)
        for idx, (p, h, method) in enumerate(massing(g, t, pieces)):
            p = clean(sh.set_precision(p.simplify(.32), .1))
            if p.area < 43 or 2 * p.area / p.length < 1.65:
                continue
            b = {'outline': coords(p.exterior.coords), 'height': round(max(3., h), 1)}
            if t['building'] != 'yes':
                b['kind'] = t['building']
            name = addresses(t)
            if idx == 0 and name:
                b['name'] = name
            if idx == 1 and t.get('wikidata') == 'Q48969627':
                b['name'] = 'One Chicago West Tower'
            lower = number(t.get('min_height')) or number(t.get('building:min_level')) * 3.2
            if 1 < lower < h - 2.5:
                b['minHeight'] = round(lower, 1)
            candidates.append((Polygon(p.exterior), b, method))
    # Occasionally a relation and one of its outlines both carry building tags.
    # Resolve the duplicate using the largest above-ground volume.
    index = STRtree([p for p, *_ in candidates])
    seen = {}
    stats = Counter()
    result = []
    for i in sorted(range(len(candidates)), key=lambda j: -candidates[j][0].area * candidates[j][1]['height']):
        g, b, method = candidates[i]
        duplicate = False
        for j in index.query(g, predicate='intersects'):
            if j not in seen:
                continue
            other, existing = seen[j]
            overlap = other.intersection(g).area
            if overlap > .73 * min(g.area, other.area):
                duplicate = True
                break
            if overlap < 2:
                continue
            # Some OSM plans use a garage under an elevated tower. Preserve
            # its plan and constrain its roof to the tagged soffit height.
            clearance = existing.get('minHeight', 0)
            if clearance >= .65 * b['height']:
                b['height'] = min(clearance, b['height'])
            else:
                g = clean(sh.difference(g, other, grid_size=.1))
                b['outline'] = coords(g.exterior.coords)
        if duplicate or g.area < 43:
            continue
        seen[i] = (g, b)
        result.append((g, b))
        stats[method] += 1
    print(key, len(result), 'buildings', dict(stats), flush=True)
    return result


def road_width(t):
    kind = t['highway']
    tagged = number(t.get('width:carriageway')) or number(t.get('width'))
    if 2.0 <= tagged <= 35:
        return round(tagged, 1)
    lanes = number(t.get('lanes'))
    if 1 <= lanes <= 10:
        lane = 3.45 if kind in ('motorway', 'trunk') else 3.05
        parking = sum(t.get('parking:' + k) in ('lane', 'street_side', 'parallel')
                      for k in ('left', 'right')) + 2 * (t.get('parking:both') == 'lane')
        cycle = sum(t.get('cycleway:' + k) == 'lane' for k in ('left', 'right'))
        return round(max(4.1, lane * lanes + .7 + 1.95 * parking + 1.35 * cycle), 1)
    return DEFAULT_WIDTH.get(kind, 5.5)


def roads(elements, project, district):
    grouped = defaultdict(list)
    for e in elements:
        t = e['tags']
        k = t.get('highway')
        if not k or k == 'elevator' or t.get('area') == 'yes' or t.get('indoor') == 'yes':
            continue
        if (t.get('tunnel', 'no') != 'no' or number(t.get('layer')) < 0
                or t.get('location') == 'underground' or t.get('covered') == 'yes'):
            continue
        if k == 'service' and t.get('service') in ('parking_aisle', 'driveway', 'drive-through', 'emergency_access'):
            continue
        if k == 'pedestrian' and not t.get('name'):
            continue
        pts = project(e)
        if len(pts) < 2:
            continue
        if t.get('oneway') == '-1':
            pts.reverse()
        geom = sh.set_precision(LineString(pts).intersection(district), .1)
        if geom.is_empty or geom.length < 1:
            continue
        bridge = t.get('bridge', 'no') != 'no'
        name = (t.get('bridge:name') if bridge else None) or t.get('name:en') or t.get('name') or t.get('ref')
        grouped[k, name, road_width(t), bridge].extend(
            line for line in sh.get_parts(geom) if line.geom_type == 'LineString')
    result = []
    for (k, name, width, bridge), lines in grouped.items():
        geom = sh.line_merge(sh.MultiLineString(lines), directed=True)
        for line in sh.get_parts(geom):
            if line.length < (7 if k == 'service' else 1):
                continue
            road = dict(path=coords(line.coords, False), kind=k, width=width)
            if name:
                road['name'] = name
            if bridge:
                road['bridge'] = True
            result.append(road)
    # Simplify each span between shared network nodes independently. Keeping
    # intersection vertices makes traffic junctions exact even on broad curves.
    uses = Counter(tuple(p) for road in result for p in road['path'])
    for road in result:
        path = road['path']
        simplified = [path[0]]
        start = 0
        for i in range(1, len(path)):
            if uses[tuple(path[i])] > 1 or i == len(path)-1:
                span = LineString(path[start:i+1]).simplify(.16)
                simplified.extend(coords(span.coords, False)[1:])
                start = i
        road['path'] = simplified
    return result


def areas(key, district, structures, streets):
    patches = defaultdict(list)
    for patch in json.loads((CACHE / f'{key}-cover.json').read_bytes()):
        rings = patch['rings']
        g = Polygon(rings[0], rings[1:])
        if g.area > 12 and district.intersects(g):
            if not g.is_valid:
                g = g.buffer(0)
            patches[patch['kind']].append(g.intersection(district))
    tiles = {k: sh.union_all(ps, grid_size=.1) for k, ps in patches.items()}
    # Union of buffered MVT polygons removes tile cuts. Bridges stay over water.
    piers = tiles.get('pier', Polygon())
    water = tiles['water'].difference(piers)
    roads = [LineString(s['path']).buffer(s['width']*.48, quad_segs=2) for s in streets if not s.get('bridge')]
    fields = defaultdict(list)
    for kind in ['water', 'plaza', 'park', 'sand', 'rail', 'industrial']:
        if kind not in tiles:
            continue
        g = water if kind == 'water' else tiles[kind].difference(water)
        if kind == 'park' and 'plaza' in tiles:
            g = g.difference(tiles['plaza'])
        fields[kind] = [p for p in polygons(g) if p.area >= MIN_AREA[kind]]
    # Clip land cover around streets and buildings. Query by polygon to avoid a
    # huge global difference on the street network, preserve pier headhouses.
    solids = [p for p, _ in structures]
    block = STRtree(solids + roads)
    bld = STRtree(solids)
    result = []
    for kind, geoms in fields.items():
        threshold = MIN_AREA[kind]
        for g in sorted(geoms, key=lambda q: -q.area):
            index = bld if kind == 'water' else block
            hits = index.query(g, predicate='intersects')
            if len(hits):
                cut = sh.union_all(index.geometries.take(hits), grid_size=.1)
                g = sh.difference(g, cut, grid_size=.1)
            g = sh.set_precision(g.simplify(.42 if kind == 'water' else .6), .1)
            for p in polygons(g):
                if p.area < threshold or (kind != 'water' and 2*p.area/p.length < 1.5):
                    continue
                a = dict(kind=kind, outline=coords(p.exterior.coords))
                holes = [coords(r.coords) for r in p.interiors if Polygon(r).area > 12]
                if holes:
                    a['holes'] = holes
                result.append(a)
    return result


def build(key, snapshot):
    osm = load_osm(key)
    data = info(key)
    r = data['radius']
    factor = 6378137 * math.cos(math.radians(data['lat']))
    y0 = math.asinh(math.tan(math.radians(data['lat'])))

    def project(way):
        return [(factor * math.radians(pt['lon'] - data['lon']),
                 factor * (y0 - math.asinh(math.tan(math.radians(pt['lat'])))))
                for pt in way['geometry']]

    district = sh.box(-r, -r, r, r)
    elements = osm['elements'] + load_osm(key, parts=True)['elements']
    known = wikidata_heights(key, elements)
    for e in elements:
        t = e['tags']
        if 'building' in t and t.get('wikidata') in known and 'height' not in t:
            t['wiki_height'] = known[t['wikidata']]
    structures = buildings(elements, project, district, key)
    streets = roads(elements, project, district)
    if key == 'evanston':
        from municipal import survey
        if not (CACHE / 'evanston-municipal.json').exists():
            subprocess.run(['node','tools/geo/evanston.mjs'], cwd=ROOT, check=True)
        structures = survey(structures, streets, district, project)
    patches = areas(key, district, structures, streets)
    print(key, len(streets), 'roads', sum(bool(s.get('bridge')) for s in streets), 'bridges',
          'areas', dict(Counter(a['kind'] for a in patches)), flush=True)
    extra = ' + DataSF' if key == 'sf' else ' + City of Evanston Open Data' if key == 'evanston' else ''
    data.update(attribution=CREDIT, source=f"OpenStreetMap via Overpass {osm['osm3s']['timestamp_osm_base']} + OpenFreeMap {snapshot} + Wikidata{extra} · https://opendatacommons.org/licenses/odbl/1-0/",
                buildings=[b for _, b in structures], roads=streets, areas=patches)
    PUBLIC.mkdir(parents=True, exist_ok=True)
    path = PUBLIC / f'{key}.json'
    path.with_suffix('.tmp').write_text(json.dumps(data, separators=(',', ':'), ensure_ascii=False), encoding='utf-8')
    path.with_suffix('.tmp').replace(path)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cities', nargs='*')
    parser.add_argument('--snapshot', default=SNAPSHOT, help='OpenFreeMap snapshot in planet TileJSON')
    args = parser.parse_args()
    cities = args.cities or list(CITIES)
    CACHE.mkdir(parents=True, exist_ok=True)
    subprocess.run(['node', '--import', 'tsx', 'tools/geo/cover.ts', str(CACHE), args.snapshot,
                    *[json.dumps(info(k)) for k in cities]], cwd=ROOT, check=True)
    for city in cities:
        build(city, args.snapshot)
