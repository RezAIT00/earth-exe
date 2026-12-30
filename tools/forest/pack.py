"""Combine supersampled camera tiles into two streaming atlases per tier."""
from pathlib import Path
from PIL import Image
import numpy as np
from assets import BASE

out=Path('public/forest')
out.mkdir(parents=True,exist_ok=True)
for s,quality in [(128,'low'),(256,'high')]:
    for kind in ['color','data']:
        sheet=Image.new('RGBA',(s*16,s*15))
        for i in range(6*40):
            tile=Image.open(BASE/'final'/str(i//40)/f'{s}-{i%40}-{kind}.png').convert('RGBA')
            if kind=='data':
                # Six bits of ray depth keep the ground contact accurate to a
                # fraction of the finest footprint without storing camera noise.
                arr=np.array(tile)
                arr[:,:,3]=np.round(arr[:,:,3]/3.)*3.
                tile=Image.fromarray(arr)
            sheet.paste(tile,((i%16)*s,(i//16)*s))
        f=out/(kind+'-'+quality+'.webp')
        sheet.save(f,quality=94 if kind=='color' else 88,method=5,exact=True)
        print(str(f),f.stat().st_size,flush=True)
