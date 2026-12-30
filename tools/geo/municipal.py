"""Enrich sparse Evanston OSM blocks with City of Evanston open footprints."""
import json
from collections import Counter
from shapely import Polygon, STRtree, LineString, make_valid
from shapely.ops import unary_union
from source import CACHE


def select(g):
    if g.geom_type == 'Polygon':
        return g
    return max((p for p in g.geoms if p.geom_type == 'Polygon'), key=lambda p: p.area, default=Polygon())


def survey(structures, streets, district, project):
    path = CACHE / 'evanston-municipal.json'
    records = json.loads(path.read_bytes())
    existing = STRtree([p for p, _ in structures])
    roads = STRtree([LineString(r['path']).buffer(r['width'] * .5 + .26) for r in streets])
    new = []
    stats = Counter()
    for record in records:
        a = record['attributes']
        garage = a['FTR_CODE'] == 'Garage'
        count = a.get('STORIES') or 0
        # The garage layer often carries the parent lot's storey count.
        levels = 1 if garage else min(20, max(1, count))
        rings = record.get('geometry', {}).get('rings') or []
        if not rings:
            continue
        ring = max(rings, key=len)
        shape = select(make_valid(Polygon(project({'geometry': [{'lon': x, 'lat': y} for x, y in ring]}))))
        if shape.is_empty or shape.area < 22 or not district.covers(shape.centroid):
            continue
        prior = []
        matches = []
        for idx in existing.query(shape, predicate='intersects'):
            p, b = structures[idx]
            overlap = p.intersection(shape).area
            if overlap / min(shape.area, p.area) > .24:
                matches.append((overlap / max(shape.area, p.area), idx))
            if overlap > .1:
                prior.append(p)
        if matches:
            quality, ident = max(matches)
            p, b = structures[ident]
            stats['overlap'] += 1
            if quality >= .48 and count and 'minHeight' not in b and b.get('kind') in (None, 'garage', 'house', 'residential', 'detached', 'apartments', 'yes'):
                b['storeys'] = levels
                if garage and p.area < 143 and not b.get('kind'):
                    b['kind'] = 'garage'
                elif not b.get('kind') and not garage:
                    if levels >= 3.5:
                        b['kind'] = 'apartments'
                    elif p.area < 323:
                        b['kind'] = 'house'
                if b.get('kind') in ('house','garage','residential','detached') or abs(b['height'] - (4 + p.area**.5 * .57)) < .2:
                    b['height'] = round(min(54., 3.17 * levels + (1.74 if p.area < 315 and not garage else .95)), 1)
                stats['corrected'] += 1
            continue
        # Measure service and road clearances before simplification, to avoid
        # substituting a generic grid or covering a lane with a parcel outline.
        obstacles = [p.buffer(.18) for p in prior]
        for i in roads.query(shape, predicate='intersects'):
            obstacles.append(roads.geometries[i])
        if obstacles:
            shape = select(shape.difference(unary_union(obstacles)))
        if shape.is_empty or shape.area < 22 or 2*shape.area/shape.length < 1.65:
            continue
        shape = shape.simplify(.55, preserve_topology=True)
        # Lidar can pick up gutters, AC units, steps and exposed bay windows.
        # Retain nonrectangular plans on apartment blocks.
        area = shape.area
        kind = 'garage' if garage else 'house' if levels <= 3 and area < 335 else 'apartments'
        if kind == 'house' and shape.area / shape.minimum_rotated_rectangle.area > .67:
            shape = shape.minimum_rotated_rectangle
        h = min(57., 3.17 * levels + (1.74 if kind == 'house' else .95))
        points = [[round(x,1),round(z,1)] for x,z in list(shape.exterior.coords)[:-1]]
        footprint = Polygon(points)
        if footprint.is_empty or not footprint.is_valid:
            continue
        new.append((footprint,dict(kind=kind,height=round(h,1),outline=points,storeys=levels)))
        stats[kind] += 1
    print('Municipal reconciliation',dict(stats))
    return structures + new
