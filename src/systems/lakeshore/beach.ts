import * as T from 'three'
import { waves } from '../water/vertices'
import { SEA } from '../water/surface'
import { shoaling } from '../water/shoal'
import type { Context } from '../../core/types'
import type { Palette } from './materials'
import { beachFloor, lerp, sandY, shoreLimit, type Strip } from './sites'

// Dry strips rise just clear of park grass or sand. Their ends and landward
// sides turn down into the grade. The wet profile continues below the troughs.
export function shoreMesh(strips:Strip[],low:boolean,film=false) {
  const points:number[]=[],index:number[]=[],uv:number[]=[]
  function add(a:number,b:number,c:number,d:number){
    index.push(a,b,c,a,c,d)
  }
  for(const s of strips) {
    if(film&&s.dry)continue
    const dry=film?0:low?7:15,water=s.dry?0:film?(low?7:11):(low?10:18)
    const cols=dry+water+1+(film?0:s.dry?2:1)
    const start=points.length/3
    for(const row of s.rows){
      const p=points.length/3
      if(!film){points.push(row.west,-.49,row.z);uv.push(row.west-row.east,row.z)}
      for(let k=-dry;k<=water;++k){
        const d=film ? lerp(.61,1.7,k/water) : water?k/water*1.39:0
        const x=k<0?lerp(row.west,row.east,(dry+k)/dry):row.east+d*row.width
        points.push(Math.min(x,shoreLimit(s,row.z)),sandY(row,x),row.z)
        if(!film)uv.push(x-row.east,row.z)
      }
      if(s.dry){points.push(row.east,-.49,row.z);uv.push(0,row.z)}
      if(p>start)for(let i=1;i<cols;i++)add(p-cols+i-1,p+i-1,p+i,p-cols+i)
    }
    if(!film) {
      const end=points.length/3-cols
      // Separate the vertical end faces from the sand normals so matching
      // caps do not shade the last row like a trench.
      for(const at of [start,end]) {
        for(let k=1;k<cols-(s.dry?1:0);k++){
          const q=points.length/3
          const i=(at+k)*3,j=(at+k)*2
          points.push(points[i],points[i+1],points[i+2],points[i],-2.96,points[i+2])
          uv.push(uv[j],uv[j+1],uv[j],uv[j+1])
          if(k>1)add(q-2,q,q+1,q-1)
        }
      }
    }
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setIndex(index)
  if(!film){g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));g.computeVertexNormals()}
  g.computeBoundingBox()
  g.computeBoundingSphere()
  return g
}

// Extend the existing porch sampling callback. A continuous grade avoids
// stepping artifacts as the player goes from dry sand to wading and swimming.
export function walkSurface(ctx:Context,strips:Strip[]){
  const prior=ctx.walkSurface
  function surface(x:number,z:number){
    const covered=prior?.(x,z)
    if(covered!==undefined||x<196||x>698)return covered
    return beachFloor(strips,x,z)
  }
  const base=ctx.soilHeight
  const grade=(x:number,z:number)=>base?.(x,z)??(x<196||x>698?undefined:beachFloor(strips,x,z))
  ctx.soilHeight=grade
  ctx.walkSurface=surface
  return ()=>{
    if(ctx.walkSurface===surface)ctx.walkSurface=prior
    if(ctx.soilHeight===grade)ctx.soilHeight=base
  }
}

