"""Offline multiview forest bake for Earth.exe. Runs on a local OpenGL 4.3 GPU.
Source trees contain 1–4 million triangles per stem. Orthographic depth images
from the entire upper hemisphere integrate leaf by leaf visibility.
"""
import os, time, sys, math
from pathlib import Path
import cv2
import numpy as np
import moderngl as gl
from PIL import Image
from mesh import model,material
from assets import BASE

VERT='''
#version 430
layout(location=0) in vec3 xyz;
layout(location=1) in vec3 normal;
layout(location=2) in vec2 st;
out vec3 norm;
out vec2 tex;
uniform mat3 view;
uniform vec4 form;
uniform int style;
void main() {
  float co=cos(form.x),si=sin(form.x);
  mat2 turn=mat2(co,-si,si,co);
  vec3 p=xyz;
  float t=p.y+.5;
  float bend=smoothstep(.024,.44,t);
  p.xz=turn*p.xz*form.y;
  p.y=t*form.z-.5;
  p.xz+=vec2(form.w,form.w*.37)*bend;
  vec3 n=normal;
  n.xz=turn*n.xz;
  norm=normalize(n);
  tex=st;
  gl_Position=vec4(view*p*vec3(1.6,1.6,-1.6),1.);
}
'''
DEPTH='''
#version 430
in vec2 tex;
uniform sampler2D picture;
out float z;
void main() {
  if(texture(picture,tex).a<.45)discard;
  z=gl_FragCoord.z;
}
'''
GEOM='''
#version 430
in vec2 tex;
in vec3 norm;
uniform sampler2D picture;
uniform int style;
uniform mat3 view;
layout(location=0)out vec4 pigment;
layout(location=1)out vec4 direction;
void main() {
  vec4 t=texture(picture,tex);
  if(t.a<.41)discard;
  vec3 N=normalize(norm);
  if((view*N).z<0)N=-N;
  float green=step(1.,float(style));
  float g=dot(t.rgb,vec3(.25,.62,.13));
  // Neutralise the colour cast of the photographs in a single working space.
  vec3 leaf=vec3(.305,.416,.19)*(1.+1.48*clamp(g-.39,-.33,.38));
  leaf=mix(leaf,t.rgb*vec3(.82,1.,.79),.36);
  vec3 bark=clamp(mix(t.rgb,vec3(g*1.09,g,g*.83),.41),.079,.67);
  pigment=vec4(mix(bark,leaf,green),.5+.5*green);
  direction=vec4(N,gl_FragCoord.z);
}
'''
QUAD='''
#version 430
out vec2 st;
void main(){
  st=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(2.*st-1.,0.,1.);
}
'''
LIGHT='''
#version 430
in vec2 st;
layout(location=0)out vec4 result;
layout(location=1)out vec4 relief;
uniform mat3 view;
uniform sampler2D source;
uniform sampler2D norms;
uniform sampler2DArray light;
uniform mat3 directions[80];
uniform int count;
void main(){
  vec4 rgb=texture(source,st);
  if(rgb.a<.1){result=vec4(0);relief=vec4(0);return;}
  vec4 nd=texture(norms,st);
  vec3 p=(vec3(st-.5,.5-nd.w)*1.25)*view;
  vec3 n=normalize(nd.xyz),sun=vec3(0.);
  float leaf=step(.72,rgb.a);
  float total=0., sky=0.;
  for(int k=0;k<count;k++){
    vec3 v=directions[k]*p;
    vec3 ray=vec3(directions[k][0].z,directions[k][1].z,directions[k][2].z);
    vec2 q=v.xy*.8+.5;
    float depth=.5-v.z*.8-textureLod(light,vec3(q,k),0.).r;
    float cosA=dot(ray,n);
    float diffuse=mix(.09+.91*max(0.,cosA),.34+.53*abs(cosA)+.13*cosA,leaf);
    // Include light that passes through a few outer leaves, attenuating
    // it exponentially with distance beneath the silhouette.
    float visibility=1.-smoothstep(.00074,.0022,depth);
    visibility+=leaf*.15*(1.-visibility)*exp2(-12.*max(0.,depth));
    float w=diffuse*(.57+.74*max(.0,ray.y));
    total+=w;
    sky+=w*visibility;
    sun+=w*visibility*ray;
  }
  float occlusion=clamp(sky/max(.001,total),0.,1.);
  // The bent normal carries the direction of incoming light. A small
  // geometric term keeps fine specular response on the individual leaves.
  vec3 bent=normalize(sun/max(1.,sky)+n*(.48+.12*leaf)+vec3(0.,.14,0.));
  float diffuse=.245+1.47*pow(occlusion,.59);
  result=vec4(rgb.rgb*diffuse,1.);
  relief=vec4(bent,nd.w);
}
'''
VIEWS=[0,.35,.70,1.05,1.40]
def basis(a,e):
    co,si=math.cos(a),math.sin(a)
    ca,sa=math.cos(e),math.sin(e)
    return np.array([[co,0,-si],[-si*sa,ca,-co*sa],[si*ca,sa,co*ca]],np.float32)
