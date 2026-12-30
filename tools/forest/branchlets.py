"""Bake a progressively sampled crown for the approach to a tree.
All growth tips and their ambient cones come from a triangle of the source
model. The shader can use a prefix of a cloud as the tree shrinks on screen.
"""
from pathlib import Path
import numpy as np
import scipy.ndimage as nd
import cv2
from PIL import Image
from studio import Studio,SPECS,transform
from mesh import model,material
from assets import BASE

OUT=Path('public/forest')
TOTAL=6144
def points(tree,s):
    src,forms=SPECS[tree]
    leaf=next(p for p in model(src)[0][1] if p['alpha'])
    rng=np.random.default_rng(tree*31743+9879)
    # Pick a representative sample of actual projected leaf area.
    pts=transform(src,leaf['position'])[:,:3].copy()
    tri=pts[leaf['faces'][::3]]
    centers=tri.mean(axis=1)
    area=np.linalg.norm(np.cross(tri[:,1]-tri[:,0],tri[:,2]-tri[:,0]),axis=1)
    ids=rng.choice(len(tri),size=184000,replace=True,p=area/area.sum())
    allpts=centers[ids]
    for i,(angle,spread,scale,lean) in enumerate(forms):
        co,si=np.cos(angle),np.sin(angle)
        q=allpts[i::len(forms)]
        h=q[:,1]+.5
        t=np.clip((h-.024)/(.44-.024),0,1)
        bend=t*t*(3-2*t)
        x,z=q[:,0].copy(),q[:,2].copy()
        q[:,0]=(co*x+si*z)*spread+lean*bend
        q[:,1]=h*scale-.5
        q[:,2]=(co*z-si*x)*spread+lean*.37*bend
    # Find the open sky and self-occlusion of the terminal clusters. Use
    # soft penetration through outer leaves for the first 20 cm of wood.
    count=len(allpts)
    bent=np.zeros_like(allpts)
    sky=np.zeros(count,'f4')
    shadow=np.frombuffer(s.light.read(alignment=1),dtype=np.float16).reshape(s.views,s.d,s.d).astype('f4')
    for j,mat in enumerate(s.mats):
        d=allpts@mat
        uv=np.clip(np.int32((d[:,:2]*.8+.5)*s.d),0,s.d-1)
        dist=.5-d[:,2]*.8-shadow[j,uv[:,1],uv[:,0]]
        light=np.exp(-32*np.maximum(0,dist-.002))
        bent+=light[:,None]*mat[:,2]
        sky+=light
    sky/=s.views
    bent=bent/np.maximum(.001,np.linalg.norm(bent,axis=1))[:,None]
    # Use a staggered 3D grid for nearly uniform angular spacing, keeping
    # several samples from the busier branch tips. Include some inner twigs.
    order=rng.exponential(size=count)/np.maximum(.002,sky+.014)**1.27
    queue=np.argsort(order)
    keep=[]
    chosen=np.zeros(count,bool)
    for side,target in [(18,480),(26,1360),(36,3080),(54,TOTAL),(91,TOTAL)]:
        slot=np.int32(np.floor((allpts[queue]+.688)*side))
        k=slot[:,0]+slot[:,1]*256+slot[:,2]*65536
        idx=np.unique(k,return_index=True)[1]
        idx=np.sort(idx)
        batch=queue[idx]
        batch=batch[~chosen[batch]][:target-len(keep)]
        chosen[batch]=True
        keep.extend(batch)
        print(side,target,len(keep),end=' ')
    print(np.round(np.percentile(sky[keep],[0,20,50,80,100]),2),flush=True)
    assert len(keep)==TOTAL
    records=np.zeros((TOTAL,12),'u1')
    records[:,:6]=np.round(allpts[keep]*50000.).astype('<i2').view(np.uint8)
    records[:,6:9]=np.uint8(np.clip(bent[keep]*127.+128.,0,255))
    records[:,9]=np.uint8(np.clip(sky[keep]*390.,0,255))
    records[:,10:]=rng.integers(0,256,(TOTAL,2))
    return records

