// Shader expressions shared by opaque walls, distant silhouettes and volumes.
// The lower atmosphere hides the far end of the survey. In daylight, ease the
// first few kilometres and the upper floors above that layer. Denser weather,
// dusk and night keep the older, shorter sightline.
export function clarityGLSL(metres:string, density:string, altitude='0.'){
  return `(1.-.313*(1.-smoothstep(.00032,.000355,${density}))*(1.-smoothstep(3150.,5720.,${metres})*(1.-.41*${altitude})))`
}

export function airPathGLSL(metres:string, density='fogDensity'){
  return `(${metres}*mix(.43,1.04,smoothstep(500.,4900.,${metres}))*${clarityGLSL(metres,density)})`
}
