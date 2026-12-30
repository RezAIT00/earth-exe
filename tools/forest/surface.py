"""Source and pack metric soil samples for the lakefront trail. CC0 Poly Haven."""
from assets import fetch,BASE
import json,concurrent.futures
from pathlib import Path
from PIL import Image
import numpy as np

TILES=['forest_ground_04','leafy_grass','forest_leaves_03','sparse_grass']
OUT=Path('public/wood')
OUT.mkdir(parents=True,exist_ok=True)

def photos(tiles=TILES):
    jobs=[]
    for name in tiles:
        p=BASE/(name+'.json')
        fetch((p,'https://api.polyhaven.com/files/'+name,0))
        source=json.loads(p.read_text('utf-8'))
        for key in ['Diffuse','nor_gl','Displacement','AO']:
            if key not in source: continue
            entry=source[key]['1k']['jpg']
            jobs.append((BASE/name/(key+'.jpg'),entry['url'],entry['size']))
    with concurrent.futures.ThreadPoolExecutor(5) as pool:list(pool.map(fetch,jobs))
    print('files',len(jobs))

def compile(tiles=TILES,color_out='path',height_out='trail'):
    rgb=Image.new('RGB',(2048,2048))
    bump=Image.new('RGB',(2048,2048))
    for i,name in enumerate(tiles):
        def get(key):return np.float32(Image.open(BASE/name/(key+'.jpg')).convert('RGB'))/255.
        diffuse=get('Diffuse')
        if (BASE/name/'AO.jpg').exists():
            diffuse*=.48+.52*get('AO')
        normal=get('nor_gl')
        h=(get('Displacement').mean(axis=-1) if (BASE/name/'Displacement.jpg').exists() else diffuse.mean(axis=-1))
        normal[:,:,2]=.5+(h-h.mean())*.116/max(.01,h.std())
        print(name,diffuse.mean(axis=(0,1)),h.std())
        p=(1024*(i%2),1024*(i//2))
        rgb.paste(Image.fromarray(np.uint8(np.clip(diffuse,0,1)*255)),p)
        bump.paste(Image.fromarray(np.uint8(np.clip(normal,0,1)*255)),p)
    rgb.save(OUT/(color_out+'.webp'),quality=87,method=5)
    bump.save(OUT/(height_out+'.webp'),quality=82,method=5)
    rgb.resize((768,768)).save(BASE/(color_out+'_check.jpg'),quality=91)
if __name__=='__main__':
    photos()
    compile()