const vertex=waves+/* glsl */`
  #ifdef LAKE_FETCH
    uniform float uStorm;
    ${shoaling}
  #endif
  varying vec3 vPlace;
  varying vec2 vSurf;
  #include <fog_pars_vertex>
  void main(){
    vec2 p=position.xz;
    float r=length(cameraPosition.xz-p);
    float surface=ocean(p).x;
    #ifdef LAKE_FETCH
      surface+=shoal(p,seconds,uStorm).x;
    #endif
    float lake=mix(surface,${SEA},smoothstep(58.,146.,r));
    float depth=lake-position.y;
    float y=max(position.y,lake)+.059+min(.14,.00026*r);
    vec4 mvPosition=viewMatrix*vec4(p.x,y,p.y,1.);
    vPlace=vec3(p.x,position.y,p.y);
    vSurf=vec2(depth,1.-smoothstep(450.,1380.,-mvPosition.z));
    gl_Position=projectionMatrix*mvPosition;
    #include <fog_vertex>
  }
`
const fragment=/* glsl */`
  #include <fog_pars_fragment>
  varying vec3 vPlace;
  varying vec2 vSurf;
  uniform float seconds,uDay,uStorm;
  uniform vec3 uSun;
  uniform sampler2D uShingle,uSandSlope;
  void main(){
    vec2 p=vPlace.xz;
    vec2 uv=vec2(vPlace.y,p.y);
    float t=seconds;
    vec3 grit=texture2D(uShingle,p*.115+vec2(.07,.03)*t,-.75).rgb;
    vec2 drops=texture2D(uSandSlope,vec2(uv.x*.89+t*.089,uv.y*.122),-.82).rg-.5;
    float wave=.56*sin(1.84*t+.331*p.y+1.64*sin(p.y*.077-t*.69))
      +.32*sin(p.y*.127+.73*t)+.18*sin(p.y*.617+1.17*t);
    float swash=vSurf.x+(.152+.082*uStorm)*wave+.036*sin(t*2.21+p.y*.77);
    float filaments=grit.g-.525+.48*drops.x+.057*sin(p.y*.119-t*.66)
      +.044*sin(p.y*.51+.93*t);
    float contact=swash+.15*filaments;
    float edge=exp(-abs(contact+.028)*13.);
    float roller=exp(-abs(contact-.33-.09*sin(t*2.04+p.y*.86))*14.);
    float froth=smoothstep(.22,1.18,edge+.55*roller+.24+2.47*filaments+.19*uStorm);
    float apron=smoothstep(-.16,.01,contact)*(1.-smoothstep(.38,1.13,vSurf.x));
    vec3 shallow=mix(vec3(.213,.194,.121),vec3(.043,.186,.155),smoothstep(-.04,.52,contact));
    shallow*=.62+.57*grit.g+.21*drops.y;
    float noon=max(.0,uSun.y)*uDay;
    vec3 white=vec3(.774,.817,.775)*(.76+.73*noon+.77*filaments);
    vec3 c=mix(shallow,white,froth);
    c*= (.052+.95*uDay)*(1.-.5*uStorm);
    float density=apron*(.42+.37*froth)+.32*froth*smoothstep(-.129,-.04,contact)
      *(1.-smoothstep(.1,.27,contact));
    gl_FragColor=vec4(c,clamp(density*vSurf.y,0.,.88));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    #include <fog_fragment>
  }
`
export function beach(ctx:Context,strips:Strip[],palette:Palette,low:boolean){
  const sand=new T.Mesh(shoreMesh(strips,low),palette.standard('sand'))
  sand.name='Lakeshore | scanned sand'
  sand.receiveShadow=true
  const spray=new T.ShaderMaterial({
    vertexShader:vertex,fragmentShader:fragment,fog:true,depthWrite:false,transparent:true,
    side:T.DoubleSide,forceSinglePass:true,
    defines:ctx.beachSurvey?{LAKE_FETCH:1}:{},
    uniforms:{...T.UniformsUtils.clone(T.UniformsLib.fog),...palette.uniforms,
      ...(ctx.beachSurvey?{beachSurvey:{value:ctx.beachSurvey}}:{})}
  })
  const wash=new T.Mesh(shoreMesh(strips,low,true),spray)
  wash.name='Lakeshore | swash'
  wash.renderOrder=1
  const release=walkSurface(ctx,strips)
  return {sand,wash,dispose(){release();sand.geometry.dispose();wash.geometry.dispose();sand.material.dispose();spray.dispose()}}
}
