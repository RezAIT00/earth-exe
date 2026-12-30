import {
  BufferAttribute, BufferGeometry, Group, Mesh, ShaderMaterial,
  type Object3D, type Texture
} from 'three'
import { bridgeWaterMask } from '../systems/bridges/sites'
import type { CityInfo } from './types'

type Plan={
  xy:Float32Array
  start:number
  count:number
  base:number
  roof:number
  x:number
  z:number
  area:number
  angle:number
  score:number
  kind:number
  seed:number
  day:number
  dusk:number
}

// Keep the major tiers of recognizable tower groups on a common cladding
// system. These are local positions in the shipped survey, in metres.
// Existing setbacks, spires, bridge piers and aerials stay untouched.
function finish(city:string,x:number,z:number,roof:number,kind:number,seed:number){
  if(roof>96 && city==='nyc'){
    if(Math.abs(x-2163)<38 && Math.abs(z+4334)<37)return 10 // fluted limestone
    if(Math.abs(x-3330)<21 && Math.abs(z+5804)<22)return 11 // punched concrete frame
    if(Math.abs(x-2451)<18 && Math.abs(z-2109)<20)return 12 // dark bronze fins
    if(Math.abs(x-2771)<24 && Math.abs(z+4843)<24)return 13
    if(Math.abs(x+1898)<27 && Math.abs(z+391)<27)return 5
  }
  if(roof>82 && city==='chicago'){
    if(Math.abs(x-247)<24 && Math.abs(z-2113)<42)return 13
    if(Math.abs(x-378)<25 && Math.abs(z-2097)<26)return 5
  }
  if(roof>88 && kind===0 && seed%3===0)return 10
  if(roof>69 && kind===3 && seed%4===0)return 12
  if(roof>58 && kind===1 && seed%5===0)return 11
  return kind
}

// Read the installed survey once at startup. Outer skyline sectors contain
// closed CCW wall strips (lower/upper pairs, station zero on the first
// pair). The geometry, material and draw ranges remain owned by the survey.
// A missing or changed strip format simply leaves the original shell intact.
function survey(source:Object3D,city:CityInfo){
  const plans:Plan[]=[]
  const occupied=new Set<number>()
  for(const mesh of source.children){
    if(!(mesh instanceof Mesh))continue
    const g=mesh.geometry as BufferGeometry
    const vertices=g.getAttribute('position'),course=g.getAttribute('aFace'),style=g.getAttribute('aProfile')
    if(!vertices || !course || !style || vertices.itemSize!==3 || course.itemSize!==2 || style.itemSize!==4 ||
       vertices.count!==course.count || vertices.count!==style.count || !(vertices.array instanceof Float32Array))continue
    const xy=vertices.array
    for(let i=0;i+7<vertices.count;){
      const first=i
      i+=2
      if(course.getX(first)!==0 || course.getY(first)!==0 || course.getY(first+1)!==1)continue
      while(i+1<vertices.count && course.getX(i)>0)i+=2
      const count=(i-first)/2-1,start=3*first
      if(count<3 || count>127 || xy[start]!==xy[start+count*6] || xy[start+2]!==xy[start+count*6+2])continue
      const base=xy[start+1],roof=xy[start+4],rise=roof-base
      const surface=style.getX(first)
      if(surface>=13 || roof<32 || !(rise>0))continue
      // Omit existing roof plant, legs, aerials and short setback steps,
      // retaining their positions so that a new screen cannot bury them.
      let ax=0,az=0,area=0,longest=0,angle=0
      for(let j=start;j<start+6*count;j+=6){
        const a=xy[j],b=xy[j+2],c=xy[j+6],d=xy[j+8]
        const wedge=a*d-b*c
        ax+=(a+c)*wedge
        az+=(b+d)*wedge
        area+=wedge
        const l=(c-a)**2+(d-b)**2
        if(l>longest){longest=l;angle=Math.atan2(d-b,c-a)}
      }
      if(!(area>1))continue
      const x=ax/(area*3),z=az/(area*3)
      area*=.5
      const distance=Math.hypot(x,z)
      if(!Number.isFinite(distance) || Math.max(Math.abs(x),Math.abs(z))<city.radius)continue
      const location=Math.floor(x/24)*1024+Math.floor(z/24)
      if(surface>=8 || base>12)occupied.add(location)
      if(surface>=8 || area<65 || longest<45 || rise<21 || (rise<42 && distance>3500))continue
      const seed=style.getY(first)
      const kind=finish(city.id,x,z,roof,surface,seed)
      const score=(rise+roof*.16)*Math.pow(Math.min(3600,area),.28)*Math.pow(2400/distance,1.28)
                  +(roof>=223?750:0)+(kind>=10?70:0)
      plans.push({xy,start,count,base,roof,x,z,area,angle,score,kind,seed,day:style.getZ(first),dusk:style.getW(first)})
    }
  }
  plans.sort((a,b)=>b.score-a.score)
  return {plans,occupied}
}

