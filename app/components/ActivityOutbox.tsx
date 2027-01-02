"use client";
import {useEffect,useState} from "react";
import {auth} from "../lib/firebase";
import {onAuthStateChanged} from "firebase/auth";
import {createRun} from "../lib/services/runs";
import {uploadPhoto} from "../lib/uploadPhoto";
import {activityLabel,activityAmount,activityUnit,recordActivityType} from "../lib/activity";
import {isRetryableActivityError,activityRetryDelay} from "../lib/activityRequestError";
import {listQueuedActivities,claimQueuedActivity,checkpointQueuedActivity,completeQueuedActivity,retryQueuedActivity,OUTBOX_CHANGE,OUTBOX_STORAGE_KEY,type QueuedActivity} from "../lib/activityOutbox";
import {showAppToast} from "./AppToast";

const processing=new Set<string>();
export default function ActivityOutbox(){
 const [uid,setUid]=useState("");
 const [jobs,setJobs]=useState<QueuedActivity[]>([]);
 const [sendingId,setSendingId]=useState<string|null>(null);
 const [online,setOnline]=useState(true);
 const [storageError,setStorageError]=useState("");
 useEffect(()=>onAuthStateChanged(auth,u=>{setUid(u?.uid||"");setSendingId(null);}),[]);
 useEffect(()=>{
  let active=true,revision=0,knownCount=-1,locking=false;
  const refresh=async()=>{
   const generation=++revision;
   if(!uid){if(active){setJobs([]);setStorageError("");}return;}
   try{
    const next=await listQueuedActivities(uid);
    if(active&&generation===revision){knownCount=next.length;setJobs(next);setStorageError("");}
   }catch{if(active&&generation===revision)setStorageError("Uložené aktivity se nepodařilo načíst. Zkus aplikaci znovu otevřít.");}
  };
  const eligible=()=>active&&uid&&auth.currentUser?.uid===uid&&navigator.onLine&&!document.hidden;
  const flushUnlocked=async()=>{
   if(!eligible()||processing.has(uid))return;
   processing.add(uid);
   try{
    for(const candidate of await listQueuedActivities(uid)){
     if(!eligible())break;
     const token=crypto.randomUUID();
     const job=await claimQueuedActivity(candidate.id,uid,token);
     if(!job)continue;
     let completed=false;
     if(active)setSendingId(job.id);
     try{
      for(let i=job.uploaded.length;i<job.files.length;i++){
       if(!eligible())break;
       if(!await checkpointQueuedActivity(job,token))break;
       const photo=await uploadPhoto(job.files[i]);
       // Even after a tab hides or the account changes, a confirmed upload
       // belongs to the original queued job; checkpoint it only with our lease.
       job.uploaded.push(photo);
       if(!await checkpointQueuedActivity(job,token))break;
      }
      if(!eligible()||job.uploaded.length!==job.files.length)continue;
      if(!await checkpointQueuedActivity(job,token))continue;
      await createRun({...job.run,imageUrls:job.uploaded.map(p=>p.secureUrl),imagePublicIds:job.uploaded.map(p=>p.publicId).filter(Boolean)},job.id);
      completed=await completeQueuedActivity(job.id,uid,token);
      if(completed&&auth.currentUser?.uid===uid)showAppToast("Čekající aktivita byla uložena do komunity.","success");
     }catch(error){
      if(auth.currentUser?.uid!==uid)break;
      if(!navigator.onLine||isRetryableActivityError(error)){
       job.attempts=(job.attempts??0)+1;
       job.retryAt=navigator.onLine?Date.now()+activityRetryDelay(job.attempts):undefined;
       job.error=undefined;
       break;
      }
      job.error=error instanceof Error?error.message:"Odeslání se nezdařilo.";
      job.retryAt=undefined;
     }finally{
      if(!completed)await checkpointQueuedActivity(job,token,true).catch(()=>{});
      if(active)setSendingId(null);
     }
    }
   }catch(error){console.warn("Fronta aktivit:",error);}finally{processing.delete(uid);if(active){setSendingId(null);void refresh();}}
  };
  const trigger=()=>{
   if(!active)return;
   setOnline(navigator.onLine);
   if(document.hidden)return;
   void refresh();
   if(!eligible()||processing.has(uid)||locking)return;
   if(navigator.locks){locking=true;void navigator.locks.request("lhota-outbox:"+uid,{ifAvailable:true},async lock=>{if(lock)await flushUnlocked();}).catch(()=>{}).finally(()=>{locking=false;});}
   else void flushUnlocked();
  };
  const storageChanged=(event:StorageEvent)=>{if(event.key===OUTBOX_STORAGE_KEY)trigger();};
  // Start the external queue after subscriptions are installed; cleanup cancels stale work.
  queueMicrotask(trigger);
  window.addEventListener("online",trigger);window.addEventListener("offline",trigger);
  window.addEventListener(OUTBOX_CHANGE,trigger);window.addEventListener("storage",storageChanged);
  window.addEventListener("focus",trigger);document.addEventListener("visibilitychange",trigger);
  const timer=setInterval(()=>{if(knownCount!==0)trigger();},15000);
  return()=>{active=false;clearInterval(timer);window.removeEventListener("online",trigger);window.removeEventListener("offline",trigger);window.removeEventListener(OUTBOX_CHANGE,trigger);window.removeEventListener("storage",storageChanged);window.removeEventListener("focus",trigger);document.removeEventListener("visibilitychange",trigger);};
 },[uid]);
 const visible=jobs.filter(j=>j.uid===uid);
 if(!visible.length&&!storageError)return null;
 return <section className="activity-outbox" role="status">
  {storageError&&<p>{storageError}</p>}
  {visible.length>0&&<>
   <strong>{sendingId?"Odesílám uložené aktivity…":`Čekající aktivity: ${visible.length}`}</strong>
   <small>{online?"Aktivity jsou bezpečně uložené v tomto telefonu. Odešlou se při dostupném připojení a otevřené aplikaci.":"Bez internetu. Aktivity zůstávají uložené v tomto telefonu."}</small>
   {visible.map(job=>{
     const type=recordActivityType(job.run);
     const amount=activityAmount(job.run).toLocaleString("cs-CZ",{maximumFractionDigits:2});
     const status=job.id===sendingId?"Odesílám…":job.error?job.error:!online?"Čeká na internet":job.retryAt?"Dočasný výpadek – další pokus automaticky":"Čeká na odeslání";
     return <div key={job.id} className="activity-outbox-error">
      <span><strong>{activityLabel(type)} · {amount} {activityUnit(type)}</strong> · {status}</span>
      {online&&!sendingId&&(job.error||job.retryAt)&&<button type="button" className="run-secondary-button" onClick={()=>void retryQueuedActivity(job.id,uid).catch(()=>showAppToast("Frontu se nepodařilo aktualizovat.","error"))}>Zkusit znovu</button>}
     </div>;
   })}
  </>}
 </section>;
}

