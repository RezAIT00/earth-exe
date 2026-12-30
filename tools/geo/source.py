import json
import re
import time
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import urlopen, Request

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'artifacts/geo/cache'
PUBLIC = ROOT / 'public/geo'
AGENT = 'EarthExeDistrictBuilder/1.0.0 (offline map extract)'
SOURCE = 'https://overpass-api.de/api/interpreter'
CITIES = {
    'evanston': ('Evanston', 42.03520, -87.6748, 1110, '42.0241,-87.6898,42.0463,-87.6598'),
    'nyc': ('New York', 40.7095, -74.0113, 1650, '40.6930,-74.0330,40.7260,-73.9896'),
    'chicago': ('Chicago', 41.8860, -87.6260, 1700, '41.8692,-87.6486,41.9028,-87.6034'),
    'sf': ('San Francisco', 37.7925, -122.3989, 1600, '37.7766,-122.4190,37.8084,-122.3788'),
}
ROADS = ('motorway|trunk|primary|secondary|tertiary|unclassified|residential|'
         'living_street|service|pedestrian|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link')


def load_osm(key, parts=False):
    bbox = CITIES[key][-1]
    path = CACHE / (key + ('-parts.json' if parts else '-osm.json'))
    CACHE.mkdir(parents=True, exist_ok=True)
    if path.exists():
        return json.loads(path.read_bytes())
    query = (f'[out:json][timeout:65][bbox:{bbox}];(way[building];rel[building][type=multipolygon];'
             f'way["building:part"]["height"];way["highway"~"^({ROADS})$"];);out geom qt;')
    if parts:
        query = (f'[out:json][timeout:30][bbox:{bbox}];(way["building:part"][!"height"]'
                 '["building:levels"][!"building"];rel["building:part"]["type"="multipolygon"];);out geom qt;')
    url = SOURCE + '?' + urlencode({'data': query})
    req = Request(url, headers={'User-Agent': AGENT, 'Accept-Encoding': 'gzip'})
    with urlopen(req, timeout=100) as response:
        raw = response.read()
        if response.headers.get('Content-Encoding') == 'gzip':
            import gzip
            raw = gzip.decompress(raw)
    data = json.loads(raw)
    if data.get('remark') or 'elements' not in data or (not parts and not data['elements']):
        raise ValueError(data.get('remark', 'Overpass returned no elements'))
    path.write_bytes(raw)
    return data


def wikidata_heights(key, elements):
    """P2048 measured heights for buildings with OSM Wikidata links but no height."""
    path = CACHE / f'{key}-heights.json'
    if path.exists():
        return json.loads(path.read_bytes())
    ids = sorted({t['wikidata'] for e in elements for t in [e['tags']]
                  if 'building' in t and not t.get('height') and re.fullmatch(r'Q\d+', t.get('wikidata', ''))})
    heights = {}
    for start in range(0, len(ids), 45):
        time.sleep(2)
        query = dict(action='wbgetentities', ids='|'.join(ids[start:start+45]),
                     props='claims', format='json', maxlag=15)
        request = Request('https://www.wikidata.org/w/api.php?' + urlencode(query),
                          headers={'User-Agent': AGENT})
        with urlopen(request, timeout=35) as res:
            body = json.loads(res.read())
            if 'error' in body:
                raise ValueError(body['error']['info'])
            entities = body['entities']
        for item, value in entities.items():
            for claim in value.get('claims', {}).get('P2048', []):
                if claim.get('rank') == 'deprecated':
                    continue
                v = claim['mainsnak'].get('datavalue', {}).get('value', {})
                scale = {'Q11573': 1., 'Q3710': .3048}.get(v.get('unit', '').split('/')[-1])
                if scale is not None and 3 <= float(v['amount'])*scale <= 500:
                    heights[item] = round(float(v['amount'])*scale, 1)
                    if claim.get('rank') == 'preferred':
                        break
    path.write_text(json.dumps(heights, sort_keys=True), encoding='utf-8')
    return heights


def sf_lidar():
    """Public-domain DataSF roof statistics, restricted to the district plus a small buffer."""
    path = CACHE / 'sf-lidar.json'
    if not path.exists():
        query = {'$select': 'shape,hgt_median_m',
                 '$where': 'within_box(shape,37.8084,-122.4190,37.7766,-122.3788)',
                 '$limit': '14000'}
        request = Request('https://data.sf.gov/resource/ynuv-fyni.json?' + urlencode(query),
                          headers={'User-Agent': AGENT})
        with urlopen(request, timeout=75) as res:
            raw = res.read()
        if not 0 < len(json.loads(raw)) < 14000:
            raise ValueError('Truncated or missing SF roof data')
        path.write_bytes(raw)
    return json.loads(path.read_bytes())


if __name__ == '__main__':
    import sys
    for city in sys.argv[1:]:
        result = load_osm(city)
        print(city, result['osm3s']['timestamp_osm_base'], len(result['elements']), flush=True)
