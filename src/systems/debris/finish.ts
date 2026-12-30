import {
  DataTexture, LinearFilter, LinearMipmapLinearFilter, MeshStandardMaterial, RepeatWrapping, ShaderChunk, SRGBColorSpace, Texture,
  TextureLoader, Vector2,
} from 'three'
import { rng } from '../../core/math'

// The same local Poly Haven scans are used for exposed floor plates and the
// crater surface. No texture generation or material switches on a collapse.
export function read(path: string, low:boolean, normal=false) {
  const t = typeof document === 'undefined' ? new Texture()
    : new TextureLoader().load(import.meta.env.BASE_URL+'materials/'+path+'.webp')
  t.name = path
  t.wrapS = t.wrapT = RepeatWrapping
  if (!normal) t.colorSpace = SRGBColorSpace
  t.anisotropy = low ? 2 : 4
  return t
}

export const Aggregate = 0, Steel = 1, Window = 2, Fines = 3, Timber = 4

// A tile of branching tension cracks. Store the fracture, crushed edges and
// dirt fan separately so the normal and albedo agree even as the mip changes.
function fractures() {
  const r=rng(589023), n=256, data=new Uint8Array(n*n*4)
  function trace(x:number,y:number,angle:number,length:number,width:number,depth:number) {
    const heading=angle
    for(let j=0;j<length;j++) {
      if(j%5===0)angle=heading*.32+angle*.68+(r()-.5)*1.07
      x+=Math.cos(angle)+(r()-.5)*.74
      y+=Math.sin(angle)+(r()-.5)*.74
      const w=width*(.6+.76*r())*(1-.82*j/length)
      const radius=Math.ceil(w+2)
      for(let i=-radius;i<=radius;i++)for(let k=-radius;k<=radius;k++) {
        const u=Math.floor(x)+i,v=Math.floor(y)+k
        const p=4*((u&255)+(v&255)*n)
        const d=Math.sqrt((u-x)**2+(v-y)**2)
        data[p]=Math.max(data[p],Math.min(1,w+.54-d)*255)
        data[p+1]=Math.max(data[p+1],(1-Math.abs(d-w)*.69)*255)
        data[p+2]=Math.max(data[p+2],(1-d/(w+2))*255)
      }
      if(depth>0&&r()<.061)
        trace(x,y,angle+(r()>.5?1:-1)*(.42+.81*r()),length*(.16+r()*.29),w*.72,depth-1)
    }
  }
  for(let i=0;i<12;i++)trace(n*r(),n*r(),r()*6.28,44+108*r(),.54+1.63*r(),2)
  const map=new DataTexture(data,n,n)
  map.name='Tension fractures'
  map.wrapS=map.wrapT=RepeatWrapping
  map.magFilter=LinearFilter
  map.minFilter=LinearMipmapLinearFilter
  map.generateMipmaps=map.needsUpdate=true
  return map
}