class Panels {
  readonly positions:Float32Array
  readonly course:Float32Array
  readonly style:Uint8Array
  readonly indices:Uint16Array|Uint32Array
  size=0
  constructor(limit:number){
    this.positions=new Float32Array(limit*12)
    this.course=new Float32Array(limit*16)
    this.style=new Uint8Array(limit*16)
    this.indices=4*limit>65535?new Uint32Array(limit*6):new Uint16Array(limit*6)
  }
  quad(p:Plan,ax:number,az:number,bx:number,bz:number,base:number,roof:number,
       from:number,to:number,span:number,kind=p.kind,capX=0,capZ=0){
    const j=this.size++*4
    const cap=capX!==0 || capZ!==0
    const height=cap?Math.hypot(capX,capZ):roof-base
    for(let k=0;k<4;k++){
      const xyz=(j+k)*3,attr=(j+k)*4
      const top=k&1,right=k>=2
      this.positions[xyz]=(right?bx:ax)+top*capX
      this.positions[xyz+1]=top?roof:base
      this.positions[xyz+2]=(right?bz:az)+top*capZ
      this.course[attr]=right?to:from
      this.course[attr+1]=height*top
      this.course[attr+2]=span
      this.course[attr+3]=height
      this.style[attr]=kind
      this.style[attr+1]=p.seed
      this.style[attr+2]=kind===8||kind===9?0:p.day
      this.style[attr+3]=kind===8||kind===9?0:p.dusk
    }
    const h=j/4*6
    this.indices[h]=j;this.indices[h+1]=j+1;this.indices[h+2]=j+2
    this.indices[h+3]=j+2;this.indices[h+4]=j+1;this.indices[h+5]=j+3
  }
  geometry(){
    const g=new BufferGeometry()
    g.setAttribute('position',new BufferAttribute(this.positions.slice(0,this.size*12),3))
    g.setAttribute('aCourse',new BufferAttribute(this.course.slice(0,this.size*16),4))
    g.setAttribute('aFinish',new BufferAttribute(this.style.slice(0,this.size*16),4))
    g.setIndex(new BufferAttribute(this.indices.slice(0,this.size*6),1))
    g.computeBoundingSphere()
    return g
  }
}

// A short projecting return gives close oblique views a real change of
// plane. Keep the window station continuous across all three facets.
function walls(out:Panels,p:Plan,relief:boolean){
  const {xy,start,count,base,roof}=p
  for(let j=start;j<start+count*6;j+=6){
    const x=xy[j],z=xy[j+2],dx=xy[j+6]-x,dz=xy[j+8]-z
    const w=Math.hypot(dx,dz)
    if(w<4.5)continue
    const nx=dz/w,nz=-dx/w
    const ax=x+nx*.18,az=z+nz*.18,bx=ax+dx,bz=az+dz
    if(relief && w>16){
      const r=.094+.012*(p.seed%5)
      const depth=Math.min(.85,w*.025)
      const cx=ax+r*dx+nx*depth,cz=az+r*dz+nz*depth
      const ex=bx-r*dx+nx*depth,ez=bz-r*dz+nz*depth
      out.quad(p,ax,az,cx,cz,base,roof,0,w*r,w)
      out.quad(p,cx,cz,ex,ez,base,roof,w*r,w*(1-r),w)
      out.quad(p,ex,ez,bx,bz,base,roof,w*(1-r),w,w)
    }else{
      out.quad(p,ax,az,bx,bz,base,roof,0,w,w)
    }
  }
}

