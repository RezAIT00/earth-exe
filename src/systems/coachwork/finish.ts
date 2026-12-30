import { MeshPhysicalMaterial, type Material } from 'three'

/** Reuse the live simulation's wheel, suspension and damage vertex program,
 * atlas, weather uniforms, light controls and reflection probe. Layer a real
 * clearcoat BRDF over painted panels only. No additional mesh submissions. */
export function finish(original:Material) {
  const mat=new MeshPhysicalMaterial({
    transparent:true,depthWrite:true,clearcoat:1,clearcoatRoughness:.148,
    envMapIntensity:1.12,roughness:1,metalness:1,
  })
  mat.name='Coachwork clearcoat, optics and trim'
  mat.customProgramCacheKey=()=>original.customProgramCacheKey()+'-coachwork-1'
  mat.onBeforeCompile=(shader,renderer)=>{
    original.onBeforeCompile(shader,renderer)
    shader.fragmentShader=shader.fragmentShader.replace('#include <lights_physical_fragment>',`
      if(paint) {
        metalnessFactor=.419;
        roughnessFactor=max(.125,roughnessFactor+.026);
      }
      if(finishCode==17. || finishCode==18. || finishCode==19.) {
        roughnessFactor=.108;
        metalnessFactor=.29;
      }
      #include <lights_physical_fragment>
      material.clearcoat*=paint ? (1.-wear*.79)*(1.-abrasion) : 0.;
    `).replace('#include <opaque_fragment>',`
      if(windowPane) {
        diffuseColor.a=clamp(diffuseColor.a+.024*trafficWet,.49,.87);
        outgoingLight*=vec3(.69,.77,.85);
      }
      // Thin, lightly tinted lens over a physically separate reflector bowl.
      if(finishCode==17. || finishCode==18. || finishCode==19.) {
        vec3 toEye=normalize(vViewPosition);
        vec3 ray=inverseTransformDirection(reflect(-toEye,normal),viewMatrix);
        float grazing=pow(1.-abs(dot(normal,toEye)),3.);
        vec3 street=streetProbe(ray,1.72);
        outgoingLight=outgoingLight*.56+street*(.32+.51*grazing);
        if(finishCode!=19.)diffuseColor.a=(finishCode==18.?.43:.19)+.27*grazing;
      }
      if(finishCode==20.)outgoingLight+=vec3(.027,.075,.106)*(1.-wear);
      if(tyre || finishCode==3. || finishCode==14.) {
        if(vSurface.z!=0.)outgoingLight*=.96-.59*smoothstep(.12,.32,p.y-vSurface.y);
      }
      #include <opaque_fragment>
    `)
  }
  return mat
}
