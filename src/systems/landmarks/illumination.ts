import type {City} from '../../core/types'

// The approximate placement and colour of uplights is part of the game art.
// Use the same rest coordinates at every detail level. No lights are attached
// to the camera and there are no separate additive shells around the glass.
const circuits:Record<string,number>={
  eiffel:1,khalifa:2,'shanghai-tower':3,swfc:4,'jin-mao':5,'oriental-pearl':6,
  tocho:7,cocoon:8,shard:9,axe:10,bishopsgate:11,leadenhall:11,fenchurch:11,
  'sands-mid':12,'sands-south':12,'sands-north':12,artscience:13,'bay-dome':14,
  'bay-theatre':15,'bay-casino':15,'bay-expo':15,'bay-convention':15,'bay-crystal':14,
  'one-wtc':16,willis:17,'river-tower':18,pyramid:19,salesforce:20,woolworth:21,'pine-70':21,
  'wall-40':21,wrigley:21,'carbide-carbon':21,'marina-west':22,'marina-east':22,
  oculus:23,'181-fremont':24,'three-wtc':24,'st-regis':24,'al-bahar':25,promenade:26,'flower-dome':28,'cloud-forest':28
}
export const circuit=(name:string|undefined)=>name?.startsWith('grove-')?27:name?circuits[name]??0:0
const washes:Record<number,string>={
  // Soft grazing lamps skim the ironwork from a handful of deck elevations.
  1:`
    float truss=.54+.46*abs(worldN.y);
    float along=max(abs(pos.x),abs(pos.z))*.255;
    float pool=.41+.35*pow(abs(cos(along)),6.)+.36*abs(sin(y*.085));
    float gallery=exp(-.25*min(abs(y-56.),min(abs(y-114.),abs(y-276.))));
    float lantern=smoothstep(280.,285.,y)*(1.-smoothstep(290.,298.,y));
    trim=amber*(truss*pool*(.467+.347*steel)+gallery*.61)*smoothstep(3.,15.,y);
    trim+=ivory*lantern*(.155+1.92*steel);
    trim*=1.-.59*smoothstep(294.,312.,y);`,
  2:`
    float shaft=smoothstep(511.,722.,y);
    float setback=max(steel*step(.7,abs(worldN.y)),step(645.,y));
    float rails=pow(abs(cos(atan(pos.x,pos.z+.001)*3.)),12.);
    float plant=step(4.99,code)*step(code,5.01);
    float wash=plant*(.32+.39*abs(sin(y*.4)))+.139*shaft+.017*rails;
    trim=ivory*(steel*(.147+.149*rails)+setback*.28+wash);
    trim+=vec3(.46,.722,1.)*shaft*(.113+.22*steel);`,
  3:`
    float rot=atan(pos.z,pos.x+.001)+1.418+.003314*y;
    float rib=1.-smoothstep(.008,.027,1.-cos(rot*3.));
    float lobby=landJoint((y-8.)/70.,.024,pix/70.)*(1.-smoothstep(433.,496.,y));
    float top=smoothstep(548.,606.,y);
    float terrace=1.-smoothstep(1.,3.8,abs(y-581.));
    vec3 steelBlue=vec3(.137,.54,1.);
    trim=steelBlue*((.16+.42*steel)*rib+.035*steel+.27*top+.094*lobby);
    trim+=ivory*(1.3*terrace+.83*top*steel+.32*lobby*(.47+glass));`,
  4:`
    float ridge=1.-smoothstep(1.05,1.68+pix,abs(abs(pos.x)-42.56));
    float arch=max(landLine(abs(pos.x)-15.9-(y-430.)*.24,.77,pix),landLine(y-430.,1.1,pix));
    float bridge=max(landLine(y-476.,1.35,pix),landLine(y-490.,.76,pix));
    trim=vec3(.085,.454,1.)*(.166*steel+ridge*.88+bridge*.94+arch*smoothstep(426.,430.,y)*.79);
    trim+=ivory*glass*.16*smoothstep(461.,478.,y);`,
  5:`
    float terraces=.4+.6*abs(worldN.y);
    float gallery=smoothstep(290.,390.,y);
    trim=amber*(.14*steel+terraces*steel*.42+(.24+.46*steel)*gallery);
    trim+=ivory*(.046+.38*steel)*gallery;`,
  6:`
    float ball=1.-smoothstep(20.9,24.9,min(abs(y-93.5),abs(y-275.)*1.11));
    float ring=landJoint((y+.17)/3.7,.051,pix/3.7);
    float top=smoothstep(321.,350.,y);
    float around=atan(pos.z,pos.x+.001)*4.456338;
    float tilt=worldN.y;
    float weave=landJoint(around+tilt*4.,.084,pix*.21)+landJoint(around-tilt*4.,.084,pix*.21);
    float stepLight=landJoint((y-119.)/22.6,.094,pix/17.);
    float glazing=step(10.6,code)*step(code,11.1);
    float ridge=.11+.68*pow(abs(dot(worldN.xz,vec2(.72,-.694))),4.)+.075*ring;
    vec3 raking=vec3(.175,.326,.715)*(ridge*(.37+.63*stepLight)+.13*top);
    float facet=.14+.45*(1.-abs(tilt))+.72*weave;
    vec3 globe=mix(vec3(.74,.127,.251),vec3(.321,.058,.236),.5+.5*tilt);
    trim=mix(raking,globe*facet*(1.-glazing*.91)*(.42+.58*ridge),ball);
    trim+=.835*ivory*(landLine(y-275.,.82,pix)+landLine(y-93.5,.76,pix));`,
  7:`
    float upper=smoothstep(193.,222.,y);
    float litFloor=landLine(y-201.7,1.15,pix);
    float piers=pow(abs(cos((pos.x+pos.z)*.385)),8.);
    trim=ivory*((.012+.072*upper+.037*piers)*(1.-glass)+.314*litFloor);
    trim+=iceBlue*steel*.093*upper;`,
  8:` trim=iceBlue*(.237*steel+.11*smoothstep(172.,203.,y));`,
  9:`
    float lantern=smoothstep(235.,284.,y);
    trim=iceBlue*(.067*steel+lantern*(.116+.68*steel))+.53*ivory*landLine(y-242.,1.5,pix);`,
  10:` trim=iceBlue*steel*.12+ivory*smoothstep(161.,174.,y)*(.116+.308*glass);`,
  11:` trim=ivory*(.09*steel+.18*glass*smoothstep(218.,252.,y));`,
  12:`
    float deck=smoothstep(188.,196.,y)*(1.-smoothstep(199.,201.,y));
    float edge=min(abs(y-197.15),abs(y-199.92));
    float pier=.41+.38*pow(abs(sin(pos.z*.33)),4.)+.21*max(0.,worldN.z);
    trim=ivory*(.098*pier*(1.-glass)*(1.-steel*.87)+deck*.31+landLine(edge,.36,pix)*1.84);
    trim+=iceBlue*(code==39.?.49:0.);`,
  13:`
    float glow=.45+.39*pow(abs(cos(atan(pos.z,pos.x+.001)*5.)),5.);
    trim=mix(iceBlue,ivory,.43)*glow*(.057+.44*smoothstep(12.,48.,y))*(1.-glass);`,
  14:` trim=ivory*(.146*steel+.138*glass+.26*landLine(y-1.56,.48,pix));`,
  15:`
    trim=ivory*(.073*steel+.41*landLine(y-13.05,.73,pix)+.11*glass);
    float archBay=landJoint(pos.x/5.6,.066,pix/5.6);
    trim+=iceBlue*smoothstep(19.6,25.,y)*(.018+.101*archBay);`,
  16:`
    trim=iceBlue*(.246*steel*smoothstep(348.,413.,y)+.163*smoothstep(393.,426.,y));
    trim+=ivory*(.71*landLine(y-406.,1.21,pix)+.21*smoothstep(461.,524.,y));`,
  17:` trim=iceBlue*(smoothstep(436.,485.,y)*.44+.19*steel*smoothstep(390.,439.,y));`,
  18:` trim=ivory*(.19*steel+.49*smoothstep(334.,389.,y))*(.33+.55*abs(worldN.y));`,
  19:` trim=ivory*(.92*smoothstep(251.,259.,y)+.072*steel+.05*smoothstep(180.,244.,y));`,
  20:` trim=iceBlue*(.043*steel+.079*smoothstep(288.,318.,y));`,
  21:` trim=amber*(.023+.153*smoothstep(129.,229.,y))*(1.-glass)*(.64+.56*abs(worldN.y));`,
  22:` trim=ivory*(.024+.059*steel)*smoothstep(56.,66.,y);`,
  23:` trim=ivory*(.06+.09*steel)+iceBlue*.16*glass;`,
  24:` trim=iceBlue*steel*.129;`,
  25:`
    // Reflected lantern light in the arcades and uplights on the windcatchers.
    float inner=1.-smoothstep(9.8,10.3,y);
    float court=.5+.5*cos(1.04*pos.x-.67*pos.z);
    float pool=.045+.092*pow(court,3.);
    float cornice=min(abs(y-5.17),abs(y-10.25));
    trim=ivory*(inner*(pool+.126*exp(-1.8*cornice))+.023);
    trim+=amber*.11*glass+ivory*smoothstep(21.,27.5,y)*(.074+.105*court);
    trim*=1.-.64*abs(worldN.y);`,
  26:`
    float strip=min(abs(y-5.15),abs(y-17.5));
    float spot=.53+.47*cos((worldN.x*pos.z-worldN.z*pos.x)*1.32);
    float source=.033+.094*pow(spot,3.)+.19*exp(-.93*strip);
    trim=ivory*source*(1.-glass)*(.92-.64*abs(worldN.y));
    trim+=amber*.041*(1.-smoothstep(6.13,9.19,y));`,
  27:`
    // LED uplights rake the crowns. The slow travelling colour change
    // follows the individual steel tubes and goes out with each section.
    float radius=length(pos.xz);
    float band=clamp((radius-3.1)*.093,.0,1.);
    float roll=.5+.5*sin(landTime*.312+id*2.31+y*.062+band*.54);
    vec3 wash=mix(vec3(.093,.172,.964),vec3(1.12,.052,.394),roll);
    float accent=.51+.49*pow(.5+.5*cos(atan(pos.z,pos.x+.005)*7.+id),2.);
    float power=smoothstep(2.,29.,y)*(.47+1.19*band)*accent;
    float led=.5+.5*cos(atan(pos.x,pos.z+.002)*14.+y*.19);
    trim=wash*power*(steel*(.29+.365*led)+.026)+ivory*.064*glass;
    trim+=vec3(.682,.34,.045)*step(20.5,y)*step(y,23.5)*steel*.42;`,
  28:`
    float spine=.31+.69*max(0.,worldN.y);
    float arch=step(36.5,code)*step(code,37.5);
    float spotlight=.5+.5*sin(pos.x*.45+pos.z*.164);
    float spot=pow(spotlight,7.)*exp(-.16*y);
    trim=vec3(.018,.076,.237)*(.087+.098*glass);
    trim+=ivory*spot*(.15+.41*office);
    trim+=vec3(.175,.494,1.)*(.42+.72*spotlight)*arch*(1.-.73*spine);
    trim+=iceBlue*.062*steel;`,
}

