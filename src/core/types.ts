import type * as THREE from 'three'
export type XZ = [number, number]
export type Tier = 'low' | 'high'
export type Power = 'meteor' | 'quake' | 'tornado' | 'wave' | 'singularity' | 'lightning'
  | 'shatter' | 'ignite' | 'geyser' | 'wrecking' | 'boulder' | 'sinkhole' | 'laser' | 'hail' | 'volcano' | 'atomic'
export interface CityInfo { id:string; name:string; country:string; lat:number; lon:number; radius:number }
export interface Footprint { outline: XZ[]; height:number; kind?:string; name?:string; minHeight?:number; storeys?:number; steps?:[number,XZ[]][]; supports?:[number,XZ[][]][] }
export interface Road { path:XZ[]; width:number; kind:string; name?:string; bridge?:boolean; parkway?:boolean }
export interface Area { outline:XZ[]; kind:'water'|'park'|'plaza'|'sand'|'rail'|'industrial'; holes?:XZ[][] }
/** Display-only geometry from the part of each live map tile outside the playable area. */
export interface MapSurround {
  bounds:[number,number,number,number]
  records:DataView
  count:number
  land:Int16Array
  roads:Int16Array
  background?:Int16Array
}
export interface MapData extends CityInfo { fringe?:MapSurround; buildings:Footprint[]; roads:Road[]; areas:Area[]; attribution:string; source?:string }
export interface Section {
  id:number; buildingId:number; index:number; y0:number; y1:number; plan?:XZ[];
  // Non-contiguous solids at one height, e.g. the legs of an open observation tower.
  members?:XZ[][];
  // matrix applied to rest WORLD coordinates. Identity while intact. Includes pivot. Updated only by fracture.
  matrix:THREE.Matrix4; integrity:number; heat:number; phase:'intact'|'falling'|'settled'|'gone'
}
export interface Building extends Footprint {
  id:number; x:number; z:number; w:number; d:number; yaw:number; seed:number;
  // 0 glass, 1 warm limestone, 2 brick, 3 concrete, 4 dark metal, 5 residential, 6 industrial
  style:number; sections:Section[]; integrity:number; collapsed:boolean;
  // Optional geometry replacement by landmarks. Roof/facades/shops skip these; physics footprint still valid
  brokenPanes?:number; roofChips?:number;
  landmark?:string
}
export interface City {
  map:MapData; buildings:Building[]; sections:Section[];
  cameraRoofs?:Float32Array; // static roof equipment visibility per live section
  // id = array index, readonly topology after initialisation. Returns candidates overlapping query square.
  nearby(x:number,z:number,radius:number): Building[];
  // test standing structures in original footprint at height y; undefined if clear
  at(x:number,z:number,y?:number): Building|undefined;
  waterAt(x:number,z:number):boolean;
  impactSurface?:(ray:THREE.Ray,limit:number)=>number|undefined;
}
export interface Disaster {
  id:number; type:Power; x:number; y:number; z:number; radius:number; strength:number;
  age:number; duration:number; dx:number; dz:number; seed:number;
  // initial surface coordinates, current center may move. dx,dz is normalized horizontal travel
  ox:number; oz:number; upstream?:number; plunge?:number; reboundGrade?:number
}
export interface Hit {
  x:number; y:number; z:number; radius:number; energy:number;
  type:Power|'collapse'|'burn'; seed:number; dx?:number; dz?:number
  shatterSurface?:import('../systems/powers/shatter/surface').Surface
  // Consecutive pressure bands of an expanding shock front, in metres.
  innerRadius?:number; reach?:number; eventId?:number
}
export type SimEvent =
 | {kind:'start'; disaster:Disaster}
 | {kind:'hit'; hit:Hit}
 | {kind:'plunge'; tick:number; seed:number; x:number; y:number; z:number; size:number; force:number}
 | {kind:'break'|'settle'|'glass'; b:Building; s:Section; x:number; y:number; z:number; force:number; seed:number}
 | {kind:'vehicle'; x:number; y:number; z:number; force:number; seed:number}
 | {kind:'ui'; action:'tap'|'go'|'success'|'fail'|'reset'|'mode'}
export interface Frame {
  // both dt/time simulation seconds, realDt/realTime unscaled seconds, dt=0 when paused
  dt:number; time:number; realDt:number; realTime:number; paused:boolean; speed:number;
  mode:'orbit'|'street'|'globe'; disasters:Disaster[]; daylight:number; storm?:number; // daylight 1 golden afternoon to 0 night
  wind:THREE.Vector2; sun:THREE.Vector3; // wind in x,z m/s. sun UNIT direction from ground toward sun
  shake:number; reducedMotion:boolean; muted:boolean; volume:number;
}
export interface Context {
  scene:THREE.Scene; root:THREE.Group; camera:THREE.PerspectiveCamera; renderer:THREE.WebGLRenderer;
  city:City; frame:Frame; tier:Tier; mobile:boolean; canvas:HTMLCanvasElement;
  emit(e:SimEvent):void; // delivered synchronously, do not echo it
  hit(h:Hit):void; // queued for physics and then emits 'hit' for visuals/sound
  shake(amount:number):void; // 0..1 peak
  props?:import('./props').PropGrid;
  // True only after both the close scans and distant tree coverage are resident.
  scannedTrees?:boolean;
  detail?:import('./detail').DetailStream;
  treeField?:import('../systems/forest').TreeField;
  walkSurface?:(x:number,z:number,feet?:number)=>number|undefined;
  soilHeight?:(x:number,z:number)=>number|undefined;
  // Static kerbs, paving and asphalt. Open water returns -1.8.
  pavingHeight?:(x:number,z:number)=>number;
  windowLight?:import('../systems/sky/glass').WindowLight;
  glassImpact?:{site:import('../systems/powers/shatter/surface').Surface;born:number};
  landforms?:import('../systems/scars/landforms').Landforms;
  groundDamage?:(x:number,z:number)=>number|undefined;
  faultDust?:(vent:import('../systems/scars/fault').Vent)=>void;
  cutGround?:(material:THREE.Material)=>void;
  localWood?:boolean;
  // World-space current in metres/second at a flooded street. Returns the
  // estimated water depth or zero outside an active flooded cell.
  floodFlow?:(x:number,z:number,out:{x:number;z:number})=>number;
  // Owned by water. The swash and swimming physics share the same lake profile.
  beachSurvey?:THREE.DataTexture;
  stormLayer?:{
    compile():Promise<unknown>
    draw():void
    attach(mesh:THREE.Mesh<THREE.BoxGeometry,THREE.ShaderMaterial>,owner:THREE.Group,scale?:number,detail?:string):()=>void
  };
  impactLights?:readonly THREE.PointLight[];
  fireTransfer?:import('../systems/fire/transport').FireTransfer;
  waterHeight(x:number,z:number):number; // normally -1.8; provided by water system
}
export interface System {
  /** Recreate cached GPU images after a browser context restore. Preserve the simulation. */
  restoreGraphics?():void;
  update?(frame:Frame):void; // once per displayed frame
  step?(dt:number):void; // 1/60 simulation seconds
  onEvent?(event:SimEvent):void;
  /** Geometry uses pixelRatio. A temporal resolve may render to a larger display. */
  resize?(width:number,height:number,pixelRatio:number,displayRatio?:number):void;
  dispose():void;
}
export type Factory = (ctx:Context) => System
