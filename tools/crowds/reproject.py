"""Serve the two mesh resolutions from one padded UV layout. Offline only."""
import os, sys
os.environ['OPENBLAS_NUM_THREADS']='1'
os.environ['OMP_NUM_THREADS']='1'
import xatlas
import numpy as np
from scipy.spatial import cKDTree
from scipy.ndimage import distance_transform_edt
from numba import njit
import cv2

cv2.setNumThreads(1)
path=sys.argv[1]
size=1152
read=lambda key,dtype,n:np.fromfile(path+key,dtype=dtype).reshape(-1,n)
points=read('POSITION','<f4',3)
normals=read('NORMAL','<f4',3)
uv=read('TEXCOORD_0','<f4',2)
tri=read('index','<u4',3)
verts, indices=np.unique(read('coarse','<u4',3),return_inverse=True)
indices=indices.reshape(-1,3).astype(np.uint32)
atlas=xatlas.Atlas()
atlas.add_mesh(points[verts],indices)
po=xatlas.PackOptions()
po.padding=8
po.resolution=size
co=xatlas.ChartOptions()
co.max_iterations=2
co.max_cost=2.8
atlas.generate(co,po)
mapped,faces,coords=atlas[0]
assert atlas.atlas_count==1
mapped=verts[mapped]
print('  charts',atlas.chart_count,atlas.width,atlas.height,'=>',size,'coverage',round(atlas.utilization,3))
coords.astype('<f4').tofile(path+'newUV')
faces.astype('<u4').tofile(path+'newIndex')
mapped.astype('<u4').tofile(path+'newMap')

@njit(cache=True)
def raster(size,faces,uv):
 result=np.zeros((size,size,3),np.float32)
 for i in range(len(faces)):
  p,q,r=faces[i]
  ax,ay=uv[p]
  bx,by=uv[q]
  cx,cy=uv[r]
  den=(bx-ax)*(cy-ay)-(by-ay)*(cx-ax)
  if abs(den)<1e-8:continue
  for y in range(max(0,int(min(ay,by,cy))),min(size,int(max(ay,by,cy))+1)):
   for x in range(max(0,int(min(ax,bx,cx))),min(size,int(max(ax,bx,cx))+1)):
    a=((x-ax)*(cy-ay)-(y-ay)*(cx-ax))/den
    b=((y-ay)*(bx-ax)-(x-ax)*(by-ay))/den
    if a>=0 and b>=0 and a+b<=1:
     result[y,x,0]=i+1
     result[y,x,1]=a
     result[y,x,2]=b
 return result

@njit(cache=True)
def project(candidates,positions,vertex_normals,tri,p,n):
 # Orthogonal projection onto the nearest surface patch with compatible
 # orientation. A face on the other side of a thin cuff is a poor sample.
 result=np.empty((len(candidates),3),np.float32)
 for i in range(len(candidates)):
  best=1.e8
  for k in range(candidates.shape[1]):
   f=candidates[i,k]
   a,b,c=tri[f]
   e0=e1=e2=h0=h1=0.
   for j in range(3):
    v=positions[b,j]-positions[a,j]
    w=positions[c,j]-positions[a,j]
    d=p[i,j]-positions[a,j]
    e0+=v*v;e1+=v*w;e2+=w*w
    h0+=d*v;h1+=d*w
   den=e0*e2-e1*e1
   if den<1.e-22:continue
   u=max(0.,(h0*e2-e1*h1)/den)
   v=max(0.,(h1*e0-e1*h0)/den)
   if u+v>1.:
    u=min(1.,max(0.,(h0-h1+e2-e1)/max(1.e-20,e0+e2-2*e1)))
    v=1.-u
   dist=0.
   dot=0.
   for j in range(3):
    d=p[i,j]-((1.-u-v)*positions[a,j]+u*positions[b,j]+v*positions[c,j])
    dist+=d*d
    dot+=n[i,j]*((1.-u-v)*vertex_normals[a,j]+u*vertex_normals[b,j]+v*vertex_normals[c,j])
   score=dist+max(0.,1-dot)*.000006
   if score<best:
    best=score
    result[i,0]=f;result[i,1]=u;result[i,2]=v
 return result

def unit(x):
 return x/np.maximum(1.e-10,np.linalg.norm(x,axis=1,keepdims=True))

def tbn(points,uv,indices,normals):
 a,b,c=indices.T
 p=points[b]-points[a]; q=points[c]-points[a]
 u=uv[b]-uv[a]; w=uv[c]-uv[a]
 sign=np.where(u[:,0]*w[:,1]<u[:,1]*w[:,0],-1.,1.).astype(np.float32)[:,None]
 tangent=(p*w[:,1:]-q*u[:,1:])*sign
 tangent=unit(tangent-normals*np.sum(tangent*normals,axis=1,keepdims=True))
 return tangent,np.cross(normals,tangent)*sign

def bary(data,idx,bc):
 return np.sum(data[idx]*bc[:,:,None],axis=1)

def weights(samples):
 return np.stack([1-samples[:,1]-samples[:,2],samples[:,1],samples[:,2]],axis=1)

def sample(tex,xy):
 return cv2.remap(tex,xy[:,0].copy()*tex.shape[1]-.5,xy[:,1].copy()*tex.shape[0]-.5,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE).reshape(-1,3)

raw=cv2.imread(path+'base.jpg')
bump=cv2.imread(path+'normal.jpg')
baked=np.zeros((size,size,3),dtype=np.uint8)
normal=np.zeros_like(baked)
samples=raster(size,faces,coords*size-.5)
mask=samples[:,:,0]>0
ys,xs=np.where(mask)
tree=cKDTree(points[tri].mean(axis=1))
for start in range(0,len(xs),20000):
 sl=slice(start,start+20000)
 x,y=xs[sl],ys[sl]
 pixel=samples[y,x]
 idx=faces[pixel[:,0].astype(int)-1]
 low=mapped[idx]
 bc=weights(pixel)
 p=bary(points,low,bc)
 n=unit(bary(normals,low,bc))
 nearest=tree.query(p,k=12,workers=1)[1]
 projected=project(nearest,points,normals,tri,p,n)
 hi=tri[projected[:,0].astype(int)]
 hi_bc=weights(projected)
 xy=bary(uv,hi,hi_bc)
 baked[y,x]=sample(raw,xy)
 # Transport the original tangent-space detail into the new UV frame.
 detail=sample(bump,xy).astype(np.float32)[:,::-1]/127.5-1
 hn=unit(bary(normals,hi,hi_bc))
 ht,hb=tbn(points,uv,hi,hn)
 source=unit(hn*detail[:,2:]+ht*detail[:,0:1]+hb*detail[:,1:2])
 t,b=tbn(points[mapped],coords,idx,n)
 tangent=np.stack([np.sum(source*axis,axis=1) for axis in [n,b,t]],axis=1)
 normal[y,x]=np.clip((tangent+1)*127.5,0,255)
# Extend colour through chart gutters so mipmaps never sample empty black.
iy,ix=distance_transform_edt(~mask,return_distances=False,return_indices=True)
cv2.imwrite(path+'base.png',baked[iy,ix])
cv2.imwrite(path+'normal.png',normal[iy,ix])
