import type {CameraPose} from './orbit'

// City-local, editable orbit positions. These use the normal playable camera.
// Neighbouring structures that form a single composition share a viewpoint.
function view(map:string,targets:string,terms:string,x:number,height:number,z:number,distance:number,pitch:number,yaw:number) {
  const pose:CameraPose={x,height,z,distance,pitch,yaw}
  const names=terms.split('|')
  return {map,targets:targets?targets.split(' '):[],names,title:names[0],pose}
}
export type LandmarkView=ReturnType<typeof view>

export const landmarkViews=[
  view('nyc','one-wtc','One World Trade Center|1 World Trade Center|Freedom Tower|One WTC|1 WTC|World Trade Center',-159,360,-390,696,0.164,-0.871),
  view('nyc','three-wtc','3 World Trade Center|Three World Trade Center|3 WTC',-33,223,-165,406,0.187,2.588),
  view('nyc','woolworth','Woolworth Building',250,158,-329,318,0.192,1.15),
  view('nyc','wall-40','40 Wall Street|40 Wall St',136,202,282,310,0.258,-1.88),
  view('nyc','oculus','Oculus|World Trade Center Transportation Hub',-10,20,-228,168,0.56,1.724),
  view('nyc','spruce-8','8 Spruce Street|New York by Gehry',480,183,-158,339,0.177,1.229),
  view('nyc','leonard-56','56 Leonard Street|56 Leonard',425,171,-906,304,0.168,-1.049),
  view('nyc','pine-70','70 Pine Street|70 Pine',306,196,341,361,0.185,2.189),
  view('chicago','willis','Willis Tower|Sears Tower|Chicago Skydeck|Skydeck Chicago',-821,334,792,738,0.14,-0.75),
  view('chicago','marina-west marina-east','Marina City|Marina City West Tower|Marina City East Tower',-233,113,-231,254,0.161,0.229),
  view('chicago','river-tower','Trump International Hotel and Tower Chicago|Trump Tower Chicago|Trump Chicago|river tower',-38,281,-320,544,0.171,0.415),
  view('chicago','st-regis','St. Regis Chicago|Vista Tower|The St. Regis Chicago',685,240,-142,470,0.152,1.943),
  view('chicago','wrigley','Wrigley Building',85,87,-384,186,0.224,0.499),
  view('chicago','carbide-carbon','Carbide and Carbon Building|Carbide & Carbon Building',82,95,-68,223,0.183,-1.78),
  view('sf','pyramid','Transamerica Pyramid|Transamerica',-342,164,-297,369,0.17,-0.721),
  view('sf','salesforce','Salesforce Tower|Transbay Tower',173,214,303,430,0.214,-0.077),
  view('sf','555-california','555 California Street|555 California|Bank of America Center',-424,153,43,322,0.16,-0.574),
  view('sf','181-fremont','181 Fremont Tower|181 Fremont',316,157,304,336,0.154,1.225),
  view('sf','millennium-sf','Millennium Tower|Millennium Tower San Francisco',238,124,232,278,0.192,0.135),
  view('g2988507','eiffel','Eiffel Tower|Tour Eiffel',37,199,-29,502,0.14,-0.992),
  view('g1796236','shanghai-tower','Shanghai Tower|上海中心大厦',118,411,47,847,0.179,0.409),
  view('g1796236','swfc','Shanghai World Financial Center|SWFC|World Financial Center',289,316,-64,673,0.154,0.553),
  view('g1796236','jin-mao','Jin Mao Tower|Jinmao Tower|金茂大厦',133,269,-139,581,0.153,-2.42),
  view('g1796236','oriental-pearl','Oriental Pearl Tower|Oriental Pearl|东方明珠',-451,288,-656,688,0.155,-0.622),
  view('g1850147','tocho','Tokyo Metropolitan Government Building|Metropolitan Government Building|東京都庁|Tocho',0,154,0,342,0.143,-1.45),
  view('g1850147','cocoon','Mode Gakuen Cocoon Tower|Cocoon Tower',473,131,-233,279,0.169,-0.238),
  view('g2643743','shard','The Shard|Shard',-311,192,394,451,0.188,2.363),
  view('g2643743','axe','30 St Mary Axe|The Gherkin|Gherkin',116,114,-721,252,0.145,1.085),
  view('g2643743','leadenhall','The Leadenhall Building|Leadenhall Building|Cheesegrater',-20,147,-655,298,0.196,-0.218),
  view('g2643743','bishopsgate','22 Bishopsgate|Twentytwo',-70,179,-712,381,0.165,-2.322),
  view('g2643743','fenchurch','20 Fenchurch Street|Sky Garden|Walkie Talkie',-107,97,-364,242,0.137,0.55),
  view('g2643743','belfast','HMS Belfast',48,14,158,216,0.212,-2.404),
  view('g1880252','sands-mid sands-north sands-south','Marina Bay Sands|Sands SkyPark|Marina Bay Sands Hotel',408,119,35,384,0.145,-1.32),
  view('g1880252','artscience','ArtScience Museum|Art Science Museum',253,31,-229,169,0.267,-0.781),
  view('g1880252','bay-theatre','Sands Theatre|Sands Theater',341,22,-135,143,0.33,-1.591),
  view('g1880252','bay-casino','Bayfront Galleria|Marina Bay Sands Casino',239,21,18,191,0.432,-1.851),
  view('g1880252','bay-expo','Sands Expo',174,21,115,182,0.371,-1.957),
  view('g1880252','bay-convention','Marina Bay Convention Centre|Marina Bay Convention Center',105,20,217,168,0.337,-1.258),
  view('g1880252','bay-dome','Bayfront Glass Dome|Marina Bay Glass Dome',64,8,74,76,0.245,-1.478),
  view('g1880252','bay-crystal','Crystal Pavilion',171,10,-127,103,0.24,-1.591),
  view('g292223','khalifa','Burj Khalifa|Burj Dubai|برج خليفة',-85,505,-24,1236,0.124,1.228),
  view('g292223','skyview-west skyview-east','Address Sky View|Sky Views Dubai|Sky Views Observatory|Sky View|Address Skyview',-437.4,161,-496.7,384,0.129,0.534),
  view('g292223','address-downtown','Address Downtown|The Address Downtown Dubai',394,187,331,459,0.117,-1.892),
  view('g292223','al-bahar','Souk Al Bahar|Souq Al Bahar|سوق البحار',170,15,228,119,0.17,2.677),
  view('g292223','','Dubai Fountain|The Dubai Fountain|Burj Lake|نافورة دبي',83,34,151,289,0.218,0.447),
  view('g292223','','Souk Al Bahar Bridge|Souq Al Bahar Bridge|Dubai Fountain Bridge|جسر سوق البحار',233,5,179,84,0.209,0.92),
  view('g1880252','grove-2 grove-3 grove-4 grove-6 grove-10','Supertree Grove|Supertrees|Super Tree Grove|超级树丛',774,24,228,179,0.26,-0.804),
  view('g1880252','grove-7 grove-9 grove-11','Gardens by the Bay|Bay South Garden|滨海湾花园',770,22,228,205,0.61,-0.347),
  view('g1880252','grove-observatory','Supertree Observatory|Supertree Lookout|Supertree rooftop',768,34,229,129,0.065,1.226),
  view('g1880252','grove-5 grove-1 grove-8','OCBC Skyway|Supertree Skywalk|OCBC Skywalk|华侨银行空中走道',739.1,22,204.2,85,0.098,-0.701),
  view('g1880252','flower-dome','Flower Dome|Flower Dome Singapore|花穹',909,25,-32,280,0.16,2.483),
  view('g1880252','cloud-forest','Cloud Forest|Cloud Forest Dome|云雾林',958,22,-17,277,0.118,1.236),
]
