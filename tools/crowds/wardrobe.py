import json,sys,struct
from pathlib import Path
import numpy as np
import moderngl as gl
from PIL import Image
inputs = json.load(sys.stdin)
ctx = gl.create_standalone_context()
program = ctx.program(vertex_shader=inputs['vs'],fragment_shader=inputs['fs'])
ctx.enable(gl.DEPTH_TEST|gl.CULL_FACE)
cols, w, h = 6, 245, 392
colors=[(.163,.224,.274),(.417,.197,.037),(.029,.038,.064),(.256,.046,.023)]
heights=[1.78,1.65,1.70,1.8]
program['stretch'].value=h/w
program['cycleMap'].value=0
program['cloth'].value=1
for scale in ['near','mid']:
 target=ctx.simple_framebuffer((w*cols, h*4),components=3,samples=4)
 out=ctx.simple_framebuffer(target.size,components=3)
 target.use()
 target.clear(.58,.61,.64)
 for j,slug in enumerate(inputs['cast']):
  folder=Path('public/crowds')/slug
  b=(folder/(scale+'.bin')).read_bytes()
  n,v=struct.unpack_from('<II',b)
  start=8+n*2
  attributes=[]
  for name,arity,kind,offset,div in [('position',3,'<i2',0,16384),('uv',2,'<u2',6,65535),('normal',3,'i1',10,127),('jointId',4,'u1',13,1),('jointWeight',4,'u1',17,255)]:
   a=np.frombuffer(b,dtype=kind,count=v*arity,offset=start+v*offset)
   attributes.append((ctx.buffer((a.astype('f4')/div).astype('f4')),str(arity)+'f',name))
  poses=ctx.texture((72,69),4,(folder/'poses.bin').read_bytes(),dtype='f2')
  poses.filter=(gl.LINEAR,gl.LINEAR)
  im=Image.open(folder/'color.webp').convert('RGB')
  texture=ctx.texture(im.size,3,im.tobytes())
  texture.build_mipmaps()
  poses.use(0);texture.use(1)
  pose=ctx.buffer(reserve=16)
  dye=ctx.buffer(struct.pack('4f',*colors[j],1.0))
  attributes += [(pose,'4f /i','passage'),(dye,'4f /i','outfit')]
  index=ctx.buffer(b[8:start])
  vao=ctx.vertex_array(program,attributes,index,index_element_size=2)
  program['costume'].value=heights[j],j
  for i,(key,angle) in enumerate([(.5,0.),(8,.53),(18,1.57),(15,2.76),(42,.85),(2,1.24)]):
   program['yaw'].value=angle
   ctx.viewport=(i*w,(3-j)*h,w,h)
   pose.write(struct.pack('4f',key,key,0.,0.))
   vao.render(instances=1)
 ctx.copy_framebuffer(out,target)
 Image.frombytes('RGB',out.size,out.read(alignment=1)).transpose(Image.Transpose.FLIP_TOP_BOTTOM).save('artifacts/crowds/'+scale+'.png')
