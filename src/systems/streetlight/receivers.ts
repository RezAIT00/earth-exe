import {
  CustomBlending, DstColorFactor, EqualDepth, Group, InstancedMesh, OneFactor,
  type MeshLambertMaterial, type MeshStandardMaterial,
} from 'three'
import type { Fitting } from './circuit'

type Body = InstancedMesh<InstancedMesh['geometry'], MeshLambertMaterial | MeshStandardMaterial>
type Kind = 'trees' | 'traffic' | 'people'

// Two strongest overhead luminaires per object, irrespective of district size.
// An entry contains X, Z, strength and colour temperature. This is evaluated
// once per *instance* on the CPU. All its vertices share the same pair.
function pair(out: Float32Array, at: number, x: number, z: number, lamps: Fitting[], level: number) {
  let a: Fitting | undefined, b: Fitting | undefined, first=0, second=0
  for (const f of lamps) {
    const d2=(f.x-x)**2+(f.z-z)**2
    if (d2>22**2) continue
    const strength=f.output/(46+d2)
    if (strength>first) {
      b=a; second=first
      a=f; first=strength
    } else if (strength>second) {
      b=f; second=strength
    }
  }
  if (a) {
    out[at]=a.x; out[at+1]=a.z; out[at+2]=a.output*level; out[at+3]=a.warmth
  }
  if (b) {
    out[at+4]=b.x; out[at+5]=b.z; out[at+6]=b.output*level; out[at+7]=b.warmth
  }
  return !!a
}

const lightModel = /* glsl */ `
  uniform vec4 nearestLight[64];
  varying vec3 vStreetKey;
  vec3 bounce(vec3 p, vec3 n, vec4 luminaire) {
    vec3 offset=vec3(luminaire.x,7.51,luminaire.y)-p;
    float d2=max(.0001,dot(offset,offset));
    vec3 l=offset*inversesqrt(d2);
    float weight=luminaire.z*(1.-smoothstep(98.,437.,d2))*72./(33.+d2);
    weight*=smoothstep(-1.26,1.14,offset.y);
    float cosine=dot(l,n);
    float diffuse=.15+.85*max(.0,.16+.84*cosine);
    #ifdef LEAF_RECEIVER
      // Translucent foliage admits light from the back of the blade.
      if (tag>.5) diffuse=.28+.92*abs(cosine);
    #endif
    #ifdef PAINT_RECEIVER
      // The same narrow moving highlight follows the roof into the light.
      // The vehicle system already draws its own electric lights.
      // On smooth laminated glass preserve transmission and the skyline
      // reflection. Paint has a much broader diffuse response.
      float paint=smoothstep(.105,.216,vehicleSurface.x);
      vec3 halfView=normalize(l+normalize(cameraPosition-p));
      float highlight=pow(max(.0,dot(halfView,n)),mix(82.,32.,paint));
      diffuse=diffuse*mix(.085,1.,paint)+highlight*mix(.27,2.15,paint);
      diffuse*=1.-smoothstep(.0,.04,dot(vehicleLight,vehicleLight));
    #endif
    return mix(vec3(3.64,2.93,2.29),vec3(5.36,2.28,.57),luminaire.w)*weight*diffuse;
  }
`
const finish = /* glsl */ `
  varying vec3 vStreetKey;
  void main() {
    vec3 multiplier=vStreetKey;
    #ifdef TONE_MAPPING
      multiplier=pow(1.+multiplier,vec3(.46))-1.;
    #endif
    gl_FragColor=vec4(multiplier,0.);
  }
`

/** A small depth-equal relight pass on the closest high-quality batches.
 * Borrow only the original vertex program and buffers so wind, skinning,
 * cutout coverage, wheel spin and crumple follow the first pass exactly.
 * No writes to a source mesh, material, texture or its attributes. */
export class Receivers {
  readonly lamps: Fitting[]=[]
  readonly group=new Group()
  private readonly attached=new Map<Body,()=>void>()
  private level=0
  private people?: Group
  private seen=0

  constructor(private readonly root:Group, parent:Group) {
    this.group.name='Streetlight / nearby surfaces'
    this.group.visible=false
    parent.add(this.group)
  }

