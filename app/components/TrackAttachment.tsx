"use client";
import { useState, useEffect } from "react";
import dynamic from "next/dynamic";
import { MapPinned, ChevronRight, Trash2 } from "lucide-react";
import { auth } from "../lib/firebase";
import { hasTrack, readTrack, type TrackPoint } from "../lib/activityTrack";
import CloseButton from "./CloseButton";
import OverlayDialog from "./OverlayDialog";
import { requestConfirmation } from "./AppConfirmation";

const RouteMap=dynamic(()=>import("./RouteMap"),{ssr:false,loading:()=> <p role="status">Načítám mapu…</p>});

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
       const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
       const token=await user.getIdToken();
       if(auth.currentUser?.uid!==user.uid)throw new Error("Přihlášení se změnilo.");
       const response=await fetch("/api/runs/track?runId="+encodeURIComponent(runId),{headers:{Authorization:"Bearer "+token},signal:ctrl.signal,cache:"no-store"});
       const result=await response.json();
       if(!response.ok)throw new Error(result.error||"Trasu se nepodařilo načíst.");
       const next=readTrack(result.points);
       if(!next||!hasTrack(next))throw new Error("Trasa není dostupná.");
       if(!ctrl.signal.aborted&&auth.currentUser?.uid===user.uid)setTrack(next);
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
 return <OverlayDialog className="route-detail-modal" label="Trasa aktivity" onDismiss={onClose}>
   <div className="activity-track-detail">
     <div className="route-detail-header"><div><h2>Trasa aktivity</h2></div><CloseButton label="Zavřít trasu" autoFocus onClick={onClose}/></div>
     {!track&&!error&&<p role="status">Načítám trasu…</p>}
     {error&&<p role="alert">{error}</p>}
     {!track&&error&&<button type="button" className="run-secondary-button" onClick={()=>setRetry(i=>i+1)}>Zkusit znovu</button>}
     {track&&<div className="route-detail-map"><RouteMap recordedTrack={track} name="Aktivita" interactive/></div>}
     {track&&<p className="activity-track-note">Výškové údaje z GPS jsou orientační. Při výpadku měření může část trasy chybět.</p>}
     {allowRemove&&runId&&<button type="button" className="detail-quiet-action is-danger" disabled={busy} onClick={()=>void remove()}><Trash2 size={16}/> Odstranit trasu ze záznamu</button>}
   </div>
 </OverlayDialog>;
}
export default function TrackAttachment({preview,points,runId,allowRemove}:{preview:string;points?:TrackPoint[];runId?:string;allowRemove?:boolean}){
 const [open,setOpen]=useState(false),[removed,setRemoved]=useState(false);
 if(!preview||removed)return null;
 return <>
   <button type="button" className="activity-track-attachment" onClick={()=>setOpen(true)} aria-label="Otevřít trasu a výškový profil">
     <svg viewBox="0 0 100 100" className="activity-track-preview" aria-hidden="true">
       <path d={preview} fill="none" stroke="currentColor" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
     </svg>
     <span><strong><MapPinned size={17}/> Trasa aktivity</strong><small>Mapa a výškový profil</small></span><ChevronRight size={18} aria-hidden="true"/>
   </button>
   {open&&<TrackDetail points={points} runId={runId} allowRemove={allowRemove} onClose={()=>setOpen(false)} onRemove={()=>{setRemoved(true);setOpen(false);}}/>}
 </>;
}
