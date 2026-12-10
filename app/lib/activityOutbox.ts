import type {NewRunData} from "./services/runs";
import type {UploadedPhoto} from "./uploadPhoto";
export type QueuedActivity = { id:string; uid:string; run:NewRunData; files:File[]; uploaded:UploadedPhoto[]; createdAt:number; error?:string };
export const OUTBOX_CHANGE="lhota:outbox";
async function store<T>(mode:IDBTransactionMode, action:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open("lhota-outbox",1);
  r.onupgradeneeded=()=>r.result.createObjectStore("activities",{keyPath:"id"});
  let blocked=false;
  r.onblocked=()=>{blocked=true;reject(new Error("Úložiště aktivit je zablokované jinou kartou."));};
  r.onsuccess=()=>{if(blocked){r.result.close();return;}r.result.onversionchange=()=>r.result.close();resolve(r.result);};r.onerror=()=>reject(r.error);
 });
 return new Promise((resolve,reject)=>{
  try {
   const tx=db.transaction("activities",mode), request=action(tx.objectStore("activities"));
   tx.oncomplete=()=>{db.close();resolve(request.result);};
   tx.onabort=tx.onerror=()=>{db.close();reject(tx.error||request.error||new Error("Uložení aktivity se nezdařilo."));};
  } catch(error){db.close();reject(error);}
 });
}
export async function putQueuedActivity(job:QueuedActivity){
 await store("readwrite",s=>s.put(job));window.dispatchEvent(new Event(OUTBOX_CHANGE));
}
export async function removeQueuedActivity(id:string){
 await store("readwrite",s=>s.delete(id));window.dispatchEvent(new Event(OUTBOX_CHANGE));
}
export async function listQueuedActivities(uid:string):Promise<QueuedActivity[]>{
 const all=await store("readonly",s=>s.getAll()) as QueuedActivity[];
 return all.filter(job=>job.uid===uid).sort((a,b)=>a.createdAt-b.createdAt);
}
