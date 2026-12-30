import {
  DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, ShaderMaterial,
  UniformsLib, UniformsUtils, type Texture
} from 'three'

// Contact occlusion, crushed stone at a landing and the scoured strip all
// share one batch. The strip samples in distance along the path so its
// streaks stay locked to the pavement as it gets longer.
export function tracks(stone: {value: Texture}, capacity: number) {
  const geometry = new PlaneGeometry(2,2).rotateX(-Math.PI/2)
  const marks = new InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(DynamicDrawUsage)
  geometry.setAttribute('stoneMark',marks)
  const day = {value:1}
  const material = new ShaderMaterial({
    transparent:true, depthWrite:false, polygonOffset:true, polygonOffsetFactor:-1, polygonOffsetUnits:-1,
    uniforms:{...UniformsUtils.clone(UniformsLib.fog), stoneScan:stone, daylight:day}, fog:true,
    vertexShader: /* glsl */ `
      #include <fog_pars_vertex>
      attribute vec4 stoneMark;
      varying vec2 stamp;
      varying vec4 traceData;
      void main() {
        stamp = position.xz;
        traceData = stoneMark;
        vec4 mvPosition = modelViewMatrix*instanceMatrix*vec4(position,1.);
        gl_Position = projectionMatrix*mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      #include <fog_pars_fragment>
      uniform sampler2D stoneScan;
      uniform float daylight;
      varying vec2 stamp;
      varying vec4 traceData;
      void main() {
        float weight = traceData.y;
        vec3 ink = vec3(.006,.005,.005);
        if (traceData.x < .5) {
          float r2 = dot(stamp,stamp);
          weight *= (1.-smoothstep(.04,1.,r2))*exp(-1.85*r2);
        } else {
          bool streak = traceData.x > 1.5;
          vec2 ground = vec2(stamp.x,traceData.z+stamp.y*traceData.w);
          vec3 gravel = texture2D(stoneScan,ground*2.27).rgb;
          float grit = texture2D(stoneScan,ground*8.5).g;
          float drag = texture2D(stoneScan,ground*vec2(6.9,.39)).g;
          float rough = (gravel.r-.21)*.83+(grit-.14)*.88;
          float bend = stamp.x + .093*sin(ground.y*6.2) + .52*(drag-.14);
          float radius = streak ? abs(bend) : length(stamp);
          float dist = radius+rough;
          float rim = 1.-smoothstep(.03,.23,abs(dist-.69));
          float furrow = smoothstep(.075,.25,drag*.75+grit*.25);
          float exposure = streak ? .16+.78*furrow : .23+.6*rim;
          ink = mix(vec3(.014,.011,.009),vec3(.19,.16,.12),exposure)*(.28+2.3*gravel.g+2.1*grit);
          ink *= mix(vec3(.065,.078,.12),vec3(1.),daylight);
          weight *= 1.-smoothstep(.58,.94,dist);
          weight *= 1.-smoothstep(.86,1.,radius);
          if (!streak) weight *= 1.-smoothstep(.79,1.,length(stamp));
          else {
            // Successive high spots crush islands of dark asphalt, exposing
            // lighter grit. Only the sharpest corners cut long pale scores.
            float wear = texture2D(stoneScan,ground*vec2(.58,.83)).g;
            float nick = texture2D(stoneScan,ground*vec2(12.1,.56)).r;
            float split = smoothstep(.17,.36,nick+.17*grit);
            ink += vec3(.19,.168,.144)*split*(.09+.91*daylight);
            weight *= .24+.76*smoothstep(.058,.197,wear+.38*grit-.095*radius);
            weight *= 1.-smoothstep(.41,.96,abs(stamp.x)+.48*(.16-wear));
          }
        }
        if (weight < .003) discard;
        gl_FragColor = vec4(ink,weight);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `
  })
  const mesh = new InstancedMesh(geometry,material,capacity)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.name = 'Boulder / contact and striations'
  mesh.renderOrder = 3
  const m = new Matrix4()
  return {mesh, begin(daylight: number) { mesh.count = 0; day.value = daylight },
    mark(kind: number, opacity: number, x: number, y: number, z: number, dx: number, dz: number,
      width: number, length: number, offset=0, scale=1) {
      if (opacity < .005 || mesh.count >= capacity) return
      const i = mesh.count++
      m.set(dz*width,0,dx*length,x, 0,1,0,y, -dx*width,0,dz*length,z, 0,0,0,1)
      mesh.setMatrixAt(i,m)
      marks.setXYZW(i,kind,opacity,offset,scale)
    },
    end() {
      marks.clearUpdateRanges()
      marks.addUpdateRange(0,mesh.count*4)
      marks.needsUpdate = true
    },
    dispose() { geometry.dispose(); material.dispose(); mesh.dispose() }
  }
}
