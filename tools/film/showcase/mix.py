"""48k stereo sound edit. Each frame maps to 1600 source samples.
The score is the original, complete instrumental. Field recordings and synthesis
come from the same CC0 effects library and foley as the playable build."""
from pathlib import Path
from functools import lru_cache
import subprocess, json, re, hashlib, math
import numpy as np
from scipy import signal,ndimage
import soundfile as sf

root=Path('artifacts/film/earth-showcase')
sr=48000
spf=sr//30
N=1350*spf
def amp(d):return np.power(10,d/20)
def interp(items):
    return np.interp(np.arange(N)/spf,*zip(*items))[:,None]
def cut(y,hp=0,lp=0):
    if hp: y=signal.sosfilt(signal.butter(2,hp,btype='highpass',fs=sr,output='sos'),y,axis=0)
    if lp: y=signal.sosfilt(signal.butter(2,lp,btype='lowpass',fs=sr,output='sos'),y,axis=0)
    return y
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
music,=list((root/'score').glob('*.wav'))
y,s=sf.read(music,always_2d=True)
assert s==sr and y.shape==(N,2)
# Preserve the rests and the last ringing note. Give the opening some presence
# on phone speakers. Leave space for iron, glass and water after the first hit.
score_gain=[(0,5),(83,4),(117,1.8),(250,1.35),(459,1.85),(497,.8),(529,.4),
            (585,0),(599,-2.5),(608,-2.7),(648,-.75),(712,-.45),(724,-1.5),
            (780,-.45),(883,-.9),(939,.2),(972,-.85),(1060,-.3),(1110,-1.25),
            (1130,-.66),(1154,-2.15),(1190,-1.1),(1258,-.65),(1264,0),(1295,1.8),(1350,2)]