def transform(name,data):
    # Centre on the root collar, then gently correct the field lean. Retain
    # asymmetrical crowns from the original trunk and leaf geometry.
    height,rx,rz,dx,dz,ex,ez={
        'jacaranda_tree':(19.45,.12,-.43,-.33,-.13,24.2,22.7),
        'tree_small_02':(4.6,.0,.0,.14,.59,3.74,4.51),
        'island_tree_01':(5.07,.04,.0,.10,-.12,5.3,5.09),
        'island_tree_02':(3.43,-.03,.0,.1,.89,4.77,5.07),
    }[name]
    arr=np.empty((len(data),8),np.float32)
    t=data[:,1]/height
    arr[:,0]=(data[:,0]-rx-dx*t*1.33)/ex
    arr[:,2]=(data[:,2]-rz-dz*t*1.33)/ez
    if name.startswith('island_tree'):
        u=np.clip((t-.155)/.40,0,1)
        narrow=.337+.663*u*u*(3.-2.*u)
        arr[:,0]*=narrow
        arr[:,2]*=narrow
        # bury the small patch of photographed soil outside the root flare
        t=t-.034*np.maximum(0,1-t*5.)
    if name=='tree_small_02':
        u=np.clip((t-.18)/.36,0,1)
        arr[:,0]*=.78+.22*u*u*(3-2*u)
        arr[:,2]*=.78+.22*u*u*(3-2*u)
    t=t+.132*np.sin(np.maximum(0,t)*math.pi) if name in ('jacaranda_tree','island_tree_01') else t
    arr[:,1]=t-.5
    limit=np.sqrt(np.maximum(.012,.603**2-arr[:,1]**2))
    horiz=np.maximum(.01,np.hypot(arr[:,0],arr[:,2]))
    scale=np.minimum(1.,limit/horiz)
    arr[:,0]*=scale
    arr[:,2]*=scale
    return arr

SPECS=[
 ('jacaranda_tree',[(0.,1.,1.,0.)]),
 ('tree_small_02',[(0.,1.,1.,0.),(2.16,1.02,.872,-.018)]),
 ('island_tree_01',[(0.,.95,1.,0.),(1.69,.87,.896,.009),(4.22,.92,.829,-.009)]),
 ('tree_small_02',[(0.,1.07,1.,0.)]),
 ('island_tree_02',[(0.,1.,.986,0.),(2.56,.93,.948,-.018),(4.1,.83,1.,.017)]),
 ('jacaranda_tree',[(0.,.99,1.,0.),(2.3,.856,.864,.03),(4.5,.912,.892,-.01)]),
]
class Studio:
    def __init__(self, tree, samples, resolution, shadow):
        self.start=time.monotonic()
        self.g=ctx=gl.create_standalone_context(require=430)
        self.tree=tree
        self.views=samples
        self.s=resolution
        self.d=shadow
        self.src,self.forms=SPECS[tree]
        print('forest',tree,self.src,ctx.info['GL_RENDERER'], flush=True)
        self.z=ctx.program(vertex_shader=VERT,fragment_shader=DEPTH)
        self.paint=ctx.program(vertex_shader=VERT,fragment_shader=GEOM)
        self.solar=ctx.program(vertex_shader=QUAD,fragment_shader=LIGHT)
        self.plane=ctx.vertex_array(self.solar,[])
        self.groups=[]
        for part in model(self.src)[0][1]:
            mesh=transform(self.src,part['position'])
            mesh[:,3:6]=part['normal']
            mesh[:,6:]=part['uv']
            v=ctx.buffer(mesh)
            i=ctx.buffer(np.ascontiguousarray(part['faces'],dtype=np.uint32))
            photo=material(part)
            pix=ctx.texture(photo.size,4,photo.tobytes())
            pix.build_mipmaps()
            pix.filter=(gl.LINEAR_MIPMAP_LINEAR,gl.LINEAR)
            va=ctx.vertex_array(self.z,[(v,'3f 12x 2f','xyz','st')],i)
            vb=ctx.vertex_array(self.paint,[(v,'3f 3f 2f','xyz','normal','st')],i)
            self.groups.append((va,vb,pix,int(part['alpha'] is not None)))
        self.light=ctx.texture_array((shadow,shadow,samples),1,dtype='f2')
        self.light.filter=(gl.NEAREST,gl.NEAREST)
        self.light.repeat_x=self.light.repeat_y=False
        self.ztex=ctx.texture((shadow,shadow),1,dtype='f2')
        self.depth=ctx.framebuffer(self.ztex,ctx.depth_renderbuffer((shadow,shadow)))
        self.bases=[]
        self.pigment=ctx.texture((resolution,resolution),4,dtype='f1')
        self.direction=ctx.texture((resolution,resolution),4,dtype='f2')
        self.capture=ctx.framebuffer([self.pigment,self.direction],ctx.depth_renderbuffer((resolution,resolution)))
        self.final=ctx.framebuffer([ctx.texture((resolution,resolution),4,dtype='f2') for _ in range(2)])
        self.solar['source']=0
        self.solar['norms']=1
        self.solar['light']=2

    def render(self,view,shade):
        g=self.g
        g.enable_only(gl.DEPTH_TEST)
        target=self.capture if shade else self.depth
        program=self.paint if shade else self.z
        target.use()
        if shade:target.clear(0,0,0,0,depth=1.)
        else:target.clear(1,1,1,1,depth=1.)
        program['view'].write(view.T.tobytes())
        for form in self.forms:
            program['form'].value=form
            for va,vb,tex,leaf in self.groups:
                tex.use(0)
                if shade:program['style'].value=leaf
                (vb if shade else va).render()

    def bake(self):
        stack=np.zeros((80,3,3),'f4')
        for k in range(self.views):
            # Spiral over the incident sky plus a narrow band below the horizon.
            v=basis(k*2.399963,math.asin(1.-1.225*(k+.5)/self.views))
            self.render(v,False)
            stack[k]=v.T
            self.light.write(self.ztex.read(alignment=1),viewport=(0,0,k,self.d,self.d,1),alignment=1)
        self.mats=stack[:self.views]
        self.solar['directions'].write(stack.tobytes())
        self.solar['count']=self.views
        self.g.finish()
        print('occlusion',round(time.monotonic()-self.start,1),'s',flush=True)

    def frame(self,azimuth,elevation):
        v=basis(azimuth,elevation)
        self.render(v,True)
        self.final.use()
        self.g.disable(gl.DEPTH_TEST)
        self.pigment.use(0)
        self.direction.use(1)
        self.light.use(2)
        self.solar['view'].write(v.T.tobytes())
        self.plane.render(vertices=3)
        read=lambda i:np.frombuffer(self.final.read(components=4,attachment=i,dtype='f2'),dtype=np.float16).reshape(self.s,self.s,4)[::-1].astype('f4')
        return read(0),read(1)

