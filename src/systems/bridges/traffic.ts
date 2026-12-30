import { Color, DynamicDrawUsage, Euler, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3, type Group } from 'three'
import { rng } from '../../core/math'
import { passenger } from '../traffic/passenger'
import { fleet } from '../traffic/simulation'
import { grade } from './sites'
import type { SuspensionModel } from './span'

const colors=[0x282c30,0xf4f2ec,0xc2c6c9,0x203246,0x525856,0x393e4c,0x9c2936,0x686a70,
  0xefece8,0x534034,0xa8b7c4,0xf3f4f2,0x405677,0x244654,0x343337].map(c=>new Color(c))
const gold=new Color(0xffb319)
type Lane={span:SuspensionModel; speed:number; offset:number; lower:number; start:number; length:number}
type Car={lane:Lane; phase:number; color:Color; suv:boolean}

// The ground traffic network has no vertical coordinate. Reuse its passenger
// meshes for two-way traffic at the actual roadway elevation and pitch.
export function deckTraffic(root:Group,spans:SuspensionModel[],low:boolean,night:{value:number}){
  const random=rng(7658273)
  const cars:Car[]=[]
  const second=spans[0]?.site.style==='bay'?spans[1]:undefined
  for(const span of spans){
    if(span===second)continue
    const b=span.site,bay=b.style==='bay',bk=b.style==='brooklyn'
    const lane=(offset:number,speed:number,lower=0)=>{
      const start=b.start+(lower&&b.start<-b.side?180:0)
      const end=b.end+(second?second.site.end-second.site.start:0)-(lower&&!bay?145:0)
      const length=end-start
      const lane={span,speed,offset,lower,start,length}
      const count=Math.floor(length/((low?79:42)+random()*15))
      const phase=random()
      for(let i=0;i<count;i++){
        const color=!bay&&b.style!=='tower'&&random()<.1?gold:colors[Math.floor(random()*colors.length)]
        cars.push({lane,phase:(i+phase+random()*.61)*length/count,color,suv:color!==gold&&random()<.29})
      }
    }
    for(const sign of [-1,1]){
      if(bay){
        for(let j=-2;j<=2;j++)lane(j*3.87,sign*(18.5+random()*6.3),sign>0?8.995:0)
      }else if(b.style==='tower'){
        // Northbound travels on the west side of the centerline.
        lane(-sign*1.83,sign*(7.3+random()*1.24))
      }else if(bk){
        for(const w of [4.24,7.18,10.48])lane(sign*w,sign*(17.6-w*.52+random()*1.2))
      }else{
        lane(sign*9.35,sign*16.8)
        lane(sign*12.9,sign*14.1)
        lane(sign*2.41,sign*14.5,6.635)
      }
    }
  }
  const material=new MeshStandardMaterial({roughness:.42,metalness:.19})
  material.name='Crossing traffic'
  material.onBeforeCompile=shader=>{
    shader.uniforms.bDark=night
    shader.vertexShader='attribute vec4 livery; varying vec4 vTrim;\n'+shader.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        if(livery.a>=32.)transformed=vec3(0.);
        vTrim=livery;
        if(livery.a==1.)vTrim.rgb*=instanceColor;
      `)
    shader.fragmentShader='uniform float bDark; varying vec4 vTrim;\n'+shader.fragmentShader
      .replace('#include <color_fragment>',`
        int finishId=int(vTrim.a+.5);
        diffuseColor.rgb=vTrim.rgb;
        if(finishId==4)totalEmissiveRadiance+=vec3(1.,.96,.84)*(.23+4.7*bDark);
        if(finishId==5)totalEmissiveRadiance+=vec3(1.,.016,.006)*(.08+.95*bDark);
        if(finishId==2||finishId==11)diffuseColor.rgb+=vec3(.034,.048,.077)*(1.-bDark);
      `).replace('#include <normal_fragment_maps>',`
        #include <normal_fragment_maps>
        if(finishId==2||finishId==11||finishId==1) {
          vec3 view=normalize(vViewPosition);
          vec3 ray=inverseTransformDirection(reflect(-view,normal),viewMatrix);
          float sky=smoothstep(-.1,.21,ray.y);
          float edge=1.-clamp(dot(view,normal),0.,1.);
          vec3 reflection=mix(vec3(.024,.028,.035),vec3(.27,.4,.58),sky);
          float gloss=finishId==1?.025+.09*edge:.14+.56*edge*edge;
          totalEmissiveRadiance+=reflection*gloss*(1.-.92*bDark);
        }
      `)
  }
  function batch(model:'sedan'|'suv',detail:1|2){
    const mesh=new InstancedMesh(passenger(model,detail),material,detail===2?cars.length:64)
    mesh.name=detail===2?'Distant bridge traffic':'Elevated '+model
    mesh.count=0
    mesh.setColorAt(0,colors[0])
    mesh.instanceMatrix.setUsage(DynamicDrawUsage)
    mesh.instanceColor!.setUsage(DynamicDrawUsage)
    mesh.castShadow=detail===1
    mesh.receiveShadow=true
    mesh.frustumCulled=false
    root.add(mesh)
    return mesh
  }
  const far=batch('sedan',2),sedan=batch('sedan',1),suv=batch('suv',1)
  const batches=[far,sedan,suv]
  const mat=new Matrix4(),p=new Vector3(),q=new Quaternion(),euler=new Euler(),unit=new Vector3()
  const near2=(spans[0]?.site.style==='tower'?(low?116:260):(low?65:125))**2
  const far2=(low?1200:2350)**2
  return {
    update(time:number,eye:Vector3){
      for(const mesh of batches)mesh.count=0
      for(const car of cars){
        const {speed,offset,lower,start,length}=car.lane
        let span=car.lane.span
        let x=start+((car.phase+speed*time)%length+length)%length
        if(second&&x>span.site.end){
          x+=second.site.start-span.site.end
          span=second
        }
        const b=span.site
        p.set(b.x+b.dx*x-b.dz*offset,grade(b,x)-lower,b.z+b.dz*x+b.dx*offset)
        const d=p.distanceToSquared(eye)
        if(d>far2)continue
        let broken=false
        for(const part of span.members)if(part.failed&&(b.style!=='tower'||part.y<12)&&Math.abs(x-part.station)<part.length*.5+3){broken=true;break}
        if(broken)continue
        const isSUV=car.suv
        const h=isSUV?fleet.suv.h:fleet.sedan.h
        const mesh=d>=near2?far:isSUV?suv:sedan
        const direction=Math.sign(speed)
        const slope=(grade(b,x+1.8)-grade(b,x-1.8))/3.6
        p.y+=h*.5+.022
        q.setFromEuler(euler.set(-direction*Math.atan(slope),Math.atan2(direction*b.dx,direction*b.dz),0,'YXZ'))
        unit.set(1,mesh===far?h/fleet.sedan.h:1,1)
        mat.compose(p,q,unit)
        mesh.setMatrixAt(mesh.count,mat)
        mesh.setColorAt(mesh.count++,car.color)
      }
      for(const mesh of batches){
        mesh.visible=mesh.count!==0
        if(mesh.visible)mesh.instanceMatrix.needsUpdate=mesh.instanceColor!.needsUpdate=true
      }
    },
    dispose(){
      for(const mesh of batches){mesh.dispose();mesh.geometry.dispose()}
      material.dispose()
    },
  }
}