def twigs():
    part=next(p for p in model('island_tree_01')[0][1] if p['alpha'])
    tex=np.array(material(part))
    labels,n=nd.label(tex[:,:,3]>78)
    leaves=[]
    for label,bounds in enumerate(nd.find_objects(labels)):
        if (labels[bounds]==label+1).sum()<18000:continue
        q=tex[bounds].copy()
        q[:,:,3]*=np.uint8(labels[bounds]==label+1)
        leaves.append(q)
    print('source oak leaves',len(leaves),flush=True)
    rng=np.random.default_rng(5312104)
    s=512
    sheet=Image.new('RGBA',(s*4,s*4))
    for j in range(16):
        dst=np.zeros((s,s,4),'u1')
        painted=[]
        def drawstem(a,b,w):
            cv2.line(dst,tuple(np.int32(a)),tuple(np.int32(b)),(76,57,38,255),int(round(w)),cv2.LINE_AA)
        def bud(root,direction,span):
            L=leaves[rng.integers(len(leaves))]
            w,h=L.shape[1],L.shape[0]
            c,f=np.cos(direction),np.sin(direction)
            axis=np.array([c,f])
            side=np.array([-f,c])
            tilt=rng.uniform(-.96,.96)
            width=span*(w/h)*(.92-.46*abs(tilt))
            tip=root+axis*span
            # Keep tips inside the border so bilinear mips see the surrounding air.
            if np.any(tip<18) or np.any(tip>s-18):return
            dstP=np.float32([root-side*width*.5,root+side*width*.5,tip-side*width*.5])
            srcP=np.float32([[0,h],[w,h],[0,0]])
            tone=np.float32(rng.uniform(.89,1.23)*(1.+.31*tilt))
            c=L.copy()
            c[:,:,:3]=np.uint8(np.clip(L[:,:,:3].astype('f4')*tone*np.float32([.88,1.32,.91]),0.,255.))
            painted.append((rng.uniform(-.56,.56)+tilt,c,cv2.getAffineTransform(srcP,dstP)))
        for stem in range(3 if j%3 else 4):
            angle=-np.pi*.5+((stem%3)-1)*rng.uniform(.57,1.06)
            if stem==3:angle=rng.uniform(-2.32,-.76)
            a=np.array([s*rng.uniform(.45,.55),s*rng.uniform(.69,.835)])
            n=rng.integers(4,7) if j<12 else rng.integers(6,9)
            for k in range(n):
                angle+=rng.uniform(-.24,.24)
                b=a+np.array([np.cos(angle),np.sin(angle)])*rng.uniform(29,53)
                drawstem(a,b,1.+3.*(1.-k/n))
                if k:
                    for side in (-1,1):
                        if rng.random()<.27:continue
                        bud(b,angle+rng.uniform(.58,1.48)*side,rng.uniform(76,149))
                a=b
            bud(a,angle,rng.uniform(74,112))
        for _,source,mat in sorted(painted,key=lambda t:t[0]):
            leaf=cv2.warpAffine(source,mat,(s,s))
            mask=leaf[:,:,3]>72
            dst[mask]=leaf[mask]
        # Dilated colour surrounding the cutout stabilises tiny terminal leaves.
        mask=dst[:,:,3]<64
        dist,labels=cv2.distanceTransformWithLabels(np.uint8(mask),cv2.DIST_L2,3,labelType=cv2.DIST_LABEL_PIXEL)
        dst[:,:,:3]=dst[~mask,:3][labels-1]
        dst[dist>21,:3]=[86,108,49]
        sheet.paste(Image.fromarray(dst),((j%4)*s,(j//4)*s))
    sheet=sheet.resize((1024,1024),Image.Resampling.LANCZOS)
    sheet.save(OUT/'branchlets.webp',quality=93,method=5,exact=True)
    p=Image.new('RGB',(1024,1024),(155,171,193))
    p.paste(sheet,(0,0),sheet)
    p.save(BASE/'branchlets.jpg',quality=96)
if __name__=='__main__':
    import sys
    if len(sys.argv)==1 or sys.argv[1]=='twigs':twigs()
    if len(sys.argv)==1 or sys.argv[1]=='samples':
        records=[]
        for tree in range(6):
            s=Studio(tree,36,32,1024)
            s.bake()
            records.append(points(tree,s))
            del s
        np.stack(records).tofile(OUT/'branchlets.bin')
