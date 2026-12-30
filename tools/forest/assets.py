"""Retrieve source GLTFs for the tree studio and the lakeside understory.
All downloads stay in the build cache. Only processed derivatives ship.
"""
import json
import pathlib
import concurrent.futures
import urllib.request
import time
import sys
import shutil

BASE = pathlib.Path('artifacts/forest')
NAMES = ('jacaranda_tree', 'tree_small_02','island_tree_01','island_tree_02',
         'grass_medium_01','grass_medium_02','dandelion_01','fern_02','flower_gazania',
         'rock_moss_set_01','rock_moss_set_02','moss_01','tree_stump_02','dead_tree_trunk',
         'shrub_04','pine_roots','shrub_03','nettle_plant','flower_ursinia','shrub_02')

def fetch(job):
    path,url,length = job
    if path.exists() and (not length or path.stat().st_size==length):
        return
    path.parent.mkdir(parents=True,exist_ok=True)
    for n in range(4):
        try:
            req = urllib.request.Request(url,headers={'User-Agent':'EarthExe-art/1.0 (offline geometry preparation)'})
            tmp = path.with_suffix(path.suffix+'.part')
            with urllib.request.urlopen(req,timeout=95) as res, tmp.open('wb') as out:
                shutil.copyfileobj(res,out,1024*128)
            if length and tmp.stat().st_size!=length:
                raise IOError('wrong length')
            tmp.replace(path)
            return
        except Exception as err:
            print('Fetch',n+1,url,err, flush=True)
            if n==3: raise
            time.sleep(1.5*(n+1))

def collect(names):
    jobs=[]
    for name in names:
        path=BASE/(name+'.json')
        fetch((path,'https://api.polyhaven.com/files/'+name,0))
        listing=json.loads(path.read_text())
        for key,entry in listing.items():
            if key.lower().endswith('alpha') and entry.get('1k',{}).get('png'):
                tex=entry['1k']['png']
                jobs.append((BASE/name/'textures'/pathlib.Path(tex['url']).name,tex['url'],tex['size']))
        file=listing['gltf']['1k']['gltf']
        data=[(name+'.gltf',file),*file['include'].items()]
        for target,item in data:
            if target.startswith('textures/') and '_arm_' in target and name in NAMES[:4]:
                continue
            jobs.append((BASE/name/target,item['url'],item['size']))
    with concurrent.futures.ThreadPoolExecutor(5) as pool:
        for i,_ in enumerate(pool.map(fetch,jobs)):
            if i%10==0:print('ready',i+1,'/',len(jobs),flush=True)
    print('complete',sum(i[2] for i in jobs)//1000000,'MB')

if __name__=='__main__':collect(sys.argv[1:] or NAMES)
