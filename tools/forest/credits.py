"""Credit the exact models and surfaces used by the game's forest baker."""
from assets import fetch,BASE,NAMES
from surface import TILES
from bark import TILES as BARK
from pathlib import Path
import json

def sources(path,kind):
    fetch((path,'https://api.polyhaven.com/assets?type='+kind,0))
    return json.loads(path.read_text('utf-8'))

if __name__=='__main__':
    models=sources(BASE/'ph.json','models')
    textures=sources(BASE/'surfaces.json','textures')
    lines=['TREE CANOPIES AND THE LAKEFRONT TRAIL',
           'Models and material scans from Poly Haven, released under CC0 1.0.',
           'https://polyhaven.com/license',
           'https://creativecommons.org/publicdomain/zero/1.0/',
           'The game adapts the source geometry, textures and leaf silhouettes for real-time WebGL.',
           'The trail and woodland are fictional landscaping on a mapped park site.']
    for title,keys,source in [('Vegetation, timber and stones',NAMES,models),('Ground and bark',TILES+BARK,textures)]:
        lines.extend(['',title])
        for key in keys:
            item=source[key]
            names=', '.join(item['authors'].keys())
            lines.append(f"{item['name']} by {names}. https://polyhaven.com/a/{key}")
    Path('docs/credits-forest.txt').write_text('\n'.join(lines)+'\n','utf-8')
