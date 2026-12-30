import * as THREE from 'three'

// Local +Z is the bow. Cross sections are in metres. A single indexed
// vertex-colour batch carries the painted, metallic, glass and lit surfaces.
type P=[number,number,number]
const hull=0x183150, paint=0xe0e3dd, deck=0x737d7e, rubber=0x151c22, band=0x217889
const steel=0xbcc8c9, glass=0x1b3241, shadow=0x46515a, safety=0xe95020

export function launchGeometry(fittings:boolean, low:boolean) {
  const pos:number[]=[], rgb:number[]=[], index:number[]=[], finishes:number[]=[]
  const tint=new THREE.Color()
  function patch(a:P,b:P,c:P,d:P,color:number,lamp=0) {
    tint.setHex(color)
    const j=pos.length/3
    pos.push(...a,...b,...c)
    index.push(j,j+1,j+2)
    if(c!==d){
      pos.push(...d)
      index.push(j+2,j+3,j)
    }
    const kind=color===steel ? 1 : color===glass ? 2 : color===rubber ? 3 : 0
    for(let i=0;i<(c===d ? 3 : 4);i++){
      rgb.push(tint.r,tint.g,tint.b)
      finishes.push(kind,lamp)
    }
  }
  function box(x:number,y:number,z:number,w:number,h:number,l:number,color:number,lamp=0) {
    const a:P=[x-w/2,y,z-l/2], b:P=[x+w/2,y,z-l/2]
    const c:P=[x+w/2,y,z+l/2], d:P=[x-w/2,y,z+l/2]
    const raise=(p:P):P=>[p[0],p[1]+h,p[2]]
    const A=raise(a),B=raise(b),C=raise(c),D=raise(d)
    patch(A,D,C,B,color,lamp);patch(a,b,c,d,color,lamp)
    patch(a,A,B,b,color,lamp);patch(d,c,C,D,color,lamp)
    patch(a,d,D,A,color,lamp);patch(b,B,C,c,color,lamp)
  }
  function pipe(a:P,b:P,r:number,color:number,sides=low?4:6,lamp=0) {
    const t=new THREE.Vector3(b[0]-a[0],b[1]-a[1],b[2]-a[2]).normalize()
    const u=new THREE.Vector3(Math.abs(t.y)>.98 ? 1 : 0,Math.abs(t.y)>.98 ? 0 : 1,0)
      .cross(t).normalize()
    const v=new THREE.Vector3().crossVectors(t,u)
    const ring=(p:P,i:number):P=>{
      const theta=i*Math.PI*2/sides, s=Math.sin(theta)*r, c=Math.cos(theta)*r
      return [p[0]+c*u.x+s*v.x,p[1]+c*u.y+s*v.y,p[2]+c*u.z+s*v.z]
    }
    let A=ring(a,0),B=ring(b,0)
    for(let i=1;i<=sides;i++) {
      const C=ring(a,i),D=ring(b,i)
      patch(A,C,D,B,color,lamp)
      if (r>.073){
        patch(B,D,b,b,color,lamp)
        patch(C,A,a,a,color,lamp)
      }
      A=C;B=D
    }
  }
  // The gunwale and boot stripe follow the flare, not the water plane.
  const stations=[
    [-11.1,2.64,.02],[-10.85,3.03,.015],[-10.3,3.32,.01],[-8,3.46,0],
    [-3,3.48,.01],[2.4,3.47,.02],[5,3.34,.05],[6.8,3.1,.12],
    [8.2,2.68,.22],[9.5,2.04,.35],[10.5,1.27,.48],[11.25,.43,.62],[11.52,.055,.68]
  ]
  const chine=(i:number,side:number,y:number,beam:number):P=>{
    const [z,w,rise]=stations[i]
    return [side*w*beam, y+rise*Math.max(0,y*.68),z]
  }
  if (!fittings) {
    const bands=[
      [-1.28,.61,0x0c1821],[-.36,.895,0x2e373b],[.095,.94,0x152231],
      [.21,.95,hull],[.84,.993,hull],[1.005,1,band],[1.13,1.005,paint],
      [1.22,1.01,rubber],[1.37,1.01,steel],[1.41,1,deck]
    ]
    for(let i=0;i<stations.length-1;i++){
      for(const side of [-1,1]) for(let j=1;j<bands.length;j++){
        const [y,w,color]=bands[j-1], [y1,w1]=bands[j]
        patch(chine(i,side,y,w),chine(i+1,side,y,w),chine(i+1,side,y1,w1),chine(i,side,y1,w1),color)
      }
      patch(chine(i,-1,1.41,1),chine(i+1,-1,1.41,1),chine(i+1,1,1.41,1),chine(i,1,1.41,1),deck)
    }
    for(const i of [0,stations.length-1])for(let j=1;j<bands.length;j++){
      const [y,w,color]=bands[j-1], [y1,w1]=bands[j]
      patch(chine(i,-1,y,w),chine(i,1,y,w),chine(i,1,y1,w1),chine(i,-1,y1,w1),color)
    }

    // Sculpted cabin sides with swept glass, chamfered corners and a slightly
    // raked windscreen. Each level specifies its own inset and overhang.
    function cabin(levels:number[][]) {
      function bounds(k:number):P[] {
        const [y,b,z0,z1,corner]=levels[k]
        return [[-b+corner,y,z0],[b-corner,y,z0],[b,y,z0+corner],[b,y,z1-corner],
          [b-corner,y,z1],[-b+corner,y,z1],[-b,y,z1-corner],[-b,y,z0+corner]]
      }
      let edge=bounds(0)
      for(let i=1;i<levels.length;i++){
        const next=bounds(i)
        for(let j=0;j<8;j++)patch(edge[j],next[j],next[(j+1)%8],edge[(j+1)%8],levels[i-1][5])
        edge=next
      }
      const color=levels[levels.length-1][5]
      patch(edge[0],edge[5],edge[4],edge[1],color)
      patch(edge[7],edge[6],edge[5],edge[0],color)
      patch(edge[1],edge[4],edge[3],edge[2],color)
    }
    cabin([[1.4,2.92,-8.5,6.6,.55,paint],[1.91,2.96,-8.52,6.56,.59,band],
      [2.025,2.97,-8.52,6.55,.61,rubber],[2.10,2.98,-8.52,6.54,.62,glass],
      [3.38,2.92,-8.4,6.29,.79,rubber],[3.49,2.92,-8.4,6.27,.8,paint],
      [3.69,3.24,-8.98,6.71,.87,steel],[3.75,3.23,-8.98,6.71,.87,paint],
      [3.90,3.13,-8.9,6.65,.84,deck]])
    cabin([[3.9,2.34,1.28,5.92,.62,paint],[4.49,2.18,1.44,5.77,.64,rubber],
      [4.61,2.17,1.43,5.76,.64,glass],[5.67,2.34,1.31,6.08,.71,rubber],
      [5.76,2.34,1.3,6.12,.72,paint],[5.82,2.61,1.18,6.4,.83,paint],
      [5.99,2.59,1.2,6.38,.84,shadow],[6.035,2.49,1.3,6.28,.84,steel]])
    for(const side of [-1,1]){
      // Outside stairs, vent cowls, rescue floats, terminal doors and bollards.
      for(let i=0;i<=10;i++) {
        const z=-7.78+i*1.331
        patch([side*2.997,2.04,z],[side*2.94,3.48,z],[side*2.94,3.48,z+.105],[side*2.997,2.04,z+.105],rubber)
      }
      for(let i=0;i<3;i++) {
        const z=2.04+i*1.5
        patch([side*2.19,4.56,z],[side*2.37,5.7,z],[side*2.37,5.7,z+.12],[side*2.19,4.56,z+.12],paint)
      }
      box(side*2.99,1.43,-7.21,.09,2.12,1.09,paint)
      box(side*3.047,2.17,-7.21,.04,1.12,.78,glass)
      box(side*2.46,3.9,-6.71,.73,.64,1.55,shadow)
      box(side*2.46,4.54,-6.71,.84,.19,1.68,paint)
      pipe([side*2.36,4.22,-4.5],[side*2.36,4.22,-1.56],.27,paint,10)
      for(let j=0;j<4;j++)box(side*2.36,3.94,-4.26+.82*j,.6,.57,.063,shadow)
      for(let i=0;i<5;i++) {
        const z=-9.25+i*3.59
        pipe([side*3.415,.39,z],[side*3.51,1.39,z],.129,rubber)
      }
      // swept side silhouette
      patch([side*3.05,1.43,5.88],[side*3.05,3.62,4.86],[side*3.05,3.62,5.52],[side*3.05,1.43,6.64],paint)
      box(side*1.19,3.9,.445,1.66,1.05,1.45,paint)
      box(side*1.19,4.92,.445,1.8,.12,1.59,shadow)
      box(side*2.28,5.78,5.33,.21,.19,.34,side>0?0xec2a1d:0x25de9a,3.5)
    }
    for(const x of [-1.42,0,1.42]){
      pipe([x*.56,4.52,5.76],[x*.56,5.74,6.13],.049,rubber)
      pipe([x,2.04,6.58],[x,3.45,6.33],.064,paint)
    }
    box(0,1.42,-8.55,1.5,2.14,.15,paint)
    box(0,2.18,-8.635,1.24,1.12,.042,glass)
    box(0,1.43,6.59,1.05,2.04,.26,paint)
    box(0,2.22,6.727,.69,1.06,.046,glass)
    box(0,4.45,5.824,2.26,.11,.12,band)
    box(0,4.05,5.947,1.94,.37,.092,rubber)
    box(0,4.14,5.996,1.34,.123,.028,0xffb550,1.23)
    pipe([0,6.02,3.94],[0,8.19,3.7],.11,paint,8)
    pipe([0,7.69,3.69],[0,9.47,3.69],.036,steel)
    pipe([0,8.72,3.69],[0,8.92,3.69],.082,0xffe2b0,4,5.)
    box(0,7.38,3.72,2.78,.099,.17,steel)
    box(0,8.07,3.69,1.43,.18,.21,paint)
    for(const x of [-1.36,1.36]){
      pipe([x,6.,3.49],[x,6.56,3.49],.09,shadow)
      pipe([x,6.26,3.49],[x,6.72,3.49],.24,paint,10)
    }
  }else{
    // Keep fine pipework and fittings out of the far drawing batch.
    function preserver(x:number,y:number,z:number) {
      const count=low?16:28
      for(let i=0;i<count;i++) {
        const p=(j:number):P=>[x,y+.325*Math.cos(j*Math.PI*2/count),z+.325*Math.sin(j*Math.PI*2/count)]
        pipe(p(i),p(i+1),.078,(i*4)%count<5 ? paint : safety,5)
      }
    }
    for(const side of [-1,1]){
      for(let i=0;i<stations.length-1;i++){
        const r=(j:number,h:number):P=>{
          const p=chine(j,side,1.41,.974)
          return [p[0],p[1]+h,p[2]]
        }
        pipe(r(i,0.),r(i,1.),.029,steel)
        for(const h of [.43,1])pipe(r(i,h),r(i+1,h),.028,steel)
      }
      for(let j=0;j<=8;j++){
        const z=-8.45+1.15*j
        pipe([side*3,3.91,z],[side*3,4.88,z],.031,steel)
      }
      for(const h of [4.18,4.53,4.88])pipe([side*3,h,-8.45],[side*3,h,.75],.029,steel)
      for(const z of [-5.56,-.98,4.25]){
        box(side*3.05,1.71,z,.09,.46,.54,shadow)
        preserver(side*3.18,1.97,z)
      }
      for(const z of [-9.7,7.7]){
        pipe([side*2.14,1.6,z],[side*2.14,1.99,z],.105,rubber)
        box(side*2.14,1.96,z,.32,.09,.43,steel)
      }
      // Folded windbreaks, equipment lockers, and the boarding ladder.
      for(const z of [1.45,5.73])pipe([side*2.48,3.89,z],[side*2.48,4.36,z],.039,steel)
      pipe([side*2.48,4.36,1.45],[side*2.48,4.36,5.73],.039,steel)
      box(side*2.164,3.94,-7.72,.72,.61,.77,paint)
      box(side*2.164,4.55,-7.72,.78,.078,.83,steel)
      box(side*2.54,4.14,-7.72,.048,.255,.46,safety)
      box(side*2.577,4.22,-7.72,.022,.062,.22,paint)
      for(let j=0;j<4;j++)pipe([side*.69,1.42+j*.36,-8.685],[side*.71,1.42+j*.36,-8.926],.038,steel)
      // Seat backs and a centre aisle, alternating trim and upholstery.
      for(let j=0;j<6;j++){
        const z=-6.64+j*.91
        box(side*1.17,3.91,z,1.26,.38,.31,shadow)
        box(side*1.17,4.29,z,1.38,.122,.63,0x325371)
        box(side*1.17,4.33,z-.32,1.37,.485,.115,0x25456b)
        box(side*1.17,4.77,z-.32,1.38,.06,.125,steel)
      }
      // Deck lights, aerials, louvered intake and radar horn.
      for(let j=0;j<4;j++)box(side*3.11,3.61,-6.9+3.99*j,.17,.079,.255,0xffdeab,4.)
      for(let j=0;j<7;j++)box(side*2.037,4.14+j*.094,.45,.06,.036,1.21,rubber)
      pipe([side*.89,6.04,2.66],[side*1.12,8.08,2.44],.033,shadow)
      pipe([side*1.62,6.19,5.09],[side*1.62,6.42,5.09],.05,steel)
      pipe([side*1.62,6.42,4.98],[side*1.62,6.42,5.31],.144,paint)
      for(let j=0;j<11;j++){
        const x=side*1.41,y=1.564+j*.222,z=-10.79+j*.18
        box(x,y,z,.79,.09,.255,shadow)
        box(x,y+.073,z-.121,.8,.031,.037,steel)
      }
      for(const rail of [.98,1.84]) {
        const x=side*rail
        pipe([x,1.47,-10.79],[x,3.84,-8.89],.071,shadow)
        pipe([x,1.45,-10.79],[x,2.57,-10.79],.035,steel)
        pipe([x,2.57,-10.79],[x,4.83,-8.89],.035,steel)
        pipe([x,3.84,-8.89],[x,4.83,-8.89],.035,steel)
        pipe([x,2.67,-9.83],[x,3.69,-9.83],.029,steel)
        pipe([x,4.83,-8.89],[x,4.83,-8.37],.035,steel)
      }
      pipe([side*1.85,4.83,-8.37],[side*3,4.83,-8.37],.032,steel)
      pipe([side*1.85,4.33,-8.37],[side*3,4.33,-8.37],.028,steel)
      // Wide transom panes have their own mullions and emergency lights.
      for(const x of [.97,1.84,2.29])box(side*x,2.08,-8.51,.076,1.36,.155,rubber)
      box(side*2.11,3.59,-8.993,.246,.081,.087,0xffdf98,3.27)
      for(const z of [-6.2,-1.88,2.33])pipe([side*3.002,2.11,z-.344],[side*2.958,3.4,z],.019,shadow)
    }
    for(const h of [1.85,2.35])pipe([-2.51,h,-11.03],[2.51,h,-11.03],.035,steel)
    for(const x of [-1.5,-.57,.57,1.5]) {
      pipe([x,1.43,-11.03],[x,2.35,-11.03],.033,steel)
      pipe([x,4.69,5.865],[x-.28,5.46,6.064],.027,rubber)
    }
    box(0,1.79,8.15,1.36,.38,1.43,shadow)
    pipe([-.62,2.25,8.54],[.62,2.25,8.54],.19,steel,10)
  }
  const g=new THREE.BufferGeometry()
  g.setIndex(index)
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new THREE.Float32BufferAttribute(rgb,3))
  g.setAttribute('finish',new THREE.Float32BufferAttribute(finishes,2))
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export function launchMaterial() {
  const m=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true})
  const lights={value:0}
  m.onBeforeCompile=shader=>{
    shader.uniforms.cabinLight=lights
    const varyings='varying vec2 vFinish; varying vec3 vLocal,vViewLocal,vPaneAxis;\n'
    shader.vertexShader='attribute vec2 finish; '+varyings+
      shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        vFinish=finish;
        vLocal=position;
        vPaneAxis=normal;
        mat4 launchWorld=modelMatrix*instanceMatrix;
        vViewLocal=transpose(mat3(launchWorld))*(cameraPosition-(launchWorld*vec4(position,1.)).xyz);
      `)
    shader.fragmentShader='uniform float cabinLight; '+varyings+shader.fragmentShader
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        float pane=1.-step(.35,abs(vFinish.x-2.));
        float metal=1.-step(.35,abs(vFinish.x-1.));
        roughnessFactor=mix(.39,.18,pane+metal);
        roughnessFactor+=.34*step(2.5,vFinish.x);
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor=.075+.44*metal+.26*pane;
        float grain=fract(sin(dot(floor(vLocal*vec3(22.,32.,16.)),vec3(9.13,5.72,7.14)))*451.7);
        float cowl=1.-smoothstep(.65,1.37,vLocal.y);
        float reveal=1.-.29*smoothstep(2.62,3.53,vLocal.y)*(1.-smoothstep(3.55,3.74,vLocal.y));
        float weathering=1.-cowl*(.21+.13*grain);
        float planking=fract(vLocal.x*5.21+.17);
        float joint=1.-smoothstep(.028,.066+fwidth(planking)*.24,abs(planking-.5));
        float floorPanel=(1.-smoothstep(.02,.08,abs(vLocal.y-3.90)))*step(.9,vPaneAxis.y);
        float grip=1.-floorPanel*(.15*joint+.085*grain);
        diffuseColor.rgb *= weathering*grip*reveal*(1.-.35*pane)*(.99+.02*grain);
        totalEmissiveRadiance+=vFinish.y*diffuseColor.rgb*(.31+1.3*cabinLight);
        if(pane>.5) {
          // Project through each pane to a recessed cabin. The silhouettes
          // of the seats and poles move behind the real exterior mullions.
          vec3 eye=normalize(vViewLocal);
          float side=smoothstep(-.25,.25,abs(vPaneAxis.x)-abs(vPaneAxis.z));
          float helm=step(3.93,vLocal.y);
          float axis=mix(abs(eye.z),abs(eye.x),side);
          vec2 dir=vec2(mix(eye.x,eye.z,side),eye.y)/max(.27,axis);
          vec2 plane=vec2(mix(vLocal.x,vLocal.z,side),vLocal.y-2.1-2.51*helm);
          vec2 back=plane-dir*2.74;
          vec2 seat=plane-dir*.83;
          float pole=1.-smoothstep(.011,.037,abs(fract(seat.x*.317+.23)-.5));
          float high=.44-.28*smoothstep(.31,.45,abs(fract(seat.x*1.07)-.5));
          float bench=1.-smoothstep(high-.042,high,seat.y);
          float shade=1.-.79*max(bench,pole);
          float divider=smoothstep(.013,.056,abs(fract(back.x*.59+.41)-.5));
          float lit=(.14+.55*smoothstep(.12,1.48,back.y))*(.41+.59*divider);
          float strip=1.-smoothstep(.014,.063,abs(back.y-1.32));
          vec3 cabin=vec3(.87,.532,.241)*(lit+.54*strip*divider);
          cabin=mix(cabin,vec3(.050,.074,.105)+.086*strip,helm);
          float horizon=smoothstep(-.17,.11,eye.y);
          float reflection=.14+.86*pow(1.-axis,2.);
          vec3 outside=mix(vec3(.16,.29,.43),vec3(.035,.08,.115),horizon);
          totalEmissiveRadiance+=mix(cabin*.093,cabin,cabinLight)*shade
            +outside*reflection*(1.-.84*cabinLight);
        }
      `)
  }
  return {material:m,lights}
}

