import * as T from 'three'

// Real timber and cast metal share a material so even the hardware nearest
// the viewer costs one additional draw. Lamps use local emission only.
function marks() {
  if(typeof document==='undefined')return new T.Texture()
  const canvas=document.createElement('canvas')
  canvas.width=128;canvas.height=512
  const g=canvas.getContext('2d')!
  g.fillStyle='#dec995'
  g.fillRect(0,0,128,512)
  g.textAlign='center'
  g.fillStyle='#2e2924'
  g.strokeStyle='#635641'
  for(let row=0;row<4;row++) {
    const y=row*128
    g.strokeRect(4,y+4,120,120)
    g.font='bold 19px sans-serif'
    g.fillText('E V N',64,y+30)
    g.font='bold 34px monospace'
    g.fillText(String(4167+219*row),64,y+69)
    for(let k=0;k<21;k++)g.fillRect(15+k*4.8,y+82,k*21%5*.7+1,18)
    g.font='bold 11px monospace'
    g.fillText('DIST  '+(21+row),64,y+115)
  }
  const tex=new T.CanvasTexture(canvas)
  tex.colorSpace=T.SRGBColorSpace
  return tex
}

export function finish(low:boolean) {
  function load(name:string) {
    const tex=typeof document==='undefined'?new T.Texture():
      new T.TextureLoader().load(import.meta.env.BASE_URL+'utilities/'+name+'.webp')
    tex.wrapS=tex.wrapT=T.RepeatWrapping
    tex.anisotropy=low?2:4
    return tex
  }
  const grain=load('rough'),relief=low?null:load('normal'),tags=marks()
  grain.colorSpace=T.SRGBColorSpace
  const night={value:0}
  const material=new T.MeshStandardMaterial({map:grain,normalMap:relief,vertexColors:true})
  const depth=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking})
  // Fit and remove options identically in the colour and shadow passes.
  const inputs='attribute vec2 component; attribute vec4 variation;\n'
  const mask=`
    #include <begin_vertex>
    float gear=component.x;
    if((gear==5.)!=(variation.y<0.) || (gear==1. && variation.y!=1.) || (gear==2. && variation.y!=2.) ||
       (gear==3. && variation.w<.5) || (gear==4. && variation.z<.5)) transformed=vec3(0.);
  `
  depth.onBeforeCompile=s=>{
    s.vertexShader=inputs+s.vertexShader.replace('#include <begin_vertex>',mask)
  }
  material.onBeforeCompile=s=>{
    s.uniforms.uNight=night
    s.uniforms.uTag={value:tags}
    const varying='varying vec4 vSurface;\n'
    s.vertexShader=inputs+varying+s.vertexShader.replace('#include <begin_vertex>',mask+`
      vSurface=vec4(component.y,variation.x,position.y,variation.w);
      if(component.y==1.) {
        vMapUv+=vec2(variation.x,3.14*variation.x);
        #ifdef USE_NORMALMAP
          vNormalMapUv=vMapUv;
        #endif
      }
    `)
    s.fragmentShader=varying+'uniform float uNight; uniform sampler2D uTag;\n'+s.fragmentShader
      .replace('#include <map_fragment>',`
        float surface=vSurface.x;
        if(surface==1.) {
          vec3 bark=texture2D(map,vMapUv).rgb;
          float foot=smoothstep(.025,.66,vSurface.z);
          // Water stains and age along the end grain.
          diffuseColor.rgb*=bark*mix(.36,1.,foot)*(.79+.39*vSurface.y);
          diffuseColor.rgb*=mix(vec3(.81,.72,.58),vec3(1.),foot);
        } else if(surface==4.) {
          vec3 weather=texture2D(map,vMapUv+vec2(vSurface.y,0.)).rgb;
          diffuseColor.rgb*=.81+.51*weather;
          float rim=smoothstep(7.86,8.23,vSurface.z)*(1.-smoothstep(8.21,8.23,vSurface.z));
          diffuseColor.rgb*=mix(vec3(1.),vec3(.59,.31,.19),rim*(1.-smoothstep(.035,.12,weather.g)));
        } else if(surface==6.) {
          vec2 label=vec2(vMapUv.x,(vMapUv.y+floor(vSurface.y*4.))*.25);
          diffuseColor.rgb=texture2D(uTag,label).rgb;
        }
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor=surface==0.?.54:surface==1.?.93:surface==2.?.19:
          surface==3.?.32:surface==4.?.43:.74;
      `)
      .replace('#include <metalnessmap_fragment>',`
        float metalnessFactor=surface==0.?.56:surface==4.?.26:0.;
      `)
      .replace('#include <normal_fragment_maps>',`
        if(surface==1.) {
          #include <normal_fragment_maps>
        }
      `)
      .replace('#include <emissivemap_fragment>',`
        if(surface==3. && vSurface.w>=0.) totalEmissiveRadiance=vec3(4.9,3.1,1.4)*uNight;
      `)
  }
  return {material,depth,night,dispose(){
    material.dispose();depth.dispose();grain.dispose();relief?.dispose();tags.dispose()
  }}
}