// Compile only those styles visible in this particular city. Most districts
// never allocate a tower material, and none need every skyline at once.
export function lightingProgram(city:City){
  const keys=[...new Set(city.buildings.map(b=>circuit(b.landmark)).filter(Boolean))].sort((a,b)=>a-b)
  if(keys.includes(25))keys.push(26)
  if(!keys.length)return {key:'none',shader:''}
  const branches=keys.map(key=>`if(style==${key}.){${washes[key]}\n  }`).join('else ')
  const shader=`
  if(landDay<.73&&vLandLocal.w>.5&&vLandWear.z<.5&&code!=6.&&code!=7.&&code!=8.&&(code<41.||code==44.||code==45.)){
    float style=floor(vLandLocal.w+.5);
    vec3 pos=vLandLocal.xyz;
    float y=pos.y;
    vec3 ivory=vec3(1.,.688,.375), amber=vec3(1.,.341,.06), iceBlue=vec3(.368,.641,1.);
    float steel=step(.99,code)*step(code,1.01);
    vec3 trim=vec3(0.);
    ${branches}
    float rakingLight=dot(worldN,vec3(.39,.86,-.338));
    trim*=.754+.528*abs(rakingLight)+.071*blotch.g+.37*substrate.r;
    totalEmissiveRadiance+=trim*(1.-smoothstep(.17,.704,landDay));
  }`
  return {key:keys.join('-'),shader}
}
