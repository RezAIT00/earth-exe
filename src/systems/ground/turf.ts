import RBush from 'rbush'
import {
  DoubleSide, DynamicDrawUsage, Float32BufferAttribute, InstancedBufferAttribute,
  InstancedBufferGeometry, Mesh, MeshStandardMaterial,
} from 'three'
import type { Piece } from './geometry'

type Patch = { minX:number; minY:number; maxX:number; maxY:number
  ax:number; az:number; bx:number; bz:number; cx:number; cz:number }

// Short mown blades break the silhouette of the photographed park surface. Store
// only the final park triangles, so roads, plazas, water and holes trim the lawn.
const perMetre=8, radius=5.6, capacity=6520
function hash(x:number,z:number){
  let n=Math.imul(x,73856093)^Math.imul(z,19349663)
  n=Math.imul(n^(n>>>16),0x45d9f3b)
  return (n^(n>>>16))>>>0
}

export class Turf {
  private index=new RBush<Patch>()
  private roots=new InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage)
  private variation=new InstancedBufferAttribute(new Uint8Array(capacity*2),2,true).setUsage(DynamicDrawUsage)
  private lastX=Infinity
  private lastZ=Infinity
  readonly mesh: Mesh<InstancedBufferGeometry,MeshStandardMaterial>

  constructor(pieces:Piece[],time:{value:number},storm:{value:number}){
    const patches:Patch[]=[]
    for(const {geometry:g,family} of pieces){
      if(family!=='paving')continue
      const v=g.getAttribute('position'),code=g.getAttribute('groundCode'),idx=g.index!.array
      for(let i=0;i<idx.length;i+=3){
        const a=idx[i],b=idx[i+1],c=idx[i+2]
        if(code.getY(a)!==3)continue
        const ax=v.getX(a),az=v.getZ(a),bx=v.getX(b),bz=v.getZ(b),cx=v.getX(c),cz=v.getZ(c)
        patches.push({ax,az,bx,bz,cx,cz,minX:Math.min(ax,bx,cx),maxX:Math.max(ax,bx,cx),
          minY:Math.min(az,bz,cz),maxY:Math.max(az,bz,cz)})
      }
    }
    this.index.load(patches)
    const geometry=new InstancedBufferGeometry()
    // Make position the world-space root. The shared crater shader can then cut
    // instances in exactly the same coordinates as the road and pavement.
    geometry.setAttribute('position',this.roots)
    geometry.setAttribute('lawnSeed',this.variation)
    const blades:number[]=[]
    for(let j=0;j<8;j++){
      const angle=j*2.39996,dx=Math.cos(angle),dz=Math.sin(angle)
      const along=.016+j*.007,width=.0049-j*.00024
      const x=dx*along,z=dz*along
      blades.push(x-dz*width,-.004,z+dx*width,x+dz*width,-.004,z-dx*width,
        x+dx*.019-dz*.022,.053-j*.0023,z+dz*.019+dx*.022)
    }
    geometry.setAttribute('blade',new Float32BufferAttribute(blades,3))
    geometry.setIndex(Array.from({length:blades.length/3},(_,i)=>i))
    geometry.instanceCount=0
    const mat=new MeshStandardMaterial({side:DoubleSide,roughness:.96})
    mat.name='Ground / mown turf'
    mat.onBeforeCompile=shader=>{
      shader.uniforms.lawnTime=time
      shader.uniforms.lawnStorm=storm
      shader.vertexShader=`
        attribute vec3 blade;
        attribute vec2 lawnSeed;
        varying vec3 lawnTint;
        uniform float lawnTime, lawnStorm;
      `+shader.vertexShader
        .replace('#include <beginnormal_vertex>',`
          float theta=lawnSeed.x*6.2831853;
          float cs=cos(theta),sn=sin(theta);
          mat2 turn=mat2(cs,sn,-sn,cs);
          vec2 leaf=turn*blade.xz;
          vec3 objectNormal=normalize(vec3(leaf.x*5.,1.,leaf.y*5.));
        `)
        .replace('#include <begin_vertex>',`
          #include <begin_vertex>
          float d=distance(cameraPosition,position);
          float falloff=1.-smoothstep(2.8,4.58,d);
          float tuft=sin(dot(position.xz,vec2(2.57,-3.21)))*
                     sin(dot(position.xz,vec2(5.66,2.29)));
          float lengthScale=(.48+.83*lawnSeed.y+.33*tuft)*falloff;
          float breeze=sin(dot(position.xz,vec2(2.,.75))+lawnTime*(2.3+1.4*lawnStorm));
          transformed.xz+=leaf+vec2(.9,-.36)*blade.y*breeze*(.12+lawnStorm*.32);
          transformed.y+=blade.y*lengthScale-.004*(1.-falloff);
          float hue=clamp(.13+.64*lawnSeed.x+.2*tuft,.0,1.);
          vec3 tip=mix(vec3(.108,.237,.028),vec3(.348,.379,.077),hue);
          lawnTint=mix(vec3(.052,.096,.021),tip,step(0.,blade.y))*(.78+.39*lawnSeed.y);
        `)
      shader.fragmentShader='varying vec3 lawnTint;\n'+shader.fragmentShader
        .replace('#include <color_fragment>','diffuseColor.rgb*=lawnTint;')
        .replace('#include <normal_fragment_maps>','normal*=faceDirection;')
    }
    this.mesh=new Mesh(geometry,mat)
    this.mesh.frustumCulled=false
    this.mesh.receiveShadow=true
    this.mesh.name=mat.name
  }

  update(x:number,y:number,z:number){
    const geometry=this.mesh.geometry
    if(y>6.4){this.mesh.visible=false;this.lastX=Infinity;return}
    if((x-this.lastX)**2+(z-this.lastZ)**2<.95)return
    this.lastX=x;this.lastZ=z
    const bounds={minX:x-radius,maxX:x+radius,minY:z-radius,maxY:z+radius}
    let n=0
    for(const p of this.index.search(bounds)){
      const x0=Math.floor(Math.max(p.minX,bounds.minX)*perMetre), x1=Math.floor(Math.min(p.maxX,bounds.maxX)*perMetre)
      const z0=Math.floor(Math.max(p.minY,bounds.minY)*perMetre), z1=Math.floor(Math.min(p.maxY,bounds.maxY)*perMetre)
      for(let j=z0;j<=z1;j++)for(let i=x0;i<=x1;i++){
        const seed=hash(i,j)
        const u=(i+.09+.82*(seed&255)/255)/perMetre,v=(j+.09+.82*((seed>>8)&255)/255)/perMetre
        if((x-u)**2+(z-v)**2>radius*radius || n>=capacity)continue
        if((p.bx-p.ax)*(v-p.az)>(p.bz-p.az)*(u-p.ax) ||
           (p.cx-p.bx)*(v-p.bz)>(p.cz-p.bz)*(u-p.bx) ||
           (p.ax-p.cx)*(v-p.cz)>(p.az-p.cz)*(u-p.cx))continue
        this.roots.setXYZ(n,u,.16,v)
        this.variation.array[2*n]=(seed>>>16)&255
        this.variation.array[2*n+1]=seed>>>24
        n++
      }
    }
    geometry.instanceCount=n
    this.mesh.visible=n>0
    if(!n)return
    for(const a of [this.roots,this.variation]){
      a.clearUpdateRanges()
      a.addUpdateRange(0,n*a.itemSize)
      a.needsUpdate=true
    }
  }

  dispose(){
    this.index.clear()
    this.mesh.geometry.dispose()
    this.mesh.material.dispose()
  }
}