score=y*amp(interp(score_gain))
effects=np.zeros_like(score)
halls=np.zeros_like(score)
cues=[]
sources={}
@lru_cache(maxsize=None)
def read(key):
    p=Path('artifacts/film/foley',key[1:]+'.wav') if key[0]=='@' else Path('public/audio',key+'.mp3')
    src,rate=sf.read(p,always_2d=True)
    sources[key]={'path':p.as_posix(),'sha256':sha(p)}
    if rate!=sr:
        q=math.gcd(sr,rate)
        src=signal.resample_poly(src,sr//q,rate//q,axis=0)
    return src
def sound(key,f,n,db,offset=0,a=.045,r=7,pan=0,hp=0,lp=0,rev=False,speed=1,space=.14):
    source=read(key)
    if rev:source=source[::-1]
    begin=round(sr*offset)
    n=min(round(n*spf),int((len(source)-begin)/speed))
    start=round(f*spf)
    assert begin>=0 and n>0 and start>=0,(key,f,n)
    n=min(n,N-start)
    if speed==1:clip=source[begin:begin+n].copy()
    else:
        clock=np.arange(n)*speed+begin
        clip=np.stack([np.interp(clock,np.arange(len(col)),col) for col in source.T],axis=1)
    clip=cut(clip,hp,lp)
    samples=np.arange(n)
    atk=np.clip(samples/max(1,round(spf*a)),0,1)
    rel=np.clip((n-1-samples)/max(1,round(spf*r)),0,1)
    gain=amp(db)*np.sin(np.pi*.5*atk)**2*np.sin(np.pi*.5*rel)**2
    if isinstance(pan,tuple):pos=np.linspace(pan[0],pan[1],n)
    else:pos=np.full(n,pan)
    p=np.stack([np.sqrt(1-pos),np.sqrt(1+pos)],axis=1)
    clip=clip*gain[:,None]*p
    effects[start:start+n]+=clip
    halls[start:start+n]+=clip*space
    cues.append(dict(key=key,frame=f,duration=n/spf,db=db,offset=offset,attack=a,release=r,
                     pan=pan,hp=hp,lp=lp,rev=rev,speed=speed,space=space))
# Orbit and the plunge through the cloud deck.
sound('@air',32,92,-14,.21,38,24,(-.16,.16),lp=2600,space=0)
sound('gust',71,88,-11,10.8,47,30,hp=76,lp=8800)
sound('@fly',103,21,-4,0,2,5,(.39,-.18),speed=.87)
sound('@sub',118.8,36,-10,0,.3,21,lp=115)
sound('traffic',117,95,-13,1.8,18,20,(-.14,.15),hp=112,lp=3600)
# Air through the canopy, harbour, street and night river. Bridge the hard cuts with J-cuts.
sound('gust',168,81,-13,3.37,26,15,(.2,-.09),hp=360,lp=10100)
sound('surf',225,89,-11,4.09,22,27,(.12,-.07),hp=85,lp=5400)
sound('gust',285,109,-15,8.7,28,32,hp=140)
sound('traffic',305,152,-15.7,7.86,23,32,(-.22,.09),hp=138,lp=2600)
sound('gust',420,138,-15.4,4.8,28,34,hp=103,lp=6600)
sound('surf',464,107,-13,6.83,23,27,hp=144,lp=4300)
# Cut away the room before the projectile reaches the foreground.
sound('howl',494,66,-19,3.12,42,18,hp=64,lp=1040)
sound('@air',583,18,-2,.99,13,3,(-.47,0),lp=6500)
sound('@fly',584.9,18,2,0,.2,4,(-.48,-.06),speed=1.06)
# Tower Bridge. The first emission is at 599. Delay the boom by one frame.
sound('blast',599.85,106,-1,0,.02,32,-.07,space=.25)
sound('boom',601.4,96,-3.8,0,.2,30,-.02,lp=5400,speed=.93)
sound('@sub',600.1,37,-3.2,0,.06,12)
sound('crack',603.4,58,-4.7,0,.03,22,-.19,hp=243)
sound('inferno',607,62,-9,6.4,9,22,(-.15,.08),hp=92,lp=7700)
sound('steel3',618,81,-4.5,.28,8,19,(-.21,.05),hp=82)
sound('slab2',631,33,-4.9,0,.05,9,.12,hp=150)
sound('glass',641,50,-4,0,.05,18,.33,hp=415,space=.25)
sound('stones2',649,39,-5.4,.07,2,12,.25)
sound('wall',653,51,-3.4,.15,2,21,.06,lp=4600)
sound('@main',657,33,-7.6,.21,3,13,.08,hp=226)
sound('surf',647,58,1.8,3.55,19,20,hp=90)
# Antenna strike and travelling surge
sound('gust',676,46,-9,10.77,10,15,lp=4700)
for f,g in [(691,0),(699,-5),(712,-4)]:sound('@snap',f,10,g-3,pan=.02,space=.26)
sound('clap',692.4,94,.1,0,.04,24,.07,space=.29)
sound('distant',708,61,-5,0,.4,17,-.21)
sound('roll',708,131,-4.5,.74,22,28,lp=3100)
sound('surf',712,110,2,1.68,19,21,(.05,.24),hp=52)
sound('gust',712,103,-5,4.28,35,26,(-.25,.15),hp=86,lp=6300)
sound('boom',757,64,-5,.21,8,21,.02,lp=1000)
sound('@main',772,49,-6.7,.14,5,21,.08,hp=174)
sound('surf',767,64,-1.6,5.68,19,18,(-.31,.07),hp=190)
# Twin towers: groan, individual connections snapping, then the ground impact.
sound('roll',797,142,-3.7,2.4,23,42,lp=2410)
sound('steel3',802,102,-4,.18,20,27,(.03,-.19))
sound('siren',812,84,-15,.41,16,25,.28,hp=600,lp=1600)
for j,f in enumerate([814,826,842,868,886]):
    sound('slab'+str(1+j%4),f,29,-5+j*.35,0,.04,10,.25*(-1)**j)
    sound('stones'+str(4-j%4),f+3.2,39,-6.4,0,.16,16,-.31*(-1)**j,hp=126)
sound('steel1',837,31,-7,pan=.36)
sound('glass',852,53,-5.8,0,.2,21,-.25,hp=250)
sound('wall',866,56,-2.8,.12,4,23,.04,speed=.84)
sound('@sub',874,29,-5.5,0,.3,13)
# A rotating gust, the cutting beam, then reversed suction into the singularity.
sound('howl',888,85,-4,5.8,21,14,(-.31,.32),hp=80)
sound('gust',892,78,-3.5,11.8,16,25,(.31,-.26),lp=6100)
sound('stones4',923,48,-3,.16,5,20,(.49,-.29))
sound('@fly',944,16,-6,0,0,5,(-.49,.53))
sound('@beam',966,60,-4,0,1,9,(.08,-.19))
sound('@shear',968,59,-4,0,5,14,(-.13,.24))
sound('inferno',972,52,-13,3.82,9,23,lp=3600)
for f in [967,980,1000]:
    sound('@snap',f,11,-8,hp=390,pan=-.07)
    sound('slab'+str(1+f%4),f+1,29,-6.4,pan=.18)
sound('@air',1006,115,-5.7,.09,26,13,(.16,-.1),speed=.79)
sound('steel2',1022,76,-6,.12,17,24,(-.3,.07),hp=80,rev=True,speed=.68)
sound('stones3',1039,49,-6.7,0,6,14,(-.32,.31),speed=.88)
sound('wall',1053,59,-5.4,.43,12,13,(.28,-.24),rev=True)
sound('blast',1040,72,-3.6,2.1,12,3,.04,lp=3500,rev=True)
sound('@shock',1110.2,43,1.4,0,.03,21,space=.32)
sound('@sub',1110,34,-5,0,0,14)
sound('glass',1111,36,-4.6,.04,.04,16,.21,hp=320)
# Last blast under the tall spire. A sharp cut back into the vacuum on the final bell.
sound('gust',1133,61,-8,10.8,15,24,hp=85)
sound('blast',1147,107,-1.1,0,.02,27,.03,speed=.83,space=.25)
sound('@sub',1148,40,-2.7,0,.2,15,speed=.86)
sound('boom',1149,115,-2.8,0,.05,31,-.08,lp=2100,speed=.82)
sound('crack',1154,64,-3.2,0,.07,27,.26,hp=131)
sound('wall',1163,81,-6.2,.04,6,22,(-.25,.4),speed=.87)
sound('roll',1169,94,-2.7,3.2,12,14,lp=2200)
sound('inferno',1175,86,-8.3,5.1,21,18,hp=140,lp=4900)
sound('steel2',1180,64,-5.6,.16,15,19,-.22,speed=.75)
sound('distant',1204,58,-4.7,0,.1,15,.11,lp=2100)
sound('gust',1218,45,-5.8,13.9,25,6,(.08,-.21),hp=160)
sound('@air',1232,30,-10,.94,11,4,lp=5100)
# Unequal early reflections in each channel keep the score clear at centre.
echoes=np.zeros_like(halls)
for i,(delay,vol) in enumerate([(61,.69),(93,.53),(148,.44),(175,.37),(227,.3),(382,.2),(417,.14)]):
    d=int(sr*delay*.001)
    echoes[d:,i%2]+=halls[:-d,(i+1)%2]*vol
effects+=cut(echoes,175,5900)
effects*=np.clip(interp([(0,1),(1259,1),(1263,0),(1350,0)]),0,1)
effects=cut(effects,29,16100)
# Short linked look-ahead limiter, with independent loudness and peak measurement.
def limit(mix,g):
    peak=np.max(np.abs(mix),axis=1)*g
    ahead=ndimage.maximum_filter1d(peak,1081,origin=-120)
    env=np.minimum(.786/np.maximum(.00001,ahead),1.)
    env=ndimage.uniform_filter1d(env,415)
    return mix*g*env[:,None],env
def stats(p):
    r=subprocess.run(['ffmpeg','-hide_banner','-i',str(p),'-vn','-af','ebur128=peak=true:framelog=verbose','-f','null','-'],capture_output=True,text=True,errors='replace',check=True)
    tail=r.stderr.split('Summary:')[-1]
    return {k:float(re.search(rf'\b{k}:\s*([-\d.]+)',tail).group(1)) for k in ('I','LRA','Peak')}
mix=score+effects
mix*=np.clip(interp([(0,0),(.34,1),(1349.47,1),(1350,0)]),0,1)
out=root/'mix.wav'
g=2.4
for i in range(4):
    master,env=limit(mix,amp(g))
    sf.write(out,master,sr,subtype='PCM_24')
    m=stats(out)
    if abs(m['I']+14.4)<.16:break
    g-=m['I']+14.4
assert m['Peak']<=-1.25 and -14.75<=m['I']<=-14.05,m
report={'rate':sr,'samples':len(master),'music':sha(music),'effects':sources,'db':g,'peakReduction':round(20*np.log10(env.min()),2),'limiterTime':float((env<.999).mean()),'measure':m,'mix':sha(out),'cues':cues}
(root/'sound-edit.json').write_text(json.dumps(report,indent=2))
print('Mix:',m,'dB of gain',round(g,2),'cues',len(cues),'max reduction',report['peakReduction'],'limiter active %',round(report['limiterTime']*100,3))
for start,end in [(0,4),(4,8),(8,18),(18,19.5),(19.5,20),(20,23),(23,27),(27,30),(30,34),(34,38),(38,42),(42,45)]:
    r=slice(round(start*sr),round(end*sr))
    print(f'{start:4} - {end:4}',{k:round(10*np.log10((sig[r]**2).mean()),1) for k,sig in [('music',score),('fx',effects),('master',master)]})