export function finishes(low:boolean) {
  const concrete = read('concrete_debris-diff',low)
  const grain = read('concrete_debris-nor',low,true)
  const rocks = read('rubble-diff',low)
  const breaks = read('rubble-nor',low,true)
  const cracks = fractures()
  const stone = new MeshStandardMaterial({
    vertexColors:true, map:concrete, normalMap:grain, normalScale:new Vector2(1.08,1.08),
    roughness:1, metalness:0,
  })
  stone.name = 'Crushed masonry • exposed steel • spandrel glass'
  stone.customProgramCacheKey = () => 'debris-salvage-v5'
  stone.onBeforeCompile = shader => {
    shader.uniforms.dStone = {value:rocks}
    shader.uniforms.dBreaks = {value:breaks}
    shader.uniforms.dCracks = {value:cracks}
    // Scale the texture in metres before rotation. The random offset depends
    // on dimensions alone, so the grain stays attached to a moving shard.
    shader.vertexShader = 'attribute float salvage, lip; varying vec3 dSurface;\n' + shader.vertexShader
      .replace('#include <morphtarget_vertex>',`
        #include <morphtarget_vertex>
        vec3 dSize = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        vec3 dWorldNormal = normalize(mat3(instanceMatrix)*(objectNormal/max(dSize*dSize,vec3(.000001))));
        dSurface = vec3(salvage,lip,dWorldNormal.y);
        vec3 dP = transformed * dSize;
        vec3 dN = abs(objectNormal);
        vec2 dFace = dN.y > max(dN.x,dN.z) ? dP.xz : dN.x > dN.z ? dP.zy : dP.xy;
        vec2 dOffset = fract(dSize.xy*vec2(1.573,2.337)+dSize.z*.831);
        vec2 dScale = salvage == 4.0 ? vec2(.23,3.7) : vec2(salvage == 3.0 ? .336 : .427);
        vMapUv = dFace*dScale + dOffset;
        vNormalMapUv = vMapUv;
      `)
    shader.fragmentShader = 'varying vec3 dSurface; uniform sampler2D dStone, dBreaks, dCracks;\n' + shader.fragmentShader
      .replace('#include <map_fragment>',`
        float dStock=dSurface.x;
        float dFines = 1.-step(.45,abs(dStock-3.));
        float dGlass = 1.-step(.45,abs(dStock-2.));
        float dSteel = 1.-step(.45,abs(dStock-1.));
        float dWood = step(3.5,dStock);
        vec3 dRock = texture2D(dStone,vMapUv).rgb;
        vec3 dGrit = texture2D(map,vMapUv).rgb;
        float grit = texture2D(map,vMapUv*3.77+vec2(.374,.097)).g;
        float dWeather = smoothstep(.142,.392,dRock.g*.69+grit*.31);
        vec3 dSplit = texture2D(dCracks,vMapUv*.647 + (dGrit.rb-.25)*.024).rgb;
        float dCrack = dSplit.r*(1.-max(dWood,dSteel));
        // Fine cement settles mostly on upward-facing surfaces. Keep the
        // broken edge rough even when the rest of the cast face is smooth.
        float dUp = smoothstep(.16,.89,dSurface.z);
        float dLip = 1.-smoothstep(.006,.043+dRock.g*.48,dSurface.y);
        float dPowder = dUp*smoothstep(.1,.43,dGrit.g*.68+dRock.g*.32);
        vec3 dBase = mix(dGrit,dRock,.24+.76*max(dFines,dLip));
        vec3 dGrey = vec3(dot(dBase,vec3(.27,.6,.13)));
        vec3 dAlbedo = clamp((mix(dGrey,dBase,.64)-.08)*2.34+.178,.087,1.29);
        dAlbedo *= (.56+1.73*grit)*(.89+.21*dWeather);
        vec3 dOxide = mix(vec3(.25,.12,.065),vec3(.81,.86,.91),dWeather);
        dAlbedo = mix(dAlbedo,dOxide,dSteel);
        dAlbedo = mix(dAlbedo,vec3(.51+1.87*dGrit.g),dWood);
        dAlbedo = mix(dAlbedo,vec3(.81+.22*dWeather),dGlass);
        diffuseColor.rgb *= dAlbedo;
      `)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        // Chalky fresh chips and clean metal breaks cut through the old
        // colouring. The edge coordinate follows the geometry on each face.
        diffuseColor.rgb += dLip * (.012+.15*grit) * mix(vec3(1.1,.98,.86),vec3(.83,.94,1.),dSteel);
        diffuseColor.rgb += dPowder * vec3(.113,.102,.089) * (1.-dGlass);
        diffuseColor.rgb *= 1.+(.37*dSplit.g-.46*dSplit.b)*(1.-dGlass);
        diffuseColor.rgb *= 1.-.938*dCrack;
        diffuseColor.rgb *= .39+.61*smoothstep(-.87,.26,dSurface.z);
      `)
      .replace('#include <roughnessmap_fragment>',`
        float roughnessFactor = mix(.91,.67-.43*dWeather,dSteel);
        roughnessFactor = mix(roughnessFactor,.094+.12*grit,dGlass);
        roughnessFactor = mix(roughnessFactor,.94,dCrack);
      `)
      .replace('#include <metalnessmap_fragment>',`
        float metalnessFactor = (.58*dGlass + dSteel*(.23+.59*dWeather)*(1.-.68*dPowder))*(1.-dCrack);
      `)
      .replace('#include <normal_fragment_maps>', ShaderChunk.normal_fragment_maps.replace(
        'mapN.xy *= normalScale;',`
          mapN = mix(mapN,texture2D(dBreaks,vNormalMapUv).xyz*2.-1.,.16+.84*max(dFines,dLip));
          mapN.xy *= normalScale*(1.-.99*dGlass-.89*dSteel-.8*dWood)*(1.-.44*dUp+.34*dLip+1.5*dSplit.b);
        `))
  }
  return { stone, dispose() {
    stone.dispose()
    for (const image of [concrete,grain,rocks,breaks,cracks]) image.dispose()
  } }
}
