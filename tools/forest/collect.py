"""Assemble small atlases and transfer the original glTFs to the mesh reducer.
Trees share the studio's 3D coordinates, including root and limb correction.
"""
from pathlib import Path
import json, subprocess
import numpy as np
from PIL import Image
from assets import BASE,NAMES
from mesh import model,material
from studio import transform
from surface import OUT
C=(BASE/'bundle')
C.mkdir(exist_ok=True)

# Entries are (tile, source, node number, target triangle count and name).
LIB=[
 (0,'fern_02',[(0,1656,'fern'),(1,684,'bracken'),(2,285,'filix')]),
 (1,'grass_medium_01',[(3,220,'tuft'),(0,375,'long'),(4,144,'herb')]),
 (2,'grass_medium_02',[(0,298,'rush'),(2,422,'straw')]),
 (3,'flower_gazania',[(0,258,'daisy'),(2,342,'buds')]),
 (4,'dandelion_01',[(2,744,'crown'),(3,514,'dandelion')]),
 (5,'rock_moss_set_01',[(0,1904,'stone'),(2,777,'shale'),(4,1320,'boulder')]),
 (6,'rock_moss_set_02',[(0,443,'rock'),(1,664,'ledge')]),
 (7,'tree_stump_02',[(0,3670,'stump')]),
 (8,'dead_tree_trunk',[(0,4730,'log')]),
 (9,'pine_roots',[(0,2350,'root')]),
 (10,'shrub_04',[(0,722,'sprig')]),
 (11,'moss_01',[(2,20,'lichen')]),
 (12,'shrub_03',[(0,658,'broadleaf'),(2,298,'sorrel')]),
 (13,'nettle_plant',[(4,811,'nettle')]),
 (14,'flower_ursinia',[(2,1446,'sunburst'),(3,806,'ray')]),
 (15,'shrub_02',[(0,1523,'bush'),(1,630,'scrub')])
]

def export():
    entries=[]
    library={}
    def store(tile,name,mesh,vertex,normal,count,scale=1):
        faces=mesh['faces']
        uv=mesh['uv']
        # Keep outliers in the jacaranda's tiled timber from tearing the atlas.
        if uv.min()<-.01 or uv.max()>1.01:
            uv=np.clip(uv%1.,0,1)
        verts=np.concatenate([vertex*scale,normal,uv],axis=1).astype('<f4')
        verts.tofile(C/(name+'.v'))
        np.asarray(faces,dtype='<u4').tofile(C/(name+'.i'))
        entries.append(dict(tile=tile,name=name,target=count))
        if tile not in library:library[tile]=mesh  # The shared bark shader supplies timber textures.
    for tile,source,meshes in LIB:
        selected=model(source)
        for index,count,name in meshes:
            node,parts=selected[index]
            item=parts[0]
            store(tile,name,item,item['position'],item['normal'],count,node.get('scale',[1.])[0])
    for k,source in enumerate(NAMES[:4]):
        multis=model(source)[0][1]
        root,limbs=sorted([p for p in multis if p['alpha'] is None],key=lambda p:len(p['faces']))
        for p,name,n,tile in [(root,'wood',13200,12+k),(limbs,'branch',7060,12+k)]:
            pos=transform(source,p['position'])[:,:3]
            for level,budget in enumerate([n,1630 if p is root else 1560]):
                store(tile,name+str(k)+'_'+str(level),p,pos,p['normal'],budget)
    (C/'manifest.json').write_text(json.dumps(entries))
    return library
def atlas(library):
    size=768
    rgb=Image.new('RGBA',(size*4,size*4))
    bump=Image.new('RGB',rgb.size)
    for tile,item in library.items():
        col=material(item)
        p=(size*(tile%4),size*(tile//4))
        im=np.array(col)
        if item['alpha']:
            print(tile,item['name'],'transparent',np.mean(im[:,:,3]<35).round(3),flush=True)
        else:print(tile,item['name'],'mean',np.round(im[:,:,:3].mean(axis=(0,1))),flush=True)
        norm=Image.open(item['normalmap']).convert('RGB') if item['normalmap'] else Image.new('RGB',col.size,(128,128,255))
        rgb.paste(col.resize((size,size),Image.Resampling.LANCZOS),p)
        bump.paste(norm.resize((size,size),Image.Resampling.LANCZOS),p)
    for tier,pixels,q in [('high',3072,89),('low',1536,88)]:
        rgb.resize((pixels,pixels),Image.Resampling.LANCZOS).save(OUT/('plants-'+tier+'.webp'),quality=q,method=5,exact=True)
        bump.resize((pixels,pixels),Image.Resampling.LANCZOS).save(OUT/('plant-normal-'+tier+'.webp'),quality=q-5,method=5)
    rgb.thumbnail((888,888))
    bg=Image.new('RGB',rgb.size,(146,160,184))
    bg.paste(rgb,(0,0),rgb)
    bg.save(C/'check.jpg',quality=95)
if __name__=='__main__':
    items=export()
    atlas(items)
    subprocess.run(['node','tools/forest/reduce.mjs'],check=True)
