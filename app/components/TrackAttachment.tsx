"use client";
import { useState, useEffect, useRef, useMemo } from "react";
import dynamic from "next/dynamic";
import { MapPinned, ChevronRight, Trash2 } from "lucide-react";
import { auth } from "../lib/firebase";
import { useAuthUid } from "../lib/useAuthUid";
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

function TrackDetail({runId,track,loadError,onRetry,allowRemove,onClose,onRemove}:{runId?:string;track:TrackPoint[]|null;loadError:string;onRetry:()=>void;allowRemove?:boolean;onClose:()=>void;onRemove:()=>void}){
 const [error,setError]=useState("");
 const [busy,setBusy]=useState(false);
 const displayError=error||loadError;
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
     {!track&&!displayError&&<p role="status">Načítám trasu…</p>}
     {displayError&&<p role="alert">{displayError}</p>}
     {!track&&displayError&&<button type="button" className="run-secondary-button" onClick={onRetry}>Zkusit znovu</button>}
     {track&&<div className="route-detail-map"><RouteMap recordedTrack={track} name="Aktivita" interactive/></div>}
     {track&&<p className="activity-track-note">Výškové údaje z GPS jsou orientační. Při výpadku měření může část trasy chybět.</p>}
     {allowRemove&&runId&&<button type="button" className="detail-quiet-action is-danger" disabled={busy} onClick={()=>void remove()}><Trash2 size={16}/> Odstranit trasu ze záznamu</button>}
 </RouteDetailDialog>;
}
export default function TrackAttachment({preview,overviewJson,points,runId,allowRemove,compact=false}:{preview:string;overviewJson?:string;points?:TrackPoint[];runId?:string;allowRemove?:boolean;compact?:boolean}){
 const [open,setOpen]=useState(false),[removed,setRemoved]=useState(false);
 const [near,setNear]=useState(compact);
 const viewer=useAuthUid();
 const [retry,setRetry]=useState(0);
 const trackKey=useMemo(()=>JSON.stringify([viewer,runId,preview,overviewJson,retry]),[viewer,runId,preview,overviewJson,retry]);
 const [loaded,setLoaded]=useState<{key:string;track?:TrackPoint[];error?:string}|null>(null);
 const current=loaded?.key===trackKey?loaded:null;
 const track=points??current?.track??null;
 const ref=useRef<HTMLDivElement>(null);
 const storedOverview=useMemo(()=>points?buildTrackOverview(points):readTrackOverview(overviewJson),[points,overviewJson]);
 const legacyOverview=useMemo(()=>!storedOverview&&track?buildTrackOverview(track):null,[storedOverview,track]);
 const overview=storedOverview??legacyOverview;
 useEffect(()=>{
  if(near||removed)return;
  const element=ref.current;if(!element)return;
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Fallback for browsers without IntersectionObserver; it is an external capability check.
  if(typeof IntersectionObserver==="undefined"){setNear(true);return;}
  const observer=new IntersectionObserver(entries=>{
   if(entries.some(entry=>entry.isIntersecting)){setNear(true);observer.disconnect();}
  },{rootMargin:"100px"});
  observer.observe(element);
  return()=>observer.disconnect();
 },[near,removed]);
 // The old preview and the dialog share one fetch. Keep a successful
 // result while this card is mounted; a different account/route invalidates it.
 const needsTrack=!!runId&&!!viewer&&!removed&&!track&&(open||(!storedOverview&&near));
 useEffect(()=>{
  if(!needsTrack||!runId)return;
  const ctrl=new AbortController();
  void loadTrack(runId,ctrl.signal).then(result=>{
   if(!ctrl.signal.aborted)setLoaded({key:trackKey,track:result});
  }).catch(error=>{
   if(!ctrl.signal.aborted)setLoaded({key:trackKey,error:error instanceof Error?error.message:"Trasu se nepodařilo načíst."});
  });
  return()=>ctrl.abort();
 },[needsTrack,runId,trackKey,retry]);
 // Opening a legacy preview after a failed background request retries once.
 const openTrack=()=>{if(current?.error)setRetry(value=>value+1);setOpen(true);};
 if(!preview||removed)return null;
 return <>
   <div ref={ref} className={`activity-track-attachment${compact?" activity-track-attachment-compact":""}`}>
     <div className="activity-track-open">
       <span className="activity-track-attachment-heading">
         <strong><MapPinned size={17}/> Trasa aktivity</strong>
         {overview?.elevation&&<span className="activity-track-gain">+{overview.elevation.gain} m <small>stoupání</small></span>}
         <ChevronRight className="activity-track-chevron" size={18} aria-hidden="true"/>
       </span>
       <TrackOverviewPreview overview={overview} preview={preview} visible={near} compact={compact}/>
       <button type="button" className="activity-track-hit" onClick={openTrack} aria-label="Otevřít trasu a výškový profil"/>
     </div>
   </div>
   {open&&<TrackDetail track={track} loadError={current?.error||(!points&&!viewer?"Nejsi přihlášen.":"")} onRetry={()=>setRetry(value=>value+1)} runId={runId} allowRemove={allowRemove} onClose={()=>setOpen(false)} onRemove={()=>{setLoaded(null);setRemoved(true);setOpen(false);}}/>}
 </>;
}

