"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import dynamic from "next/dynamic";
import { MapPinned, ChevronRight, Trash2 } from "lucide-react";
import { auth } from "../lib/firebase";
import { hasTrack, readTrack, type TrackPoint } from "../lib/activityTrack";
import RouteDetailDialog from "./RouteDetailDialog";
import {buildTrackOverview,readTrackOverview} from "../lib/activityTrackOverview";
import TrackOverviewPreview from "./TrackOverviewPreview";
import { requestConfirmation } from "./AppConfirmation";

const RouteMap=dynamic(()=>import("./RouteMap"),{ssr:false,loading:()=> <p role="status">Načítám mapu…</p>});

async function loadTrack(runId:string,signal:AbortSignal){
 const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
 const token=await user.getIdToken();
 if(auth.currentUser?.uid!==user.uid||signal.aborted)throw new Error("Přihlášení se změnilo.");
 const response=await fetch("/api/runs/track?runId="+encodeURIComponent(runId),{headers:{Authorization:"Bearer "+token},signal,cache:"no-store"});
 const result=await response.json();
 if(!response.ok)throw new Error(result.error||"Trasu se nepodařilo načíst.");
 const next=readTrack(result.points);
 if(!next||!hasTrack(next))throw new Error("Trasa není dostupná.");
 if(auth.currentUser?.uid!==user.uid||signal.aborted)throw new Error("Přihlášení se změnilo.");
 return next;
}

function TrackDetail({runId,points,allowRemove,onClose,onRemove}:{runId?:string;points?:TrackPoint[];allowRemove?:boolean;onClose:()=>void;onRemove:()=>void}){
 const [track,setTrack]=useState<TrackPoint[]|null>(points??null);
 const [error,setError]=useState("");
 const [retry,setRetry]=useState(0);
 const [busy,setBusy]=useState(false);
 useEffect(()=>{
   if(points||!runId)return;
   const ctrl=new AbortController();
   setError("");setTrack(null);
   void (async()=>{
     try{
       const next=await loadTrack(runId,ctrl.signal);
       if(!ctrl.signal.aborted)setTrack(next);
     }catch(e){if(!ctrl.signal.aborted)setError(e instanceof Error?e.message:"Trasu se nepodařilo načíst.");}
   })();
   return()=>ctrl.abort();
 },[points,runId,retry]);
 const remove=async()=>{
   if(!runId||busy||!await requestConfirmation("Trasa bude odstraněna ze záznamu. Ostatní údaje i fotografie zůstanou zachovány.","Odstranit trasu",true))return;
   setBusy(true);setError("");
   try{
     const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
     const token=await user.getIdToken();
     if(auth.currentUser?.uid!==user.uid)throw new Error("Přihlášení se změnilo.");
     const response=await fetch("/api/runs/track?runId="+encodeURIComponent(runId),{method:"DELETE",headers:{Authorization:"Bearer "+token}});
     const result=await response.json();
     if(!response.ok)throw new Error(result.error||"Trasu se nepodařilo odstranit.");
     onRemove();
   }catch(e){setError(e instanceof Error?e.message:"Trasu se nepodařilo odstranit.");}
   finally{setBusy(false);}
 };
 return <RouteDetailDialog title="Trasa aktivity" onDismiss={onClose}>
     {!track&&!error&&<p role="status">Načítám trasu…</p>}
     {error&&<p role="alert">{error}</p>}
     {!track&&error&&<button type="button" className="run-secondary-button" onClick={()=>setRetry(i=>i+1)}>Zkusit znovu</button>}
     {track&&<div className="route-detail-map"><RouteMap recordedTrack={track} name="Aktivita" interactive/></div>}
     {track&&<p className="activity-track-note">Výškové údaje z GPS jsou orientační. Při výpadku měření může část trasy chybět.</p>}
     {allowRemove&&runId&&<button type="button" className="detail-quiet-action is-danger" disabled={busy} onClick={()=>void remove()}><Trash2 size={16}/> Odstranit trasu ze záznamu</button>}
 </RouteDetailDialog>;
}
export default function TrackAttachment({preview,overviewJson,points,runId,allowRemove,compact=false}:{preview:string;overviewJson?:string;points?:TrackPoint[];runId?:string;allowRemove?:boolean;compact?:boolean}){
 const [open,setOpen]=useState(false),[removed,setRemoved]=useState(false);
 const [near,setNear]=useState(compact),[legacyTrack,setLegacyTrack]=useState<TrackPoint[]|null>(null);
 const ref=useRef<HTMLDivElement>(null);
 const storedOverview=useMemo(()=>points?buildTrackOverview(points):readTrackOverview(overviewJson),[points,overviewJson]);
 const legacyOverview=useMemo(()=>legacyTrack?buildTrackOverview(legacyTrack):null,[legacyTrack]);
 const overview=storedOverview??legacyOverview;
 useEffect(()=>{
  if(near||removed)return;
  const element=ref.current;if(!element)return;
  if(typeof IntersectionObserver==="undefined"){setNear(true);return;}
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){setNear(true);observer.disconnect();}
  },{rootMargin:"100px"});
  observer.observe(element);
  return()=>observer.disconnect();
 },[near,removed]);
 useEffect(()=>{
  // Old activities only contain a silhouette. Load their authenticated track
  // once when that particular card is near the viewport. New summaries need
  // no additional Firestore document read; detail remains lazy.
  if(!near||removed||storedOverview||!runId||legacyTrack)return;
  const ctrl=new AbortController();
  void loadTrack(runId,ctrl.signal).then(p=>{if(!ctrl.signal.aborted)setLegacyTrack(p);}).catch(()=>{/* silhouette remains usable; detail has its own retry */});
  return()=>ctrl.abort();
 },[near,removed,storedOverview,runId,legacyTrack]);
 if(!preview||removed)return null;
 return <>
   <div ref={ref} className={`activity-track-attachment${compact?" activity-track-attachment-compact":""}`}>
     <button type="button" className="activity-track-open" onClick={()=>setOpen(true)} aria-label="Otevřít trasu a výškový profil">
       <span className="activity-track-attachment-heading">
         <strong><MapPinned size={17}/> Trasa aktivity</strong>
         {overview?.elevation&&<span className="activity-track-gain">+{overview.elevation.gain} m <small>stoupání</small></span>}
         <ChevronRight className="activity-track-chevron" size={18} aria-hidden="true"/>
       </span>
       <TrackOverviewPreview overview={overview} preview={preview} visible={near} compact={compact}/>
     </button>
     {overview&&near&&<a className="activity-track-attribution" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>}
   </div>
   {open&&<TrackDetail points={points??legacyTrack??undefined} runId={runId} allowRemove={allowRemove} onClose={()=>setOpen(false)} onRemove={()=>{setRemoved(true);setOpen(false);}}/>}
 </>;
}
