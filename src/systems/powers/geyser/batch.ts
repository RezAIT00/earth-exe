import * as T from 'three'

// All visible sites share one draw per layer. The per-instance payload is
// three vec4s, so the spray can use one bounded, contiguous upload.
export class Batch {
  readonly geometry = new T.InstancedBufferGeometry()
  readonly buffer: T.InstancedInterleavedBuffer
  readonly mesh: T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>
  count = 0

  constructor(root:T.Group, label:string, order:number, shape:T.BufferGeometry, readonly capacity:number,
              vertexShader:string, fragmentShader:string, uniforms:Record<string,T.IUniform>) {
    const g=this.geometry
    g.setAttribute('position',shape.getAttribute('position'))
    g.setAttribute('uv',shape.getAttribute('uv'))
    g.setIndex(shape.index)
    g.instanceCount=0
    this.buffer=new T.InstancedInterleavedBuffer(new Float32Array(capacity*12),12).setUsage(T.DynamicDrawUsage)
    for (const [i,name] of ['origin','motion','state'].entries()) {
      g.setAttribute(name,new T.InterleavedBufferAttribute(this.buffer,4,i*4))
    }
    const material=new T.ShaderMaterial({
      name:'Geyser / '+label, vertexShader, fragmentShader, lights:true, fog:true,
      uniforms:{...T.UniformsUtils.clone(T.UniformsLib.lights),...T.UniformsUtils.clone(T.UniformsLib.fog),...uniforms},
      transparent:true, depthWrite:false, forceSinglePass:true,
      blending:T.CustomBlending,blendSrc:T.SrcAlphaFactor,blendDst:T.OneMinusSrcAlphaFactor,
      blendSrcAlpha:T.ZeroFactor,blendDstAlpha:T.OneMinusSrcAlphaFactor,
    })
    const mesh=this.mesh=new T.Mesh(g,material)
    mesh.name=material.name
    mesh.frustumCulled=false
    mesh.matrixAutoUpdate=false
    mesh.receiveShadow=true
    mesh.raycast=()=>{}
    mesh.renderOrder=order
    root.add(mesh)
  }

  write(x:number,y:number,z:number,r:number,a:number,b:number,c:number,d:number,u:number,v:number,w:number,k:number) {
    if (this.count>=this.capacity) return
    const data=this.buffer.array
    let j=this.count++*12
    data[j++]=x; data[j++]=y; data[j++]=z; data[j++]=r
    data[j++]=a; data[j++]=b; data[j++]=c; data[j++]=d
    data[j++]=u; data[j++]=v; data[j++]=w; data[j]=k
  }

  upload() {
    this.mesh.visible=!!this.count
    this.geometry.instanceCount=this.count
    if (!this.count) return
    this.buffer.clearUpdateRanges()
    this.buffer.addUpdateRange(0,this.count*12)
    this.buffer.needsUpdate=true
  }

  dispose() {
    this.geometry.dispose()
    this.mesh.material.dispose()
  }
}