  private attach(src: Body | undefined, kind: Kind) {
    if (!src?.isInstancedMesh || this.attached.has(src) || !src.material.depthWrite) return
    const mat=src.material.clone()
    mat.name='Streetlight / '+kind
    mat.transparent=true
    mat.depthWrite=false
    mat.depthFunc=EqualDepth
    mat.forceSinglePass=true
    mat.blending=CustomBlending
    mat.blendSrc=DstColorFactor
    mat.blendDst=OneFactor
    const pairings=new Float32Array(64*4)
    mat.customProgramCacheKey=()=>src.material.customProgramCacheKey()+'/streetlight/'+kind
    mat.onBeforeCompile=(shader,renderer)=>{
      src.material.onBeforeCompile(shader,renderer)
      shader.uniforms.nearestLight={value:pairings}
      const type=kind==='trees'?'#define LEAF_RECEIVER\n':kind==='traffic'?'#define PAINT_RECEIVER\n':''
      shader.vertexShader=type+shader.vertexShader
        .replace('void main() {',lightModel+'\nvoid main() {')
        .replace('#include <project_vertex>',`
          #include <project_vertex>
          vec3 pStreet=(instanceMatrix*vec4(transformed,1.)).xyz;
          vec3 nStreet=normalize(mat3(instanceMatrix)*objectNormal);
          int slot=2*gl_InstanceID;
          vStreetKey=bounce(pStreet,nStreet,nearestLight[slot])+
                     bounce(pStreet,nStreet,nearestLight[slot+1]);
          vStreetKey*=1.-smoothstep(20.,35.,distance(cameraPosition,pStreet));
        `)
      shader.fragmentShader=finish
    }
    const pass=new InstancedMesh(src.geometry,mat,0)
    pass.name=mat.name+' / '+src.name
    const ownMatrix=pass.instanceMatrix
    pass.instanceMatrix=src.instanceMatrix
    pass.instanceColor=src.instanceColor
    pass.frustumCulled=false
    pass.raycast=()=>{}
    pass.renderOrder=-3
    // Pedestrians are updated after streetlights, so collect the bindings
    // when the draw list is ready. Never relight last frame's positions.
    pass.onBeforeRender=()=>{
      pass.count=0
      if (!src.visible || !src.parent?.visible || !src.count) return
      const data=src.instanceMatrix.array, n=Math.min(src.count,32)
      pairings.fill(0)
      for (let i=0; i<n; i++) {
        if (pair(pairings,i*8,data[i*16+12],data[i*16+14],this.lamps,this.level)) pass.count=i+1
      }
    }
    this.group.add(pass)
    this.attached.set(src,()=>{
      // Three releases the instanced attributes on dispose. Restore the
      // original empty buffer first so ownership stays with the source.
      pass.instanceMatrix=ownMatrix
      pass.instanceColor=null
      pass.dispose()
      mat.dispose()
      pass.removeFromParent()
    })
  }

  update(level:number) {
    this.level=level
    this.group.visible=level>.012 && this.lamps.length>0
    if (!this.group.visible) return
    if (!this.attached.size) {
      this.attach(this.root.getObjectByName('streets/tree') as Body,'trees')
      this.attach(this.root.getObjectByName('streets/near') as Body,'trees')
      const traffic=this.root.getObjectByName('Moving traffic')
      for (const mesh of traffic?.children??[]) if (mesh.name.endsWith(' LOD 0')) this.attach(mesh as Body,'traffic')
    }
    // High-detail pedestrians load asynchronously. Other LODs use ambient.
    this.people??=this.root.getObjectByName('Pedestrians') as Group | undefined
    if (this.people && this.people.children.length!==this.seen) {
      this.seen=this.people.children.length
      for (const mesh of this.people.children) if (mesh.name.startsWith('Passers-by / ')) this.attach(mesh as Body,'people')
    }
  }

  dispose() {
    for (const release of this.attached.values()) release()
    this.attached.clear()
    this.group.removeFromParent()
    this.lamps.length=0
    this.people=undefined
  }
}
