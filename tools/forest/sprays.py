"""Band-limited microstructure from high-resolution renders of the same canopy.
Pack local leaf response, transmittance and scatter for profiles under 1 pixel.
"""
from pathlib import Path
from studio import Studio
import numpy as np
import cv2
from PIL import Image

S=1024
def main():
    scene=Studio(1,48,3584,2048)
    y,x=np.mgrid[0:S,0:S].astype('f4')
    q=np.zeros((S,S,3),'f4')
    w=np.zeros((S,S,1),'f4')
    for i in range(5):
        c,n=scene.frame(i*1.17,.55+.22*i)
        best=0
        for z in range(450,2050,200):
            for j in range(520,2100,200):
                nLeaves=c[z:z+S,j:j+S,3].mean()
                if nLeaves>best:best,start=nLeaves,(z,j)
        z,j=start
        mask=c[z:z+S,j:j+S,3]
        pigment=c[z:z+S,j:j+S,1]
        phase=n[z:z+S,j:j+S,0]*.6+n[z:z+S,j:j+S,1]*.84
        intensity=pigment*(.53+.93*np.maximum(.0,phase))+.051*mask
        soft=lambda im,r:cv2.GaussianBlur(im,(0,0),r)
        rel=intensity/(.12+soft(intensity,13.))
        scatter=np.clip(.55+.52*(phase-soft(phase,11)),.02,1)
        t=np.stack([.048+rel*.565,mask,scatter],axis=-1)
        fade=(np.minimum(1.,np.minimum(x,S-1-x)/93)*np.minimum(1.,np.minimum(y,S-1-y)/93))[:,:,None]
        weight=np.roll(fade,(i*S//3,i*S//2),axis=(0,1))
        a=np.roll(t,(i*S//3,i*S//2),axis=(0,1))
        q+=a*weight*(1.-w)
        w+=weight*(1.-w)
        print(i,best)
    q/=np.maximum(w,.04)
    px=np.uint8(np.clip(q,0,1)*255)
    print('mean',np.mean(px,axis=(0,1)),'dev',np.std(px,axis=(0,1)))
    Image.fromarray(px).save('public/forest/sprays.webp',quality=91,method=5)
if __name__=='__main__':main()