// The distance from the area centroid to the closest segment bounds a
// disk fully contained by the roof, even on irregular and concave plans.
function clearance(p:Plan){
  const {xy,start,count,x,z}=p
  let inside=false,dist2=Infinity
  for(let j=start;j<start+count*6;j+=6){
    const a=xy[j],b=xy[j+2],u=xy[j+6]-a,v=xy[j+8]-b
    if((b>z)!==(b+v>z) && x<a+(z-b)*u/v)inside=!inside
    const t=Math.min(1,Math.max(0,((x-a)*u+(z-b)*v)/(u*u+v*v)))
    dist2=Math.min(dist2,(a+t*u-x)**2+(b+t*v-z)**2)
  }
  return inside?Math.sqrt(dist2):0
}

function screen(out:Panels,p:Plan,x:number,z:number,w:number,d:number,base:number,h:number){
  const a=Math.cos(p.angle),b=Math.sin(p.angle),dx=a*w,dz=b*w,ex=-b*d,ez=a*d
  const x0=x-(dx+ex)*.5,z0=z-(dz+ez)*.5,y=base+h
  out.quad(p,x0,z0,x0+dx,z0+dz,base,y,0,w,w,8)
  out.quad(p,x0+dx,z0+dz,x0+dx+ex,z0+dz+ez,base,y,0,d,d,8)
  out.quad(p,x0+dx+ex,z0+dz+ez,x0+ex,z0+ez,base,y,0,w,w,8)
  out.quad(p,x0+ex,z0+ez,x0,z0,base,y,0,d,d,8)
  out.quad(p,x0,z0,x0+dx,z0+dz,y,y,0,w,w,9,ex,ez)
}

function crown(out:Panels,p:Plan,occupied:Set<number>,low:boolean){
  if(p.roof>235 || p.area<185 || p.base>9 || p.seed%7===1)return
  const cell=Math.floor(p.x/24)*1024+Math.floor(p.z/24)
  if(occupied.has(cell))return
  const limit=Math.min(20,clearance(p)-.6)
  if(!(limit>3.5))return
  // Inset metal screens, elevator overrun and a quieter second setback.
  // Only modest synthetic plant on non-signature, unobstructed roofs.
  const w=limit*(.84+.041*(p.seed%11)),d=limit*(.47+.049*(p.seed%6))
  const h=Math.min(5.7,1.63+.048*(p.roof-p.base))*(.71+.057*(p.seed%6))
  screen(out,p,p.x,p.z,w,d,p.roof-.08,h)
  if(!low && w>8 && p.seed%4<2){
    const t=w*.12
    screen(out,p,p.x+t*Math.cos(p.angle),p.z+t*Math.sin(p.angle),w*.55,d*.79,p.roof+h-.14,1.31+p.seed%3*.44)
  }
  occupied.add(cell)
}

