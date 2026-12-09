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
 useEffect(()=>onAuthStateChanged(auth,u=>setUid(u?.uid||"")),[]);
 useEffect(()=>{
  let active=true;
  const refresh=async()=>{if(uid){const next=await listQueuedActivities(uid).catch(()=>[]);if(active)setJobs(next);}else if(active)setJobs([]);};
  const flushUnlocked=async()=>{
   if(!uid||auth.currentUser?.uid!==uid||!navigator.onLine||document.hidden||processing)return;
   processing=true;setBusy(true);
   try{
    for(const job of await listQueuedActivities(uid)){
     if(auth.currentUser?.uid!==uid||!navigator.onLine||job.error)continue;
     try{
      for(let i=job.uploaded.length;i<job.files.length;i++){
       if(auth.currentUser?.uid!==uid)break;
       const photo=await uploadPhoto(job.files[i]);
       if(auth.currentUser?.uid!==uid)break;
       job.uploaded.push(photo);await putQueuedActivity(job);
      }
      if(auth.currentUser?.uid!==uid||job.uploaded.length!==job.files.length)continue;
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
  const trigger=()=>{void refresh();if(navigator.locks){void navigator.locks.request("lhota-outbox:"+uid,{ifAvailable:true},async lock=>{if(lock)await flushUnlocked();}).catch(()=>{});}else void flushUnlocked();};
  trigger();
  window.addEventListener("online",trigger);window.addEventListener(OUTBOX_CHANGE,trigger);document.addEventListener("visibilitychange",trigger);
  const timer=setInterval(trigger,60000);
  return()=>{active=false;clearInterval(timer);window.removeEventListener("online",trigger);window.removeEventListener(OUTBOX_CHANGE,trigger);document.removeEventListener("visibilitychange",trigger);};
 },[uid]);
 const visible=jobs.filter(j=>j.uid===uid);
 if(!visible.length)return null;
 return <section className="activity-outbox" role="status"><strong>{busy?"Odesílám uložené aktivity…":`Čekající aktivity: ${visible.length}`}</strong><small>Aktivity jsou uložené v tomto zařízení. Odesílají se při připojení a otevřené aplikaci.</small>{visible.filter(j=>j.error).map(job=><div key={job.id} className="activity-outbox-error"><span>{job.error}</span><button type="button" className="run-secondary-button" disabled={busy} onClick={()=>void putQueuedActivity({...job,error:undefined}).catch(()=>showAppToast("Frontu se nepodařilo aktualizovat.","error"))}>Zkusit znovu</button></div>)}</section>;
}
