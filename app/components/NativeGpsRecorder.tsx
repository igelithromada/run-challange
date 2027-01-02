"use client";
import {useCallback,useEffect,useRef,useState} from "react";
import {MapPin,Play,Pause,Square} from "lucide-react";
import ActivityMeasurementMetrics from "./ActivityMeasurementMetrics";
import ActivityGpsStatus,{type GpsStatusTone} from "./ActivityGpsStatus";
import { requestConfirmation } from "./AppConfirmation";
import { readTrack, hasTrack } from "../lib/activityTrack";
import LiveTrackToggle from "./LiveTrackToggle";
import {GPS_GOOD_ACCURACY} from "../lib/gpsTrackFilter";
import {nativeGps,type NativeGpsState} from "../lib/nativeGps";
import {saveRecorderDraft,clearRecovery,type MeasurementFinished} from "../lib/activityRecovery";
import type {ActivityType} from "../types";
export default function NativeGpsRecorder({type,ownerUid,onFinished,onActiveChange}:{type:ActivityType;ownerUid?:string;onFinished?:MeasurementFinished;onActiveChange?:(active:boolean)=>void}){
 const [state,setState]=useState<NativeGpsState|null>(null);
 const [error,setError]=useState("");const [busy,setBusy]=useState(false);
 const busyRef=useRef(false);const epoch=useRef(0);const consumed=useRef(false);
 const name=type==="chůze"?"Chůze":"Běh";
 const update=useCallback((s:NativeGpsState)=>{
  setState(s);
  if(!s.busyOther&&s.phase!=="idle"&&!consumed.current&&(s.seconds>0||s.meters>0))saveRecorderDraft(ownerUid,type,{elapsed:s.seconds,distance:s.meters,hasGap:s.gap,running:["waiting","running","paused"].includes(s.phase),savedAt:Date.now()});
 },[ownerUid,type]);
 const scopeKey=JSON.stringify([ownerUid,type]);
 const [scope,setScope]=useState(scopeKey);
 if(scope!==scopeKey){setScope(scopeKey);setState(null);setError("");setBusy(false);}
 useEffect(()=>{
  let active=true;let checking=false;let prepareSupported=false,permissionRequested=false,locationRequested=false;const generation=++epoch.current;consumed.current=false;
  busyRef.current=false;
  const refresh=async()=>{
   if(!active||!ownerUid||checking||busyRef.current||document.hidden)return;
   checking=true;
   try{
     let s=await nativeGps("state",ownerUid,type);
     if(!active||generation!==epoch.current||busyRef.current)return;
     prepareSupported=s.prepareSupported===true;
     if(prepareSupported&&s.phase==="idle"&&!s.busyOther&&!document.hidden){
       s=await nativeGps("prepare",ownerUid,type);
       // The user opened the GPS card. Request the OS permissions once.
       if(active&&generation===epoch.current&&!busyRef.current&&!document.hidden&&s.prepareNeedsPermission&&!permissionRequested){
         permissionRequested=true;
         s=await nativeGps("preparePermission",ownerUid,type);
       }
       // Only the APK can open Android's actual location settings resolution.
       // Do not reopen it in a loop if the user declines. A new measurement
       // card (or a new transition from enabled to disabled) can ask again.
       if(s.prepareNeedsLocation===false)locationRequested=false;
       if(active&&generation===epoch.current&&!busyRef.current&&!document.hidden&&s.prepareLocationSupported&&s.prepareNeedsLocation&&!s.prepareLocationPending&&!locationRequested){
         locationRequested=true;
         s=await nativeGps("prepareEnableLocation",ownerUid,type);
       }
     }
     if(active&&generation===epoch.current&&!busyRef.current){update(s);setError("");}
   }
   catch(e){if(active&&generation===epoch.current)setError(e instanceof Error?e.message:"GPS není dostupné.");}
   finally{checking=false;}
  };
  void refresh();const timer=window.setInterval(()=>void refresh(),1000);
  const resume=()=>{if(document.hidden&&prepareSupported&&ownerUid)void nativeGps("stopPrepare",ownerUid,type).catch(()=>{});else void refresh();};
  window.addEventListener("focus",resume);document.addEventListener("visibilitychange",resume);
  const invalidateRequests=()=>{epoch.current++;};
  return()=>{active=false;invalidateRequests();clearInterval(timer);window.removeEventListener("focus",resume);document.removeEventListener("visibilitychange",resume);if(prepareSupported&&ownerUid)void nativeGps("stopPrepare",ownerUid,type).catch(()=>{});};
 },[ownerUid,type,update]);
 const command=async(action:string)=>{
  if(!ownerUid||busyRef.current)return;const generation=epoch.current;
  busyRef.current=true;setBusy(true);setError("");
  try{
   const nativeAction=action==="start"&&state?.startConfirmedSupported?"startConfirmed":action;
   const s=await nativeGps(nativeAction,ownerUid,type);
   if(generation!==epoch.current)return;
   update(s);
   if(action==="discard")clearRecovery("gps",ownerUid,type);
   if(action==="stop" && (s.phase==="finished"||s.phase==="interrupted") && s.seconds>0) await transferMeasurement(s);
  }catch(e){if(generation===epoch.current)setError(e instanceof Error?e.message:"Příkaz se nepodařilo provést.");}
  finally{if(generation===epoch.current){busyRef.current=false;setBusy(false);}}
 };
 const confirmStop=async()=>{
  const generation=epoch.current;
  if(await requestConfirmation("Po ukončení můžeš aktivitu uložit.", "Ukončit měření", false, {title:"Ukončit měření trasy?",cancelLabel:"Pokračovat v měření"}) && generation===epoch.current) await command("stop");
 };
 const confirmDiscard=async()=>{
  const generation=epoch.current;
  if(await requestConfirmation("Naměřené údaje budou odstraněny.", "Zahodit měření", true)&&generation===epoch.current)await command("discard");
 };
 const transferMeasurement=async(s:NativeGpsState)=>{
  if(!ownerUid||!onFinished)return;
  // Do not discard the native measurement until the editable draft is safely persisted.
  const track=readTrack(s.track)??(s.trackAvailable?readTrack((await nativeGps("track",ownerUid,type)).track):null);
  if(s.trackAvailable&&!track)throw new Error("Trasu se nepodařilo načíst. Měření zůstalo zachováno.");
  if(onFinished({type,km:Number((s.meters/1000).toFixed(3)),seconds:s.seconds,hasGap:s.gap,track:track&&hasTrack(track)?track:undefined})===false){
   setError("Záznam se nepodařilo připravit. Měření zůstalo zachováno.");return;
  }
  consumed.current=true;
  clearRecovery("gps",ownerUid,type);
  await nativeGps("discard",ownerUid,type);
 };
 const finishMeasurement=async()=>{
  if(!ownerUid||!onFinished||busyRef.current||!state||state.seconds<=0)return;
  if(state.phase!=="finished"&&state.phase!=="interrupted")return;
  busyRef.current=true;setBusy(true);setError("");
  try{
   await transferMeasurement(state);
  }catch(e){setError(e instanceof Error?e.message:"Měření se nepodařilo předat.");}
  finally{busyRef.current=false;setBusy(false);}
 };
 const phase=state?.phase||"idle";const seconds=state?.seconds||0;const km=(state?.meters||0)/1000;
 const measuring=phase==="waiting"||phase==="running"||phase==="paused";
 const complete=phase==="finished"||phase==="interrupted";
 useEffect(()=>{onActiveChange?.(!state?.busyOther&&(measuring||complete||busy));},[state?.busyOther,measuring,complete,busy,onActiveChange]);
 const track=state?.busyOther?null:readTrack(state?.track);
 const idleBlocked=phase==="idle"&&(state?.prepareNeedsPermission===true||state?.status==="GPS vypnuto"||state?.status==="GPS není dostupné");
 const status=state?.prepareNeedsPermission?"Poloha není povolená":state?.status==="Připraveno"?(state.prepareSupported?(state.accuracy!=null&&state.accuracy<=GPS_GOOD_ACCURACY?"GPS připravena":"Zpřesňuji GPS…"):"GPS se ověří při spuštění"):state?.status==="Zpřesňuji polohu…"?"Zpřesňuji GPS…":state?.status||"Zpřesňuji GPS…";
 const tone:GpsStatusTone=state?.busyOther||idleBlocked||phase==="interrupted"||status==="GPS vypnuto"||status==="GPS nedostupné"?"error":status==="GPS aktivní"||status==="GPS připravena"||phase==="finished"?"ready":"waiting";
 const canEnableLocation=phase==="idle"&&state?.prepareLocationSupported===true&&state?.prepareNeedsLocation===true;
 const gpsHint=phase==="idle"?(state?.prepareNeedsPermission?"Povol přesnou polohu v nastavení telefonu.":idleBlocked?(canEnableLocation?"Pro měření je potřeba zapnout polohu.":"Zapni polohu v telefonu."):undefined):undefined;
 const loadLiveTrack=useCallback(async()=>{if(!ownerUid)return null;return readTrack((await nativeGps("track",ownerUid,type)).track);},[ownerUid,type]);
 return <section className="activity-recorder" aria-label={`Měření ${name.toLowerCase()}`}>
  <ActivityGpsStatus status={status} accuracy={state?.accuracy} tone={tone} hint={gpsHint}/>
  {!complete&&<p className="activity-recorder-help">Displej můžeš zamknout. Měření ukončíš také v oznámení.</p>}
  <ActivityMeasurementMetrics distanceKm={km} seconds={seconds} activityType={type}/>
  {!state?.busyOther&&(state?.trackAvailable||!!track?.length)&&<LiveTrackToggle points={track??undefined} position={state?.position} loadPoints={state?.trackAvailable?loadLiveTrack:undefined}/>}
  {state?.gap&&<p className="activity-recorder-warning" role="status">Část trasy se nemusela změřit. Před uložením zkontroluj vzdálenost.</p>}
  {state?.busyOther&&<p className="activity-recorder-warning">Jiné měření je rozpracované. Otevři jeho typ aktivity nebo ho ukonči v oznámení.</p>}
  {error&&<div className="activity-recorder-error" role="alert">{error}</div>}
  <div className="activity-recorder-actions">
   {state&&!state.busyOther&&phase==="idle"&&(canEnableLocation?
    <button type="button" className="run-primary-button gps-action-full" disabled={busy||!ownerUid||state.prepareLocationPending} onClick={()=>void command("prepareEnableLocation")}><MapPin size={18}/> {state.prepareLocationPending?"Otevírám polohu…":"Zapnout polohu"}</button>:
    <button type="button" className="run-primary-button gps-action-full" disabled={busy||!ownerUid||idleBlocked} onClick={()=>void command("start")}><Play size={18}/> Spustit {name.toLowerCase()}</button>)}
   {phase==="waiting"&&<span className="activity-recorder-gps"><MapPin size={17}/> Počkej na přesnější GPS. Měření začne automaticky.</span>}
   {(phase==="running"||phase==="paused")&&<button type="button" className="run-secondary-button gps-action" disabled={busy} onClick={()=>void command(phase==="paused"?"resume":"pause")}>{phase==="paused"?<Play size={18}/>:<Pause size={18}/>} {phase==="paused"?"Pokračovat":"Pozastavit"}</button>}
   {measuring&&<button type="button" className="run-primary-button gps-action" disabled={busy} onClick={()=>void confirmStop()}><Square size={17}/> Ukončit</button>}
   {complete&&seconds>0&&<button type="button" className="run-primary-button gps-action gps-action-finish" disabled={busy} onClick={()=>void finishMeasurement()}>Vytvořit záznam</button>}
   {complete&&<button type="button" className="detail-quiet-action is-danger gps-discard-action" disabled={busy} onClick={()=>void confirmDiscard()}>Zahodit měření</button>}
  </div>
 </section>;
}



