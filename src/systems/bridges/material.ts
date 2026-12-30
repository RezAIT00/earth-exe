import { BackSide, DoubleSide, MeshStandardMaterial, RepeatWrapping, ShaderMaterial, SRGBColorSpace, Texture, TextureLoader, UniformsLib, UniformsUtils } from 'three'
import { Finish, OUTAGE } from './model'

/** Analytic pixel coverage avoids shimmering when a line is much thinner
 * than a pixel. Pass width times clip.w to undo perspective interpolation. */
export function strands(dark:{value:number}){
  const height={value:720}
  const material=new ShaderMaterial({
    name:'Bridge cables',vertexColors:true,transparent:true,side:DoubleSide,depthWrite:false,fog:true,
    uniforms:{...UniformsUtils.clone(UniformsLib.fog),bHeight:height,bNight:dark},
    vertexShader:`
      #include <fog_pars_vertex>
      uniform float bHeight;
      varying vec2 vEdge;
      varying vec3 vCable;
      void main(){
        vec4 mvPosition=modelViewMatrix*vec4(position,1.);
        vec4 clip=projectionMatrix*mvPosition;
        vec3 t=mat3(modelViewMatrix)*normal;
        vec2 direction=normalize(t.xy*clip.w+mvPosition.xy*t.z+vec2(.00001));
        vec2 across=vec2(-direction.y,direction.x);
        float yScale=projectionMatrix[1][1];
        float px=abs(uv.x)*bHeight*.5*yScale/max(.01,abs(clip.w));
        float edge=sign(uv.x)*(px+.75);
        clip.xy+=across*(edge*2.*clip.w/bHeight)*vec2(projectionMatrix[0][0]/yScale,1.);
        vEdge=vec2(edge,px)*clip.w;
        vCable=color;
        gl_Position=clip;
        #include <fog_vertex>
      }
    `,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform float bNight;
      varying vec2 vEdge;
      varying vec3 vCable;
      void main(){
        vec2 edge=vEdge*gl_FragCoord.w;
        float r=edge.y;
        float coverage=clamp(min(2.*r,r+.5-abs(edge.x)),0.,1.);
        float k=edge.x/max(.65,r);
        float glint=exp(-7.*(k-.27)*(k-.27));
        gl_FragColor=vec4(vCable*(.71+.47*glint-.22*k*k)*(1.-.91*bNight),coverage);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  })
  material.forceSinglePass=true
  return {material,height}
}

export function surfaceKit(low:boolean) {
  const url=import.meta.env?.BASE_URL??'./'
  function read(path:string,color=true){
    const tex=typeof document==='undefined'?new Texture():new TextureLoader().load(url+path+'.webp')
    tex.wrapS=tex.wrapT=RepeatWrapping
    tex.anisotropy=low?2:4
    if(color)tex.colorSpace=SRGBColorSpace
    return tex
  }
  const stone=read('bridges/diff'),bump=read('bridges/nor_gl',false)
  const asphalt=read('materials/worn_asphalt-diff')
  const dark={value:0},wet={value:0},clock={value:0}
  const material=new MeshStandardMaterial({vertexColors:true,side:DoubleSide,map:stone,normalMap:bump})
  material.shadowSide=BackSide
  material.name='River crossings | masonry and enamel'
  material.onBeforeCompile=program=>{
    Object.assign(program.uniforms,{bNight:dark,bRain:wet,bTime:clock,bPaving:{value:asphalt}})
    program.vertexShader='attribute float bridgeKind; varying float vBridgeKind, vElevation; uniform float bTime, bRain;\n'+program.vertexShader
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vBridgeKind=bridgeKind;
        vElevation=position.y;
        if(bridgeKind==${Finish.Flag}.||bridgeKind==${Finish.Union}.||bridgeKind==${Finish.London}.){
          float gust=bTime*(3.1+2.2*bRain)-uv.x*8.+uv.y*.3;
          transformed+=vec3(.12*sin(gust),.11*sin(gust+.9),.21*cos(gust))*uv.x;
        }
      `)
    program.fragmentShader=`
      varying float vBridgeKind,vElevation;
      uniform float bNight,bRain,bTime;
      uniform sampler2D bPaving;
      float score(vec2 p) { return fract(52.982*fract(dot(p,vec2(.06711,.00583)))); }
    `+program.fragmentShader.replace('#include <map_fragment>',`
      int k=int(vBridgeKind+.5);
      bool outage=k>=${OUTAGE};
      if(outage)k-=${OUTAGE};
      vec2 metres=vMapUv;
      vec2 courses=metres/vec2(4.54,6.31);
      float m=.24,rough=.63;
      float normalAmount=0.;
      vec3 granite=texture2D(map,courses).rgb;
      float grain=granite.g-.30;
      float grime=texture2D(map,metres.yx*vec2(.052,.087)).g;
      if (k==${Finish.Stone}) {
        normalAmount=.42;
        rough=.92; m=.0;
        float damp=1.-smoothstep(-.7,3.5,vElevation);
        vec2 block=metres/vec2(1.7,.631);
        block.x+=.42*mod(floor(block.y),2.);
        float patina=score(floor(block));
        float weather=texture2D(bPaving,metres*vec2(.063,.027)).r;
        diffuseColor.rgb*=mix(granite*2.73,vec3(.96),.47) * (.82+.19*patina+.33*(grime-.33)+.72*weather);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.48,.51,.43),damp);
        float high=max(0.,vElevation-34.);
        float spot=abs(fract(metres.x/8.+.5)-.5)*8./(1.08+high*.086);
        float spill=exp(-spot*spot)*exp(-high*.026)*smoothstep(34.,39.,vElevation);
        float cornice=smoothstep(72.,75.,vElevation)*(1.-smoothstep(75.,82.,vElevation));
        totalEmissiveRadiance+=diffuseColor.rgb*bNight*vec3(1.,.75,.45)*(.036+.44*spill+.21*cornice);
      } else if(k==${Finish.Shell}||k==${Finish.Screen}){
        rough=.68-.18*bRain;m=.037;normalAmount=.137;
        float splash=1.-smoothstep(-1.68,.2,vElevation);
        float fade=1.-smoothstep(.65,1.9,length(fwidth(metres)));
        float course=abs(fract(metres.y*1.63)-.5);
        float seam=(1.-smoothstep(.008,.027,course))*fade;
        diffuseColor.rgb*=(1.+.45*grain+.32*(grime-.32)-.094*seam)*(1.-.48*splash);
        float wash=.5+.5*cos(metres.x*2.937);
        float up=exp(-.71*abs(3.13-vElevation));
        float bloom=(.46+.35*wash)*up+.087;
        if(k==${Finish.Screen}){
          vec2 diag=vec2(metres.x+metres.y,metres.x-metres.y)*3.07;
          vec2 fret=abs(fract(diag)-.5);
          float cut=smoothstep(.067,.104,min(fret.x,fret.y));
          float weave=mix(cut,.641,smoothstep(.31,1.29,length(fwidth(diag))));
          diffuseColor.rgb*=1.-.87*weave;
          bloom+=.11*(1.-weave);
        }
        totalEmissiveRadiance+=diffuseColor.rgb*bNight*vec3(1.,.608,.26)*bloom;
      } else if(k==${Finish.Road} || k==${Finish.Stripe}) {
        vec3 paving=texture2D(bPaving,metres/5.6).rgb;
        float dust=1.+.1*grain+.2*(grime-.26);
        if(k==${Finish.Road}){
          float lane=abs(fract((metres.y+.31)/3.2)-.5);
          float wear=1.-smoothstep(.017,.097,abs(lane-.27));
          float joints=smoothstep(.043,.093,abs(fract(metres.x/19.)-.5)*19.);
          diffuseColor.rgb*=mix(vec3(.71),paving*4.15,.67)*dust*(1.-.16*wear)*(.48+.52*joints);
        }else diffuseColor.rgb*=dust;
        rough=.86-.47*bRain; m=.0;
      } else if(k==${Finish.Timber}){
        float board=floor(metres.x*6.);
        float shade=score(vec2(board,1.));
        vec2 plank=abs(fract(metres*vec2(6.,.4))-.5);
        float seam=1.-smoothstep(.444,.5,plank.x);
        float cover=1.-smoothstep(.4,1.5,fwidth(metres.x)*6.);
        float grainLine=texture2D(bPaving,metres*vec2(4.1,.12)).r;
        diffuseColor.rgb*=(.75+1.6*grainLine+.32*grain+.32*grime)*mix(1.,(.53+.47*seam)*(.8+.4*shade),cover);
        m=.0;rough=.75;
      } else if(k==${Finish.Lamp}||k==${Finish.Marker}){
        float pulse=k==${Finish.Marker}?step(.05,sin(bTime*3.25)):1.;
        totalEmissiveRadiance+=diffuseColor.rgb*(.4+5.8*bNight)*pulse;
      } else if(k==${Finish.Glass}){
        m=.36; rough=.18;
        // Sash bars, individual shades and cooler LED-lit bays. Integrate
        // their coverage once the horizontal spacing falls below a pixel.
        vec2 panel=metres*vec2(1.91,1.23);
        vec2 pixel=max(vec2(.001),fwidth(panel));
        vec2 grid=abs(fract(panel)-.5);
        vec2 lit=clamp((.452-grid)/pixel+.5,0.,1.);
        lit=mix(lit,vec2(.904),smoothstep(.48,1.1,pixel));
        float pane=lit.x*lit.y;
        float bay=score(floor(metres/vec2(1.97,3.91)));
        float blind=.58+.42*smoothstep(.01,.54,bay);
        float gradient=.76+.29*grid.y;
        vec3 filament=mix(vec3(.971,.575,.232),vec3(.62,.661,.642),.52*smoothstep(.56,.89,bay));
        diffuseColor.rgb*=.36+.64*pane;
        totalEmissiveRadiance+=filament*(.106+pane*blind*gradient)*bNight;
      } else if(k==${Finish.Union}||k==${Finish.London}){
        vec2 p=metres*2.-1.;
        vec3 cloth=vec3(.814,.828,.79),red=vec3(.545,.018,.027);
        float bias=abs(abs(p.x)-abs(p.y));
        float crossDist=min(abs(2.*p.x),abs(p.y));
        if(k==${Finish.Union}){
          cloth=mix(cloth,vec3(.019,.046,.122),smoothstep(.17,.197,bias));
          float diag=abs(abs(p.x)-abs(p.y)-.039*sign(p.x*p.y));
          cloth=mix(cloth,red,1.-smoothstep(.048,.08,diag));
          cloth=mix(cloth,vec3(.86),1.-smoothstep(.31,.344,crossDist));
        }
        diffuseColor.rgb=mix(cloth,red,1.-smoothstep(.184,.205,crossDist));
        m=0.;rough=.89;
      } else if(k==${Finish.Slate}){
        vec2 tile=metres/vec2(.37,.259);
        tile.x+=.5*mod(floor(tile.y),2.);
        float blend=1.-smoothstep(.13,.77,length(fwidth(tile)));
        float bed=smoothstep(.01,.106,fract(tile.y))*smoothstep(.008,.06,fract(tile.x));
        diffuseColor.rgb*=.95+.31*grain+.76*grime+blend*(.15*score(floor(tile))-.5*(1.-bed));
        rough=.71-.26*bRain;m=.08;
      } else if(k==${Finish.Flag}){
        float stripe=floor(metres.y*13.);
        diffuseColor.rgb=mix(vec3(.57,.018,.026),vec3(.91,.88,.77),mod(stripe,2.));
        if(metres.x<.413 && metres.y<.5385){
          vec2 cell=metres*vec2(14.5,16.7);
          cell.x+=.5*mod(floor(cell.y),2.);
          float star=1.-smoothstep(.12,.23,length(fract(cell)-.5));
          diffuseColor.rgb=mix(vec3(.018,.046,.128),vec3(.88),star);
        }
        m=0.;rough=.9;
      } else if(k==${Finish.Hillside}){
        m=.0; rough=.96;
        float foliage=texture2D(bPaving,metres/67.).r;
        float brush=texture2D(bPaving,metres/19.).r;
        float grove=smoothstep(.084,.23,texture2D(bPaving,metres/244.).r);
        vec3 scrub=mix(vec3(.122,.102,.073),mix(diffuseColor.rgb,vec3(.026,.061,.036),grove),smoothstep(-.5,13.,vElevation));
        diffuseColor.rgb=scrub*(.27+2.1*foliage+2.22*brush);
      } else if(k==${Finish.Cement}){
        normalAmount=.1; m=.0;rough=.88;
        diffuseColor.rgb*=.78+.26*grain+.58*grime;
      } else {
        float paint=(k==${Finish.Wire}?.09:.32);
        diffuseColor.rgb*=1.+paint*(grain+grime-.28);
        m=k==${Finish.Brass}?.66:.34;
        rough=.51+.21*grain-.15*bRain;
        if(k==${Finish.Steel})normalAmount=.06;
        if(k==${Finish.BlueChain}||k==${Finish.TrimLight}){
          float led=.69+.22*sin(metres.x*.82+.48)+.09*sin(metres.x*.64);
          vec3 color=k==${Finish.BlueChain}?vec3(.017,.072,.159):vec3(.53,.58,.65);
          totalEmissiveRadiance+=color*bNight*led*(.60+.81*diffuseColor.g);
        }
      }
      if(outage)totalEmissiveRadiance=vec3(0.);
      diffuseColor.rgb*=1.-.1*bRain;
    `).replace('#include <roughnessmap_fragment>','float roughnessFactor=rough;')
      .replace('#include <metalnessmap_fragment>','float metalnessFactor=m;')
      .replace('#include <normal_fragment_maps>',`
        vec3 relief=texture2D(normalMap,courses).xyz*2.-1.;
        normal=normalize(tbn*vec3(relief.xy*normalAmount,1.));
        if(k==${Finish.Hillside})normal=normalize(mix(normal,viewMatrix[1].xyz,.56));
      `)
  }
  return {material,dark,wet,clock,dispose(){material.dispose();stone.dispose();bump.dispose();asphalt.dispose()}}
}
