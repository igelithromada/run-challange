"use client";
import {useState,useEffect} from "react";
import dynamic from "next/dynamic";
import { MapPinned } from "lucide-react";
import type { TrackPoint } from "../lib/activityTrack";

const LiveTrackMap=dynamic(()=>import("./LiveTrackMap"),{ssr:false,loading:()=> <p role="status">Načítám mapu…</p>});
export default function LiveTrackToggle({points,position,loadPoints}:{points?:TrackPoint[];position?:[number,number]|null;loadPoints?:()=>Promise<TrackPoint[]|null>}){
 const [open,setOpen]=useState(false),[loaded,setLoaded]=useState<TrackPoint[]|null>(null),[error,setError]=useState(false);
 useEffect(()=>{
   if(!open||!loadPoints)return;
   let active=true,busy=false;
   const refresh=async()=>{
     if(busy||document.hidden)return;busy=true;
     try{const p=await loadPoints();if(active){if(p){setLoaded(p);setError(false);}else setError(true);}}
     catch{if(active)setError(true);}finally{busy=false;}
   };
   void refresh();const interval=window.setInterval(()=>void refresh(),2500);
   return()=>{active=false;window.clearInterval(interval);};
 },[open,loadPoints]);
 const track=loadPoints?loaded:points;
 return <div className="activity-live-map-toggle">
   <button type="button" className="run-secondary-button gps-action" aria-expanded={open} onClick={()=>setOpen(v=>!v)}><MapPinned size={18}/>{open?"Skrýt mapu":"Zobrazit mapu"}</button>
   {open&&(track?.length?<LiveTrackMap points={track} position={position}/>:<p role="status">{error?"Trasu se nepodařilo načíst. GPS měření pokračuje.":"Načítám trasu…"}</p>)}
 </div>;
}