// Sunward edges of this swept perimeter are back faces. The remaining
// strips cast a short ground shadow without a shadow map or a per-frame
// rebuild. Mask it with the original land alpha and bridge cut-outs.
function contact(plans:Plan[],limit:number,terrain:Texture,city:CityInfo,edge:number,mat:ShaderMaterial){
  const vertices=new Float32Array(limit*12),indices=new Uint16Array(limit*6)
  let n=0
  for(const p of plans){
    if(p.base>1 || Math.hypot(p.x,p.z)>3700 || p.count+n>limit)continue
    const height=Math.min(74,p.roof*.68)
    for(let j=p.start;j<p.start+p.count*6;j+=6,n++){
      for(let k=0;k<4;k++){
        const idx=n*12+k*3
        vertices[idx]=p.xy[j+(k===1||k===2?6:0)]
        vertices[idx+1]=k<2?0:height
        vertices[idx+2]=p.xy[j+(k===1||k===2?8:2)]
      }
      const a=n*4,i=n*6
      indices[i]=a;indices[i+1]=a+1;indices[i+2]=a+2
      indices[i+3]=a;indices[i+4]=a+2;indices[i+5]=a+3
    }
    if(n===limit)break
  }
  if(!n)return
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(vertices.slice(0,n*12),3))
  geometry.setIndex(new BufferAttribute(indices.slice(0,n*6),1))
  const material=new ShaderMaterial({
    name:'Tower ground shadows',transparent:true,depthWrite:false,
    uniforms:{...mat.uniforms,uLand:{value:terrain},uExtent:{value:city.radius},uEdge:{value:edge}},
    vertexShader:/* glsl */`
      uniform vec3 uSun;
      varying vec3 vGround;
      varying float vDepth;
      void main(){
        vec2 p=position.xz-position.y*uSun.xz/max(.43,uSun.y);
        vGround=vec3(p,position.y);
        vec4 mv=modelViewMatrix*vec4(p.x,-.274,p.y,1.);
        vDepth=-mv.z;
        gl_Position=projectionMatrix*mv;
      }
    `,
    fragmentShader:/* glsl */`
      uniform sampler2D uLand;
      uniform float uDensity;
      uniform float uDay;
      uniform float uWeather;
      uniform float uExtent;
      uniform float uEdge;
      varying vec3 vGround;
      varying float vDepth;
      void main(){
        vec2 vMapUv=vec2(.5)+vGround.xy*vec2(.5,-.5)/uEdge;
        if(max(abs(vGround.x),abs(vGround.y))<uExtent)discard;
        ${bridgeWaterMask(city.id,edge)}
        if(texture2D(uLand,vMapUv).a<.5)discard;
        float haze=uDensity*vDepth*.88;
        float opacity=exp(-haze*haze)*uDay*(1.-.91*uWeather);
        opacity*=mix(.311,.038,smoothstep(.1,72.,vGround.z));
        gl_FragColor=vec4(.019,.029,.052,opacity);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  })
  const mesh=new Mesh(geometry,material)
  mesh.name='Grounding for distant towers'
  mesh.frustumCulled=false
  mesh.matrixAutoUpdate=false
  mesh.raycast=()=>{}
  return mesh
}

export function addDistantDetail(group:Group,source:Object3D,city:CityInfo,low:boolean,
                                  terrain:Texture,edge:number,material:ShaderMaterial){
  const {plans,occupied}=survey(source,city)
  if(!plans.length)return
  // At kilometre ranges the physical gap to the original wall can be
  // smaller than one depth unit. Prefer the relief for coincident samples.
  material.polygonOffset=true
  material.polygonOffsetUnits=-1
  const wallLimit=low?5100:12800,plantLimit=low?1050:3400
  const panels=new Panels(wallLimit+plantLimit)
  for(const p of plans){
    const relief=!low && panels.size<2920 && p.roof>80 && p.kind!==11
    if(panels.size+p.count*(relief?3:1)>wallLimit)continue
    walls(panels,p,relief)
    if(panels.size>=wallLimit)break
  }
  const end=panels.size+plantLimit
  for(const p of plans){
    if(panels.size+10>end)break
    crown(panels,p,occupied,low)
  }
  const mesh=new Mesh(panels.geometry(),material)
  mesh.name='Distant architectural relief'
  mesh.renderOrder=5
  mesh.matrixAutoUpdate=false
  mesh.raycast=()=>{}
  group.add(mesh)
  const shadows=city.id==='nyc'||city.id==='chicago'
    ?contact(plans,low?2480:5440,terrain,city,edge,material):undefined
  if(shadows)group.add(shadows)
  return ()=>{
    mesh.geometry.dispose()
    shadows?.geometry.dispose()
    shadows?.material.dispose()
  }
}
