"""Measure temporal outliers in captured game footage. No image processing in game."""
from pathlib import Path
import sys, json, cv2, numpy as np
src=Path(sys.argv[1])
video=cv2.VideoCapture(str(src))
width,height=768,432
xy=np.stack(np.meshgrid(np.arange(width),np.arange(height)),axis=-1).astype(np.float32)
last=None
samples=[]
index=0
while True:
    ok,canvas=video.read()
    if not ok:
        break
    gray=cv2.cvtColor(cv2.resize(canvas,(width,height),interpolation=cv2.INTER_AREA),cv2.COLOR_BGR2GRAY)
    if last is not None:
        flow=cv2.calcOpticalFlowFarneback(gray,last,None,.5,3,17,3,5,1.15,0)
        pred=cv2.remap(last,xy+flow,None,cv2.INTER_LINEAR,borderMode=cv2.BORDER_REPLICATE)
        diff=cv2.absdiff(gray,pred)
        diff[:5]=0;diff[-5:]=0;diff[:,:9]=0;diff[:,-9:]=0
        blocks=diff.reshape(18,24,32,24).mean(axis=(1,3))
        yy,xx=np.unravel_index(blocks.argmax(),blocks.shape)
        samples.append(dict(frame=index,delta=round(float(diff.mean()),3),peak=round(float(blocks.max()),3),
                     flow=round(float(np.linalg.norm(flow,axis=-1).mean()),3),tile=[int(xx*24+12),int(yy*24+12)]))
    index+=1
    last=gray
src.with_suffix('.motion.json').write_text(json.dumps(samples))
for k in ['delta','peak','flow']:
    print(k,np.percentile([a[k] for a in samples],[5,50,95,100]).round(2),
          [(a['frame'],a[k],a['tile']) for a in sorted(samples,key=lambda a:a[k],reverse=True)[:6]])
