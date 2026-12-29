import type { TrackPoint } from "./activityTrack";
export type NativeGpsState = { phase:"idle"|"waiting"|"running"|"paused"|"finished"|"interrupted"; seconds:number; meters:number; accuracy:number|null; gap:boolean; status:string; busyOther:boolean; trackAvailable?:boolean; track?:TrackPoint[]; position?:[number,number]; prepareSupported?:boolean; prepareNeedsPermission?:boolean; prepareLocationSupported?:boolean; prepareNeedsLocation?:boolean; prepareLocationPending?:boolean; startConfirmedSupported?:boolean };
type Bridge={postMessage:(data:string)=>void;onmessage:((event:{data:unknown})=>void)|null};
const bridge=()=>typeof window==="undefined"?undefined:(window as Window & {LhotaNativeGps?:Bridge}).LhotaNativeGps;
export function hasNativeGps(){return typeof bridge()?.postMessage==="function";}
let sequence=0;
const pending=new Map<string,{resolve:(s:NativeGpsState)=>void;reject:(e:Error)=>void;timeout:ReturnType<typeof setTimeout>}>();
function receive(event:{data:unknown}){
 try{
  const data=JSON.parse(String(event.data));const p=pending.get(data.id);
  if(!p)return;pending.delete(data.id);clearTimeout(p.timeout);
  if(data.error)p.reject(new Error(String(data.error)));else p.resolve(data.state as NativeGpsState);
 }catch{/* Ignore unrelated or malformed messages. */}
}
export function nativeGps(command:string,uid:string,type=""):Promise<NativeGpsState>{
 const b=bridge();if(!b)return Promise.reject(new Error("Nativní GPS není dostupné."));
 b.onmessage=receive;
 return new Promise((resolve,reject)=>{
  const id=String(Date.now())+"-"+(++sequence);
  const timeout=setTimeout(()=>{pending.delete(id);reject(new Error("Nativní GPS neodpovědělo. Zkus to znovu."));},(command==="start"||command==="startConfirmed")?90000:8000);
  pending.set(id,{resolve,reject,timeout});
  try{b.postMessage(JSON.stringify({id,command,uid,type}));}catch(e){clearTimeout(timeout);pending.delete(id);reject(e);}
 });
}
export function syncNativeGpsOwner(uid:string){if(hasNativeGps())void nativeGps("bind",uid).catch(()=>{});}