def pack(c,n,res):
    resize=lambda t:cv2.resize(t,(res,res),interpolation=cv2.INTER_AREA)
    rgb=resize(c)
    data=resize(n)
    alpha=rgb[:,:,3:4]
    fraction=np.maximum(.0001,alpha)
    rgb[:,:,:3]/=fraction
    data/=fraction
    # Extend depth and normal into the sub-texel contour to keep texture
    # filtering from drawing dark fringes around silhouettes.
    mask=(alpha[:,:,0]<.002).astype(np.uint8)
    dist,index=cv2.distanceTransformWithLabels(mask,cv2.DIST_L2,3,labelType=cv2.DIST_LABEL_PIXEL)
    data[:]=data[mask==0][index-1]
    rgb[:,:,:3]=rgb[mask==0,:3][index-1]
    data[:,:,:3]=data[:,:,:3]*.5+.5
    data[dist>res*.041]=[.5,.96,.5,.5]
    rgb[dist>res*.041]=[.22,.298,.14,0]
    return np.uint8(np.clip(rgb*255+.5,0,255)),np.uint8(np.clip(data*255+.5,0,255))

def preview(c,n):
    b=n[:,:,:3].astype('f4')/127.5-1
    dot=np.clip(b@np.array([-.75,.49,.425]),0,1)
    f=(.42+dot*1.68)**.5
    bright=np.clip(c[:,:,:3].astype('f4')*f[:,:,None]*1.065,0,255)
    a=c[:,:,3:4].astype('f4')/255
    return Image.fromarray(np.uint8(bright*a+(1-a)*np.array([186,207,222])))
def main():
    tree=int(sys.argv[1])
    final='final' in sys.argv
    samples=56 if final else 28
    size=1024 if final else 816
    out=BASE/('final' if final else 'try')/str(tree)
    out.mkdir(exist_ok=True,parents=True)
    studio=Studio(tree,samples,size,1792 if final else 1280)
    studio.bake()
    indices=[(a,e) for e in range(len(VIEWS)) for a in range(8)] if final else [(0,0),(1,1),(3,2),(2,4)]
    for i,(a,e) in enumerate(indices):
        c,n=studio.frame(a*math.pi/4,VIEWS[e])
        if i<2 or not final:
            p,b=pack(c,n,640)
            preview(p,b).save(out/(str(i)+'.jpg'),quality=95)
        if final:
            for r in (256,128):
                p,b=pack(c,n,r)
                Image.fromarray(p).save(out/f'{r}-{i}-color.png',compress_level=1)
                Image.fromarray(b).save(out/f'{r}-{i}-data.png',compress_level=1)
    print('done',tree,round(time.monotonic()-studio.start,1),'s',flush=True)
if __name__=='__main__':main()
