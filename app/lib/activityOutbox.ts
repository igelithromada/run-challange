import type {NewRunData} from "./services/runs";
import type {UploadedPhoto} from "./uploadPhoto";
export type QueuedActivity = { id:string; uid:string; run:NewRunData; files:File[]; uploaded:UploadedPhoto[]; createdAt:number; error?:string; attempts?:number; retryAt?:number; lease?:{token:string;until:number} };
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
/** A draft ID is immutable. A second tab must not overwrite progress or
 * resurrect a pending record while the first tab is uploading it. */
export async function putQueuedActivity(job:QueuedActivity){
 let mismatch=false;
 await store("readwrite",s=>{
   const request=s.get(job.id);
   request.onsuccess=()=>{const current=request.result as QueuedActivity|undefined;if(!current)s.put(job);else if(current.uid!==job.uid)mismatch=true;};
   return request;
 });
 if(mismatch)throw new Error("Aktivita patří jinému účtu.");
 announceChange();
}
const LEASE_MS=120000;
async function mutateJob<T>(id:string,action:(current:QueuedActivity|undefined,s:IDBObjectStore)=>T):Promise<T>{
 let result:T;
 await store("readwrite",s=>{const r=s.get(id);r.onsuccess=()=>{result=action(r.result as QueuedActivity|undefined,s);};return r;});
 return result!;
}
/** IndexedDB transactions serialize leases across tabs, including browsers
 * without the Web Locks API. A crashed tab loses its lease automatically. */
export async function claimQueuedActivity(id:string,uid:string,token:string,now=Date.now()){
 return mutateJob(id,(job,s)=>{
   if(!job||job.uid!==uid||job.error||(job.retryAt??0)>now||(job.lease&&job.lease.until>now))return null;
   const claimed={...job,lease:{token,until:now+LEASE_MS}};s.put(claimed);return claimed;
 });
}
export async function checkpointQueuedActivity(job:QueuedActivity,token:string,release=false,now=Date.now()){
 const saved=await mutateJob(job.id,(current,s)=>{
   if(!current||current.uid!==job.uid||current.lease?.token!==token)return false;
   s.put({...job,lease:release?undefined:{token,until:now+LEASE_MS}});return true;
 });
 if(saved)announceChange();
 return saved;
}
export async function completeQueuedActivity(id:string,uid:string,token:string){
 const removed=await mutateJob(id,(current,s)=>{
   if(!current||current.uid!==uid||current.lease?.token!==token)return false;
   s.delete(id);return true;
 });
 if(removed)announceChange();
 return removed;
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
   request.onsuccess=()=>{const job=request.result as QueuedActivity|undefined;if(job?.uid===uid&&(!job.lease||job.lease.until<=Date.now()))s.put({...job,error:undefined,retryAt:undefined,attempts:0,lease:undefined});};
   return request;
 });
 announceChange();
}

