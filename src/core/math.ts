export function rng(seed:number):()=>number {
  let v=seed|0
  return ()=>{v=(v+0x6D2B79F5)|0;let t=Math.imul(v^(v>>>15),1|v);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296}
}
export function hash(s:string):number {let k=2166136261;for(let i=0;i<s.length;i++){k^=s.charCodeAt(i);k=Math.imul(k,16777619)}return k>>>0}
export const clamp=(a:number,l:number,h:number)=>Math.max(l,Math.min(h,a))
export const saturate=(a:number)=>clamp(a,0,1)
export const lerp=(a:number,b:number,t:number)=>a+(b-a)*t
