/** The same deposit crosses the road surface, lots, sand and forest floor.
 * A narrow dry patch near water restricts the crater mesh. Airborne debris
 * can still be carried far past the closest section of coastline. */
export function ashRadius(radius:number,impactRadius:number){
  return Math.max(radius*1.837,Math.min(impactRadius*.698,radius*3.7))
}

export const ejecta=/* glsl */`
  float ashNoise(vec2 p){
    // Value noise on a rotated lattice. The scale is measured in metres.
    vec2 k=floor(p);
    vec2 t=fract(p);t=t*t*(3.-2.*t);
    vec4 s=vec4(k.x,k.x+1.,k.x,k.x+1.)+vec4(k.y,k.y,k.y+1.,k.y+1.)*147.;
    vec4 q=fract(s*.1031);
    q*=q+33.33;
    q=fract(q*(q+q));
    return mix(mix(q.x,q.y,t.x),mix(q.z,q.w,t.x),t.y);
  }
  float ashCover(vec2 world,vec4 cut){
    vec2 delta=world-cut.xy;
    float sq=dot(delta,delta);
    // Keep fragment discard out of value-returning functions on ANGLE/D3D.
    if(sq<cut.z)return 2.;
    if(sq*cut.w*cut.w>1.35)return 0.;
    float dist=sqrt(sq);
    vec2 heading=delta/max(.001,dist);
    vec2 other=mat2(.775,.632,-.632,.775)*world;
    float broad=ashNoise(other*.099+3.28);
    float grain=ashNoise(world*.476-6.811);
    float chips=ashNoise(other*3.88);
    float tails=ashNoise(heading*21.+delta*.054);
    float rays=ashNoise(heading*56.+other*.056);
    float broken=.118*(broad-.5)+.095*(grain-.5)+.074*(chips-.5);
    if(cut.w<0.){
      // Fine pale streaks trail across a dense layer of carbon. Advect
      // them radially with a slow curl so the edge breaks up over blocks.
      vec2 drift=mat2(.819,.573,-.573,.819)*delta;
      float advect=ashNoise(drift*.023+1.51);
      float lane=ashNoise(heading*73.+drift*.048+1.92*advect+vec2(.72*broad,.37*grain));
      float t=-dist*cut.w;
      float wash=t+.55*broken+.182*(tails-.5)+.142*(rays-.5)+.24*(advect-.5);
      float charred=1.-smoothstep(.216,1.088,wash+.115*(lane-.5));
      float powder=.692+.113*grain+.091*chips+.104*broad-.225*max(0.,.59-lane);
      float hot=1.-smoothstep(.79,1.46,dist*.704/max(.1,sqrt(cut.z))+broken);
      return min(1.,max(hot,charred*powder));
    }
    float front=dist*cut.w+broken+.18*(tails-.5)+.128*(rays-.5);
    float jet=(.62+.21*grain+.17*chips)*(1.-smoothstep(.32,1.014,front));
    float heated=1.-smoothstep(.81,1.21,dist*.704/sqrt(cut.z)+broken);
    return min(1.,max(heated,jet));
  }
  vec3 ashTint(vec3 surface,float amount,vec2 world) {
    if(amount<.002)return surface;
    float l=dot(surface,vec3(.24,.63,.13));
    float grains=.68*ashNoise(world*1.462)+.32*ashNoise(world*5.387);
    float dust=clamp(.173+.89*grains+.587*(l-.115),.156,1.);
    vec3 ash=mix(vec3(.202,.133,.086),vec3(.066,.048,.039),smoothstep(.28,.89,amount));
    ash*=dust*(.688+.37*min(1.,l*6.));
    return mix(surface,ash,smoothstep(.01,.958,amount));
  }
`
