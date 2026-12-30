"""Uncompressed Poly Haven glTF reader. Keep actual leaf opacity, which the
JPEG-based glTF material omits but the CC0 source provides separately."""
import json
import numpy as np
from pathlib import Path
from PIL import Image
from assets import BASE

types={5120:'i1',5121:'u1',5122:'<i2',5123:'<u2',5125:'<u4',5126:'<f4'}
sizes={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}
def model(name):
    folder=BASE/name
    obj=json.loads((folder/(name+'.gltf')).read_text())
    buffers=[np.memmap(folder / b['uri'],mode='r',dtype='u1') for b in obj['buffers']]
    def read(index):
        a=obj['accessors'][index]
        view=obj['bufferViews'][a['bufferView']]
        width=sizes[a['type']]
        dtype=np.dtype(types[a['componentType']])
        step=view.get('byteStride',dtype.itemsize*width)
        pos=view.get('byteOffset',0)+a.get('byteOffset',0)
        return np.ndarray((a['count'],width),dtype,buffer=buffers[view['buffer']],offset=pos,strides=(step,dtype.itemsize))
    def path(index):
        return folder/obj['images'][obj['textures'][index]['source']]['uri']
    def data(mesh):
        for p in obj['meshes'][mesh]['primitives']:
            a=p['attributes']
            m=obj['materials'][p['material']]
            texture=path(m['pbrMetallicRoughness']['baseColorTexture']['index'])
            alpha=texture.with_name(texture.name.replace('_diff_', '_alpha_').replace('.jpg','.png'))
            yield dict(position=read(a['POSITION']),normal=read(a['NORMAL']),uv=read(a['TEXCOORD_0']),
                faces=read(p['indices']).reshape(-1,3),name=m['name'],color=texture,
                normalmap=path(m['normalTexture']['index']) if 'normalTexture' in m else None,
                alpha=alpha if alpha.exists() else None)
    return [(node,list(data(node['mesh']))) for node in obj['nodes'] if 'mesh' in node]

def material(source):
    color=Image.open(source['color']).convert('RGBA')
    if source['alpha']:
        color.putalpha(Image.open(source['alpha']).convert('L'))
    return color
