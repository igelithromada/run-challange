import type {NewRunData} from "./services/runs";
import type {UploadedPhoto} from "./uploadPhoto";
export type QueuedActivity = { id:string; uid:string; run:NewRunData; files:File[]; uploaded:UploadedPhoto[]; createdAt:number; error?:string; attempts?:number; retryAt?:number };
export const OUTBOX_CHANGE="lhota:outbox";
export const OUTBOX_STORAGE_KEY="lhota-outbox:changed";
function announceChange(){window.dispatchEvent(new Event(OUTBOX_CHANGE));try{localStorage.setItem(OUTBOX_STORAGE_KEY,Date.now()+":"+Math.random());}catch{/* local event still notifies this tab */}}
async function store<T>(mode:IDBTransactionMode, action:(s:IDBObjectStore)=>IDBRequest<T>):Promise<T>{
 const db=await new Promise<IDBDatabase>((resolve,reject)=>{
  const r=indexedDB.open("lhota-outbox",2);
  r.onupgradeneeded=()=>{const activities=r.result.objectStoreNames.contains("activities")?r.transaction!.objectStore("activities"):r.result.createObjectStore("activities",{keyPath:"id"});if(!activities.indexNames.contains("uid"))activities.createIndex("uid","uid");};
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
 await store("readwrite",s=>s.put(job));announceChange();
}
export async function removeQueuedActivity(id:string){
 await store("readwrite",s=>s.delete(id));announceChange();
}
export async function listQueuedActivities(uid:string):Promise<QueuedActivity[]>{
 const all=await store("readonly",s=>s.index("uid").getAll(uid)) as QueuedActivity[];
 return all.filter(job=>job.uid===uid).sort((a,b)=>a.createdAt-b.createdAt);
}

/** Reset only retry metadata from the current database record; never overwrite
 * photos saved by another tab or resurrect an already uploaded record. */
export async function retryQueuedActivity(id:string,uid:string){
 await store("readwrite",s=>{
   const request=s.get(id);
   request.onsuccess=()=>{const job=request.result as QueuedActivity|undefined;if(job?.uid===uid)s.put({...job,error:undefined,retryAt:undefined,attempts:0});};
   return request;
 });
 announceChange();
}
