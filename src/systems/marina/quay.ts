import {DoubleSide, MeshStandardMaterial, RepeatWrapping, Texture, TextureLoader} from 'three'
import {Yard} from './shipyard'
const bronze=0xac906d,tar=0x363c3d,cap=0x92918c,ring=0xea5f1d

// Each unit is 3.1 m along X. Positive Z is towards the water.
export function railing(full:boolean,gate:boolean) {
  const g=new Yard()
  const marine=0x324445
  const w=1.55,h=1.247
  g.quad([-w,.22,-.43],[-w,.22,.12],[w,.22,.12],[w,.22,-.43],cap,4)
  g.quad([-w,.22,.12],[-w,-2.87,.12],[w,-2.87,.12],[w,.22,.12],0x746e61,4)
  if(!gate){
    g.tube([-w,h,-.16],[w,h,-.16],.061,marine,1,full?8:4)
    g.tube([-w,.17,-.16],[-w,h+.045,-.16],.068,marine,1,6,true)
  }
  if(full&&!gate){
    for(const y of [.348,1.059])g.tube([-w,y,-.16],[w,y,-.16],.037,marine,1,5)
    for(let i=0;i<13;i++) {
      const x=-w+(i+1)*3.1/14
      g.tube([x,.33,-.16],[x,i%2===0?h:1.06,-.16],.017,marine,1,4)
    }
    g.tube([-w,.18,-.16],[-w,.33,-.16],.144,tar,1,8,true,.092)
    g.tube([-w,h+.018,-.16],[-w,h+.095,-.16],.094,bronze,1,8,true,.042)
    g.tube([-w,0,.126],[w,0,.126],.067,0x5b5447,4,5)
    for(const x of [-1,0,1])g.tube([x,.223,-.463],[x,.223,.121],.012,tar,0,4)
  }
  if(gate) {
    for(const x of [-.41,.41]) {
      g.tube([x,.16,-.153],[x,.337,-.153],.109,tar,1,full?9:4,true)
      g.tube([x,.327,-.153],[x,.417,-.153],.144,bronze,1,full?9:4,true)
    }
    if(full){
      for(const x of [-1.11,1.11]){
        g.tube([x,-3.15,.258],[x,.038,.258],.19,tar,4,9,true)
        for(const y of [-1.32,-.94,-.51])g.tube([x,y,.215],[x,y+.096,.215],.238,tar,0,11,true)
      }
    }
  }
  return g.shape()
}

export function post() {
  const g=new Yard()
  g.tube([0,-2.36,0],[0,1.38,0],.231,tar,4,10,true)
  g.tube([0,1.38,0],[0,1.665,0],.26,0xd5d8ce,0,10,true,.028)
  g.tube([0,.641,0],[0,.89,0],.236,ring,1,10)
  g.tube([0,-.68,0],[0,-.24,0],.267,0x252424,4,12,true)
  return g.shape()
}

export function maritime(light={value:1}) {
  const paint=new MeshStandardMaterial({vertexColors:true,roughness:.46,side:DoubleSide})
  paint.name='Marine finishes'
  const probe=typeof document==='undefined'?new Texture():new TextureLoader().load(import.meta.env.BASE_URL+'traffic/street.webp')
  probe.wrapS=RepeatWrapping
  paint.addEventListener('dispose',()=>probe.dispose())
  paint.onBeforeCompile=s=>{
    s.uniforms.portProbe={value:probe}
    s.uniforms.portSun=light
    s.vertexShader='attribute float finish;varying float shipFinish;varying vec3 shipPoint;\n'+s.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      shipFinish=finish; shipPoint=position;
    `)
    s.fragmentShader='uniform sampler2D portProbe;uniform float portSun;varying float shipFinish;varying vec3 shipPoint;\n'+s.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec3 v=normalize(vViewPosition);
      float angle=1.-clamp(dot(v,normal),0.,1.);
      vec3 reflection=inverseTransformDirection(reflect(-v,normal),viewMatrix);
      float sky=clamp(reflection.y+.34,0.,1.);
      float nearView=1.-smoothstep(52.,164.,length(vViewPosition));
      vec3 q=shipPoint;
      if(shipFinish>.5&&shipFinish<1.5) {
        roughnessFactor=.28;
        metalnessFactor=.72;
        diffuseColor.rgb*=.962+.44*sky;
      } else if(shipFinish>1.5&&shipFinish<2.5){
        // The sharp harbour reflection inherits day/night luminance from
        // the renderer's environment. Dark laminate underneath the glass.
        roughnessFactor=.089;
        metalnessFactor=.31;
        vec2 port=vec2(atan(reflection.x,reflection.z+.000001)*.15915494+.5,.505+asin(clamp(reflection.y,-1.,1.))*.31831);
        port.x+=.0026*sin(12.*q.y+.34*q.z)+q.z*.0021;
        vec3 sampleRGB=textureLod(portProbe,port,1.05+2.7*(1.-nearView)).rgb;
        vec3 portHDR=(exp2(sampleRGB*7.96875)-1.)*.035714;
        diffuseColor.rgb*=vec3(.15,.274,.40)+portHDR*vec3(.64,.89,.98);
        totalEmissiveRadiance+=portHDR/(1.+portHDR*.71)*vec3(.52,.681,.79)*(.087+.34*angle)*portSun;
      } else if(shipFinish>2.5) {
        float grain=fract(dot(fract(floor(q*vec3(113.,77.,69.))*.157),vec3(39.2,51.16,76.92)));
        float salt=sin(11.*q.x+sin(24.*q.y))*.25+.41*sin(27.*q.z+8.*q.y);
        diffuseColor.rgb*=1.+nearView*((grain-.5)*.36+salt*.20);
        if(shipFinish<3.5) {
          float board=abs(fract(q.x*7.15)-.5);
          float joint=abs(fract((q.z+floor(q.x*7.15)*1.46)*.287)-.5);
          diffuseColor.rgb*=1.-nearView*.67*(1.-smoothstep(.012,.042,min(board,joint)));
          roughnessFactor=.68;
        }else {
          float tide=1.-smoothstep(-1.93,-.85,q.y+salt*.37);
          diffuseColor.rgb*=1.-.58*tide;roughnessFactor=.82-.43*tide;
          diffuseColor.rgb*=vec3(.98,.99,.93)-vec3(.09,.02,.13)*tide;
        }
      }else {
        roughnessFactor=.35;
        float streak=fract(15.31*sin(floor(dot(q.xz,vec2(92.,79.)))))-.5;
        float patina=fract(128.77*sin(dot(floor(q*136.),vec3(37.41,45.11,74.7))))-.5;
        diffuseColor.rgb*=(.72+.24*smoothstep(-.15,2.5,q.y))+nearView*(.054*streak+.052*patina);
        roughnessFactor+=.081*patina;
      }
    `)
  }
  return paint
}
