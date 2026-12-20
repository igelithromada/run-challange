"use client";
import {useEffect,useState} from "react";
import {auth} from "../lib/firebase";
import {onAuthStateChanged} from "firebase/auth";
import {createRun} from "../lib/services/runs";
import {uploadPhoto} from "../lib/uploadPhoto";
import {listQueuedActivities,putQueuedActivity,removeQueuedActivity,OUTBOX_CHANGE,type QueuedActivity} from "../lib/activityOutbox";
import {showAppToast} from "./AppToast";
let processing=false;
export default function ActivityOutbox(){
 const [uid,setUid]=useState("");
 const [jobs,setJobs]=useState<QueuedActivity[]>([]);
 const [busy,setBusy]=useState(false);
 const [storageError,setStorageError]=useState("");
 useEffect(()=>onAuthStateChanged(auth,u=>setUid(u?.uid||"")),[]);
 useEffect(()=>{
  let active=true;
  const refresh=async()=>{if(!uid){if(active){setJobs([]);setStorageError("");}return;}try{const next=await listQueuedActivities(uid);if(active){setJobs(next);setStorageError("");}}catch{if(active)setStorageError("Uložené aktivity se nepodařilo načíst. Zkus aplikaci znovu otevřít.");}};
  const flushUnlocked=async()=>{
   if(!uid||auth.currentUser?.uid!==uid||!navigator.onLine||document.hidden||processing)return;
   processing=true;setBusy(true);
   try{
    for(const job of await listQueuedActivities(uid)){
     if(!active||auth.currentUser?.uid!==uid||!navigator.onLine||document.hidden)break;
     if(job.error)continue;
     try{
      for(let i=job.uploaded.length;i<job.files.length;i++){
       if(!active||auth.currentUser?.uid!==uid||!navigator.onLine||document.hidden)break;
       const photo=await uploadPhoto(job.files[i]);
       if(auth.currentUser?.uid!==uid)break;
       job.uploaded.push(photo);await putQueuedActivity(job);
      }
      if(!active||auth.currentUser?.uid!==uid||!navigator.onLine||document.hidden||job.uploaded.length!==job.files.length)continue;
      await createRun({...job.run,imageUrls:job.uploaded.map(p=>p.secureUrl),imagePublicIds:job.uploaded.map(p=>p.publicId).filter(Boolean)},job.id);
      await removeQueuedActivity(job.id);
      if(auth.currentUser?.uid===uid)showAppToast("Čekající aktivita byla uložena.","success");
     }catch(error){
      if(!navigator.onLine||error instanceof TypeError||auth.currentUser?.uid!==uid)break;
      job.error=error instanceof Error?error.message:"Odeslání se nezdařilo.";await putQueuedActivity(job);
     }
    }
   }catch(error){console.warn("Fronta aktivit:",error);}finally{processing=false;if(active){setBusy(false);void refresh();}}
  };
  const trigger=()=>{if(!active||document.hidden)return;void refresh();if(!uid||!navigator.onLine||processing)return;if(navigator.locks){void navigator.locks.request("lhota-outbox:"+uid,{ifAvailable:true},async lock=>{if(lock)await flushUnlocked();}).catch(()=>{});}else void flushUnlocked();};
  trigger();
  window.addEventListener("online",trigger);window.addEventListener(OUTBOX_CHANGE,trigger);document.addEventListener("visibilitychange",trigger);
  const timer=setInterval(trigger,60000);
  return()=>{active=false;clearInterval(timer);window.removeEventListener("online",trigger);window.removeEventListener(OUTBOX_CHANGE,trigger);document.removeEventListener("visibilitychange",trigger);};
 },[uid]);
 const visible=jobs.filter(j=>j.uid===uid);
 if(!visible.length&&!storageError)return null;
 return <section className="activity-outbox" role="status">{storageError&&<p>{storageError}</p>}<strong>{busy?"Odesílám uložené aktivity…":`Čekající aktivity: ${visible.length}`}</strong><small>Aktivity jsou uložené v tomto zařízení. Odesílají se při připojení a otevřené aplikaci.</small>{visible.filter(j=>j.error).map(job=><div key={job.id} className="activity-outbox-error"><span>{job.error}</span><button type="button" className="run-secondary-button" disabled={busy} onClick={()=>void putQueuedActivity({...job,error:undefined}).catch(()=>showAppToast("Frontu se nepodařilo aktualizovat.","error"))}>Zkusit znovu</button></div>)}</section>;
}
