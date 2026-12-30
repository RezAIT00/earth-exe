"""Combine water layers with per-tile precedence for the detailed shoreline."""
import json
from pathlib import Path
import shapely as sh
from groups import ROOT, CACHE, components

EDGE=8200


def water(city):
    wet=sh.Polygon()
    for tile in json.loads((CACHE/f'{city}-water.json').read_bytes()):
        crop=sh.box(*tile['rect'])
        def layer(name):
            features=[sh.Polygon(r[0],r[1:]).buffer(0) for r in tile[name]]
            return sh.union_all(features).intersection(crop)
        detailed=layer('water').difference(layer('piers'))
        wet=wet.difference(crop).union(detailed)
    # Dissolve hairline tile boundaries, while preserving real narrow canals.
    wet=wet.buffer(.33,join_style='mitre').buffer(-.33,join_style='mitre')
    return wet.intersection(sh.box(-EDGE,-EDGE,EDGE,EDGE))

