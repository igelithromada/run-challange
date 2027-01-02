"use client";
import { appendTrackPoint, hasTrack, type TrackPoint } from "../lib/activityTrack";
import LiveTrackToggle from "./LiveTrackToggle";
import ActivityMeasurementMetrics from "./ActivityMeasurementMetrics";
import ActivityGpsStatus,{type GpsStatusTone} from "./ActivityGpsStatus";
import { requestConfirmation } from "./AppConfirmation";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { MapPin, Pause, Play, Square, Smartphone } from "lucide-react";
import { readRecorderDraft, saveRecorderDraft, clearRecovery, type MeasurementFinished } from "../lib/activityRecovery";
import type { ActivityType } from "../types";
import InstallPwaPrompt from "./InstallPwaPrompt";
import NativeGpsRecorder from "./NativeGpsRecorder";
import {hasNativeGps} from "../lib/nativeGps";
import {createBrowserGpsPreview,GPS_PREVIEW_PULSE_MS,type GpsPreviewSession,type GpsPreviewStatus} from "../lib/gpsPreview";
import {GpsTrackFilter,GPS_GOOD_ACCURACY,GPS_FALLBACK_ACCURACY,GPS_MAX_ACCURACY,GPS_ACQUIRE_TIMEOUT,validGpsFix,type GpsFix} from "../lib/gpsTrackFilter";

type ScreenStatus = "idle" | "requesting" | "held" | "unavailable" | "unsupported";
const SCREEN_RETRY_MS = 10000;
const GPS_BACKGROUND_GAP_MS = 10000;
const toGpsFix=(pos:GeolocationPosition):GpsFix=>({
  lat:pos.coords.latitude,lon:pos.coords.longitude,accuracy:pos.coords.accuracy,timestamp:pos.timestamp,
  speed:pos.coords.speed===null||!Number.isFinite(pos.coords.speed)||pos.coords.speed<0?null:pos.coords.speed,
  altitude:Number.isFinite(pos.coords.altitude)&&(pos.coords.altitudeAccuracy===null||pos.coords.altitudeAccuracy<=35)?pos.coords.altitude:null,
});


export function WebActivityRecorder({ type, onFinished, ownerUid,onActiveChange,initialGpsPreview }:{
  type:ActivityType; ownerUid?:string;
  onFinished?: MeasurementFinished; onActiveChange?:(active:boolean)=>void; initialGpsPreview?:GpsPreviewSession;
}) {
  const [running,setRunning]=useState(false);
  const gapDetected = useRef(false);
  const [hasGap, setHasGap] = useState(false);
  const flagGap = () => { gapDetected.current = true; setHasGap(true); };
  const [recoveryWarning,setRecoveryWarning]=useState("");
  const [paused,setPaused]=useState(false);
  const [elapsed,setElapsed]=useState(0);
  const [distance,setDistance]=useState(0);
  const [accuracy,setAccuracy]=useState<number|null>(null);
  const [gpsError,setGpsError]=useState("");
  const [requestingLocation,setRequestingLocation]=useState(false);
  const [backgrounded,setBackgrounded]=useState(false);
  const [gpsUnavailable,setGpsUnavailable]=useState(false);
  const [initialGpsState,setInitialGpsState]=useState<GpsPreviewStatus>("checking");
  const activeMeasurement=running||requestingLocation||elapsed>0;
  useEffect(()=>{onActiveChange?.(activeMeasurement);},[activeMeasurement,onActiveChange]);

  const readinessEpoch=useRef(0);
  const previewRef=useRef<GpsPreviewSession|null>(null);
  const startedAtRef=useRef<number|null>(null);
  const pausedAtRef=useRef<number|null>(null);
  const pausedTotalRef=useRef(0);
  const filterRef=useRef(new GpsTrackFilter());
  const [livePosition,setLivePosition]=useState<[number,number]|null>(null);
  const watchIdRef=useRef<number|null>(null);
  const fixHandlerRef=useRef<((pos:GeolocationPosition)=>void)|null>(null);
  const acquirePollRef=useRef<number|null>(null);
  const distanceRef=useRef(0);
  const trackRef=useRef<TrackPoint[]>([]);
  const [trackPoints,setTrackPoints]=useState<TrackPoint[]>([]);
  const updateTrack=(points:TrackPoint[])=>{trackRef.current=points;setTrackPoints(points);};
  const lastPersisted=useRef<{track:TrackPoint[];seconds:number;distance:number;running:boolean;gap:boolean}|null>(null);
  const recordPoint=(p:GpsFix,newSegment=false,refine=false)=>{
    if(refine&&trackRef.current.length){
      const last=trackRef.current.at(-1)!;
      const corrected=appendTrackPoint([],p.lat,p.lon,p.altitude,distanceRef.current)[0];
      if(corrected)updateTrack([...trackRef.current.slice(0,-1),[corrected[0],corrected[1],corrected[2],last[3],last[4]]]);
      return;
    }
    const next=appendTrackPoint(trackRef.current,p.lat,p.lon,p.altitude,distanceRef.current,newSegment);
    if(next!==trackRef.current)updateTrack(next);
  };
  const [screenStatus,setScreenStatus]=useState<ScreenStatus>("idle");
  const keepScreenOnRef=useRef(false);
  const wakeAttemptRef=useRef<symbol|null>(null);
  const hiddenAtRef=useRef<number|null>(null);
  const wakeLockRef=useRef<WakeLockSentinel|null>(null);
  const runningRef=useRef(false);
  const pausedRef=useRef(false);
  const gpsUnavailableRef=useRef(false);
  const acquiringFixRef=useRef(false);
  const gpsWatchdogFailuresRef=useRef(0);
  const lastGpsSuccessAtRef=useRef<number|null>(null);

  const activityName=type==="chůze"?"Chůze":"Běh";

  const activeSecondsAt = (now:number) => {
    const start=startedAtRef.current;
    if(start===null) return 0;
    const currentPause=pausedAtRef.current ? now-pausedAtRef.current : 0;
    return Math.max(0,Math.round((now-start-pausedTotalRef.current-currentPause)/1000));
  };

  const persist=()=>{
    if(distanceRef.current<=0&&startedAtRef.current===null)return;
    const seconds=runningRef.current?activeSecondsAt(Date.now()):elapsed;
    const snapshot={track:trackRef.current,seconds,distance:distanceRef.current,running:runningRef.current,gap:gapDetected.current};
    const previous=lastPersisted.current;
    if(previous&&previous.track===snapshot.track&&previous.seconds===snapshot.seconds&&previous.distance===snapshot.distance&&previous.running===snapshot.running&&previous.gap===snapshot.gap)return;
    const saved=saveRecorderDraft(ownerUid,type,{elapsed:seconds,distance:snapshot.distance,hasGap:snapshot.gap,track:snapshot.track,running:snapshot.running,savedAt:Date.now()});
    if(saved)lastPersisted.current=snapshot;
    if(ownerUid)setRecoveryWarning(saved?"":"Měření se nepodařilo zálohovat do telefonu. Nezavírej aplikaci.");
  };

  const reset=()=>{
    releaseWakeLock();
    clearRecovery("gps",ownerUid,type);setRecoveryWarning("");
    setRunning(false);
    setPaused(false);
    gapDetected.current = false; setHasGap(false);
    setElapsed(0);
    setDistance(0);
    setAccuracy(null);
    setGpsError("");
    setBackgrounded(false);
    setRequestingLocation(false);
    setGpsUnavailable(false);
    runningRef.current=false;
    pausedRef.current=false;
    gpsUnavailableRef.current=false;
    acquiringFixRef.current=false;
    gpsWatchdogFailuresRef.current=0;
    lastGpsSuccessAtRef.current=null;
    startedAtRef.current=null;
    pausedAtRef.current=null;
    pausedTotalRef.current=0;
    filterRef.current.reset();
    distanceRef.current=0;
    updateTrack([]);lastPersisted.current=null;setLivePosition(null);
  };

  const acquireWakeLock=async()=>{
    if(!keepScreenOnRef.current || wakeLockRef.current || wakeAttemptRef.current) return;
    if(!navigator.wakeLock?.request){
      setScreenStatus("unsupported");
      return;
    }
    const pageIsHidden=()=>document.visibilityState==="hidden";
    if(pageIsHidden()) return;

    const attempt=Symbol();
    wakeAttemptRef.current=attempt;
    setScreenStatus(status=>status==="idle" ? "requesting" : status);
    try {
      const lock=await navigator.wakeLock.request("screen");
      if(wakeAttemptRef.current!==attempt || !keepScreenOnRef.current || pageIsHidden()){
        if(!lock.released) await lock.release();
        return;
      }
      if(lock.released){
        setScreenStatus("unavailable");
        return;
      }
      wakeLockRef.current=lock;
      lock.addEventListener("release",()=>{
        if(wakeLockRef.current!==lock) return;
        wakeLockRef.current=null;
        setScreenStatus("unavailable");
      });
      setScreenStatus("held");
    } catch {
      if(wakeAttemptRef.current===attempt) setScreenStatus("unavailable");
    } finally {
      if(wakeAttemptRef.current===attempt) wakeAttemptRef.current=null;
    }
  };

  const keepScreenOn=()=>{
    keepScreenOnRef.current=true;
    void acquireWakeLock();
  };

  const releaseWakeLock=(stop=true)=>{
    if(stop) keepScreenOnRef.current=false;
    wakeAttemptRef.current=null;
    const lock=wakeLockRef.current;
    wakeLockRef.current=null;
    setScreenStatus(stop ? "idle" : "unavailable");
    if(lock && !lock.released) void lock.release().catch(()=>{});
  };

  const stopAcquirePoll=()=>{if(acquirePollRef.current!==null){window.clearInterval(acquirePollRef.current);acquirePollRef.current=null;}};

  const stopGps=()=>{
    stopAcquirePoll();fixHandlerRef.current=null;
    readinessEpoch.current++;
    if(watchIdRef.current!==null) navigator.geolocation.clearWatch(watchIdRef.current);
    watchIdRef.current=null;
    filterRef.current.reset();
  };

  const markGpsUnavailable=(message:string)=>{
    setInitialGpsState("off");
    setAccuracy(null);
    if(!runningRef.current) {
      setGpsUnavailable(true);
      setGpsError(message);
      return;
    }
    flagGap();
    gpsUnavailableRef.current=true;
    setGpsUnavailable(true);
    setGpsError(message);
    if(!pausedRef.current) {
      pausedAtRef.current=Date.now();
      pausedRef.current=true;
      setElapsed(activeSecondsAt(Date.now()));
      setPaused(true);
    }
    stopGps();
    persist();
  };

  const startGps=(onFirstFix?:()=>void,notBefore?:number)=>{
    if(!("geolocation" in navigator)){
      setGpsError("Tento prohlížeč nepodporuje GPS.");
      return false;
    }
    setGpsError("");
    try {
      const epoch=readinessEpoch.current;
      const onFix=(pos:GeolocationPosition)=>{
        if(epoch!==readinessEpoch.current)return;
        const p=toGpsFix(pos);
        const now=Date.now();
        if(!validGpsFix(p)||p.timestamp>now+1000||now-p.timestamp>10000)return;
        if(acquiringFixRef.current&&notBefore!==undefined&&p.timestamp<notBefore)return;
        setAccuracy(Math.round(p.accuracy));
        lastGpsSuccessAtRef.current=now;
        gpsWatchdogFailuresRef.current=0;
        if(!acquiringFixRef.current&&(!runningRef.current||pausedRef.current||gpsUnavailableRef.current))return;

        const decision=filterRef.current.observe(p);
        if(decision.gap)flagGap();
        if(decision.kind==="ignored")return;
        if(acquiringFixRef.current){
          if(decision.kind!=="anchor")return;
          acquiringFixRef.current=false;stopAcquirePoll();
          onFirstFix?.();
          if(!runningRef.current||pausedRef.current)return;
          recordPoint(p,true);
          setLivePosition([p.lon,p.lat]);
          persist();
          return;
        }
        // Keep the map's current position independent of the distance filter.
        if(p.accuracy<=GPS_MAX_ACCURACY){setLivePosition([p.lon,p.lat]);setGpsError("");}
        if(decision.kind==="anchor"){recordPoint(p,true);persist();}
        else if(decision.kind==="refine"){recordPoint(p,false,true);persist();}
        else if(decision.kind==="move"){
          distanceRef.current+=decision.meters;
          setDistance(distanceRef.current);
          recordPoint(p);
          persist();
        }
      };
      const onError=(err:GeolocationPositionError)=>{
        if(epoch!==readinessEpoch.current)return;
        if(err.code===3&&acquiringFixRef.current)return;
        if(err.code===1) {
          markGpsUnavailable("Přístup k poloze není povolen. Zapni polohu v telefonu a zkus GPS znovu.");
          setInitialGpsState("permission");
        } else if(err.code===2) {
          setInitialGpsState("off");
          markGpsUnavailable("GPS není dostupné. Zapni polohu v telefonu a zkus GPS znovu.");
        } else {
          setGpsError("GPS signál se nepodařilo získat. Zkontroluj polohu v telefonu.");
        }
        if(acquiringFixRef.current){
          acquiringFixRef.current=false;
          stopGps();
          setInitialGpsState(err.code===1?"permission":"off");
          if(runningRef.current)markGpsUnavailable("GPS signál se nepodařilo získat. Zkus GPS znovu.");
          else releaseWakeLock();
        }
        setRequestingLocation(false);
      };
      fixHandlerRef.current=onFix;
      watchIdRef.current=navigator.geolocation.watchPosition(onFix,onError,{enableHighAccuracy:true,maximumAge:0,timeout:20000});
      if(acquiringFixRef.current){
        let pending=false;
        // Some browsers only emit watch updates when the reported position changes.
        // During the initial lock, explicitly request fresh fixes as well.
        acquirePollRef.current=window.setInterval(()=>{
          if(pending||epoch!==readinessEpoch.current||!acquiringFixRef.current||document.hidden)return;
          pending=true;
          navigator.geolocation.getCurrentPosition(pos=>{pending=false;if(acquiringFixRef.current)onFix(pos);},()=>{pending=false;},{enableHighAccuracy:true,maximumAge:0,timeout:4000});
        },2000);
      }
    } catch {
      setInitialGpsState("off");
      setGpsError("GPS se nepodařilo spustit.");
      return false;
    }
    return true;
  };

  const start=()=>{
    if(!("geolocation" in navigator)){
      setInitialGpsState("off");
      setGpsError("Tento prohlížeč nepodporuje GPS.");
      return;
    }

    const clickedAt=Date.now();
    const warm=previewRef.current?.recent()??[];
    // Transfer the warm fixes and release the preview immediately; the active
    // watch starts in this same click rather than competing with the preview.
    previewRef.current?.dispose();previewRef.current=null;
    stopGps();
    setGpsError("");
    setInitialGpsState("checking");
    setGpsUnavailable(false);
    gpsUnavailableRef.current=false;
    setRequestingLocation(true);
    setInitialGpsState("checking");
    acquiringFixRef.current=true;
    gpsWatchdogFailuresRef.current=0;
    lastGpsSuccessAtRef.current=null;
    gapDetected.current = false; setHasGap(false);
    setElapsed(0);
    setDistance(0);
    setPaused(false);
    setRunning(false);
    runningRef.current=false;
    pausedRef.current=false;
    startedAtRef.current=null;
    pausedAtRef.current=null;
    pausedTotalRef.current=0;
    distanceRef.current=0;
    updateTrack([]);lastPersisted.current=null;setLivePosition(null);
    filterRef.current.reset();
    // At most two fresh pre-start fixes seed the quality gate. The third,
    // from the active watch, sets the start; no pre-start route or time.
    for(const position of warm){
      const fix=toGpsFix(position);
      if(validGpsFix(fix)&&fix.accuracy<=GPS_GOOD_ACCURACY)filterRef.current.observe(fix);
      else filterRef.current.reset();
    }

    keepScreenOn();
    const started=startGps(()=>{
      if(runningRef.current) return;
      startedAtRef.current=Date.now();
      runningRef.current=true;
      pausedRef.current=false;
      setRequestingLocation(false);
      setRunning(true);
      setGpsUnavailable(false);
      setInitialGpsState("ready");
    },clickedAt);

    if(!started){
      acquiringFixRef.current=false;
      setRequestingLocation(false);
      releaseWakeLock();
    }
  };

  const pause=(now: number)=>{
    if(!runningRef.current) return;

    if(!pausedRef.current){
      pausedAtRef.current=now;
      pausedRef.current=true;
      setElapsed(activeSecondsAt(now));
      setPaused(true);
      releaseWakeLock();
      // An intentional pause must stop the receiver as well as the clock.
      // Otherwise a late error from the old watch can trigger automatic recovery.
      stopGps();
      persist();
      return;
    }

    retryGps();
  };

  const retryGps=()=>{
    if(!runningRef.current) return;
    stopGps();
    setRequestingLocation(true);
    setInitialGpsState("checking");
    setGpsUnavailable(false);
    gpsUnavailableRef.current=false;
    acquiringFixRef.current=true;
    gpsWatchdogFailuresRef.current=0;
    lastGpsSuccessAtRef.current=null;
    setGpsError("");
    keepScreenOn();
    const started=startGps(()=>{
      const now=Date.now();
      if(pausedAtRef.current) pausedTotalRef.current+=now-pausedAtRef.current;
      pausedAtRef.current=null;
      pausedRef.current=false;
      setPaused(false);
      setRequestingLocation(false);
      setGpsUnavailable(false);
      gpsUnavailableRef.current=false;
      setGpsError("");
      setInitialGpsState("ready");
    });
    if(!started){
      acquiringFixRef.current=false;
      setRequestingLocation(false);
      markGpsUnavailable("GPS se nepodařilo spustit. Zkus GPS znovu.");
    }
  };

  const finishDraft=(seconds:number)=>{
    if(seconds<=0){
      setGpsError("Měření ještě nebylo dokončeno.");
      return;
    }
    if (!onFinished) return;
    const accepted=onFinished({type,km:Number((distanceRef.current/1000).toFixed(3)),seconds,hasGap:gapDetected.current,track:hasTrack(trackRef.current)?trackRef.current:undefined});
    if(accepted===false){setGpsError("Záznam se nepodařilo připravit. Měření zůstalo zachováno.");return;}
    reset();
  };

  const stop=async()=>{
    if(!runningRef.current) return;
    const started=startedAtRef.current;
    if(!await requestConfirmation("Po ukončení můžeš aktivitu uložit.", "Ukončit měření", false, {title:"Ukončit měření trasy?",cancelLabel:"Pokračovat v měření"})) return;
    if(!runningRef.current || startedAtRef.current!==started) return;
    acquiringFixRef.current=false;
    stopGps();
    releaseWakeLock();
    const end=Date.now();
    const finalSeconds=Math.max(1,activeSecondsAt(end));
    saveRecorderDraft(ownerUid,type,{elapsed:finalSeconds,distance:distanceRef.current,hasGap:gapDetected.current,track:trackRef.current,running:false,savedAt:end});
    setElapsed(finalSeconds);
    setRunning(false);
    setPaused(false);
    runningRef.current=false;
    pausedRef.current=false;
    pausedAtRef.current=null;
    setRequestingLocation(false);
    if(onFinished) finishDraft(finalSeconds);
  };

  // Adopt the watch opened by the user's click; don't wait for an initial
  // one-shot fix or stop/restart the warm receiver when loading the screen.
  const previewEnabled=!running&&!requestingLocation&&elapsed===0;
  useEffect(() => {
    // The restoration effect runs after this one on mount. Never open a
    // location watch merely to restore a paused or completed activity.
    if(!previewEnabled || readRecorderDraft(ownerUid,type))return;
    const preview=initialGpsPreview&&!initialGpsPreview.disposed?initialGpsPreview:createBrowserGpsPreview(GPS_GOOD_ACCURACY);
    previewRef.current=preview;
    const unsubscribe=preview.subscribe((status,accuracy)=>{
      if(runningRef.current||acquiringFixRef.current)return;
      setInitialGpsState(status);setAccuracy(accuracy);
      if(accuracy!==null){setGpsUnavailable(false);gpsUnavailableRef.current=false;setGpsError("");}
    });
    const refresh=()=>{
      if(runningRef.current||acquiringFixRef.current)return;
      if(document.hidden)preview.suspend();else void preview.refresh();
    };
    refresh();
    const pulse=window.setInterval(refresh,GPS_PREVIEW_PULSE_MS);
    window.addEventListener("focus",refresh);window.addEventListener("pageshow",refresh);
    document.addEventListener("visibilitychange",refresh);
    return()=>{
      unsubscribe();preview.dispose();if(previewRef.current===preview)previewRef.current=null;
      window.clearInterval(pulse);
      window.removeEventListener("focus",refresh);window.removeEventListener("pageshow",refresh);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[previewEnabled,ownerUid,type,initialGpsPreview]);

  // The timer and browser subscriptions must remain stable while display state
  // changes. Effect Events use the latest committed handlers, not stale closures.
  const persistFromEffect=useEffectEvent(persist);
  const retryGpsFromEffect=useEffectEvent(retryGps);
  const markUnavailableFromEffect=useEffectEvent(markGpsUnavailable);
  const stopGpsFromEffect=useEffectEvent(stopGps);
  const startGpsFromEffect=useEffectEvent(startGps);

  useEffect(()=>{
    if(!running) return;
    const timer=window.setInterval(()=>{
      setElapsed(activeSecondsAt(Date.now()));
      persistFromEffect();
    },1000);
    return()=>window.clearInterval(timer);
  },[running,ownerUid,type]);

  useEffect(()=>{
    if(!running) return;

    let pending=false,active=true;
    const watchdog=window.setInterval(()=>{
      if (!active||pending||!runningRef.current || document.hidden || acquiringFixRef.current || (pausedRef.current && !gpsUnavailableRef.current)) return;
      if (watchIdRef.current !== null && !gpsUnavailableRef.current && lastGpsSuccessAtRef.current !== null && Date.now() - lastGpsSuccessAtRef.current < 8000) return;
      const epoch=readinessEpoch.current;
      pending=true;
      navigator.geolocation.getCurrentPosition(
        pos=>{
          pending=false;
          if(!active||epoch!==readinessEpoch.current||!runningRef.current || (pausedRef.current && !gpsUnavailableRef.current)) return;
          const fix=toGpsFix(pos),now=Date.now();
          if(!validGpsFix(fix)||fix.timestamp>now+1000||now-fix.timestamp>10000)return;
          lastGpsSuccessAtRef.current = now;
          gpsWatchdogFailuresRef.current = 0;
          setAccuracy(Math.round(pos.coords.accuracy));
          if(gpsUnavailableRef.current && pos.coords.accuracy <= GPS_FALLBACK_ACCURACY)retryGpsFromEffect();
          else if(!gpsUnavailableRef.current)fixHandlerRef.current?.(pos);
        },
        err=>{
          pending=false;
          if(!active||epoch!==readinessEpoch.current||!runningRef.current || (pausedRef.current && !gpsUnavailableRef.current)) return;
          gpsWatchdogFailuresRef.current += 1;
          const lastSuccessAge = lastGpsSuccessAtRef.current === null
            ? Infinity
            : Date.now() - lastGpsSuccessAtRef.current;

          if(err.code===1 || err.code===2) {
            markUnavailableFromEffect(err.code===1
              ? "Přístup k poloze není povolen. Zapni polohu v telefonu a zkus GPS znovu."
              : "GPS není dostupné. Zapni polohu v telefonu a zkus GPS znovu.");
            return;
          }

          // Některé telefony po vypnutí systémové polohy vrátí nejprve timeout
          // místo chyby 2. Teprve několik po sobě jdoucích timeoutů označí GPS
          // jako nedostupné, aby krátký výpadek signálu nezastavil měření.
          if(err.code===3 && gpsWatchdogFailuresRef.current >= 3 && lastSuccessAge > 8000) {
            markUnavailableFromEffect("GPS není dostupné. Zapni polohu v telefonu a zkus GPS znovu.");
          }
        },
        {enableHighAccuracy:true,maximumAge:0,timeout:2000}
      );
    },2500);

    return()=>{active=false;window.clearInterval(watchdog);};
  },[running,ownerUid,type]);

  useEffect(()=>{
    const onVisibility=()=>{
      if(document.visibilityState==="hidden"){
        if(!keepScreenOnRef.current && !runningRef.current) return;
        hiddenAtRef.current ??= Date.now();
        if(runningRef.current){
          setBackgrounded(true);
          persistFromEffect();
        }
        if(keepScreenOnRef.current) releaseWakeLock(false);
        return;
      }

      const hiddenAt=hiddenAtRef.current;
      hiddenAtRef.current=null;
      setBackgrounded(false);
      if(hiddenAt!==null && Date.now()-hiddenAt>=GPS_BACKGROUND_GAP_MS && runningRef.current && !pausedRef.current){
        const fixAt=filterRef.current.lastGoodAt;
        if(fixAt===null || Date.now()-fixAt>=GPS_BACKGROUND_GAP_MS){
          flagGap();
          stopGpsFromEffect();
          if(!startGpsFromEffect()) markUnavailableFromEffect("GPS se po návratu nepodařilo spustit. Zkus GPS znovu.");
          persistFromEffect();
        }
      }
      void acquireWakeLock();
    };
    const onPageHide=()=>{if(runningRef.current)persistFromEffect();};
    document.addEventListener("visibilitychange",onVisibility);
    window.addEventListener("pageshow",onVisibility);
    window.addEventListener("pagehide",onPageHide);
    return()=>{
      document.removeEventListener("visibilitychange",onVisibility);
      window.removeEventListener("pageshow",onVisibility);
      window.removeEventListener("pagehide",onPageHide);
    };
  },[ownerUid,type]);

  useEffect(()=>{
    if(!running && !requestingLocation) return;
    const retry=window.setInterval(()=>void acquireWakeLock(),SCREEN_RETRY_MS);
    return()=>window.clearInterval(retry);
  },[running,requestingLocation]);

  useEffect(()=>{
    const saved=readRecorderDraft(ownerUid,type);
    if(saved){
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore the persisted GPS session from device storage after mount.
      if (saved.hasGap || saved.running) flagGap();
      updateTrack(saved.track??[]);lastPersisted.current=null;
      distanceRef.current=saved.distance;setDistance(saved.distance);setElapsed(saved.elapsed);
      if(saved.running){
        startedAtRef.current=Date.now()-saved.elapsed*1000;pausedAtRef.current=Date.now();
        runningRef.current=true;pausedRef.current=true;setRunning(true);setPaused(true);
        setGpsError("Měření bylo obnoveno a je pozastavené. Při pokračování znovu ověříme GPS.");
      }else setGpsError("Dokončené měření bylo obnoveno. Můžeš ho použít pro záznam.");
    }
    return()=>{if(runningRef.current)persist();startedAtRef.current=null;runningRef.current=false;stopGps();releaseWakeLock();};
    // eslint-disable-next-line react-hooks/exhaustive-deps -- Cleanup must persist to the original owner/activity scope, not the next render.
  },[ownerUid,type]);


  const cancelAcquisition=(timedOut=false)=>{
    if(!acquiringFixRef.current)return;
    acquiringFixRef.current=false;
    stopGps();
    setRequestingLocation(false);
    setInitialGpsState("uncertain");
    releaseWakeLock();
    if(runningRef.current){
      gpsUnavailableRef.current=true;
      setGpsUnavailable(true);
      setGpsError(timedOut?"GPS stále není dostatečně přesná. Zkus to znovu venku.":"Ověření polohy bylo přerušeno.");
    }else{
      setGpsUnavailable(false);
      setGpsError(timedOut?"GPS stále není dostatečně přesná. Zkus měření spustit venku.":"");
    }
  };

  const cancelAcquisitionFromEffect=useEffectEvent(cancelAcquisition);
  useEffect(()=>{
    if(!requestingLocation)return;
    const timeout=window.setTimeout(()=>cancelAcquisitionFromEffect(true),GPS_ACQUIRE_TIMEOUT);
    return()=>window.clearTimeout(timeout);
  },[requestingLocation,ownerUid,type]);

  const status=requestingLocation
    ? "Zpřesňuji GPS…"
    : running&&gpsUnavailable
      ? "Poloha nedostupná"
      : running
        ? paused
          ? "Pozastaveno"
          : backgrounded
            ? "Aplikace na pozadí"
            : accuracy!==null&&accuracy>GPS_MAX_ACCURACY?"Slabý GPS signál":"GPS aktivní"
        : elapsed>0
          ? "Měření dokončeno"
          : initialGpsState === "off"
            ? "Poloha nedostupná"
            : initialGpsState==="checking" ? "Zpřesňuji GPS…"
              : initialGpsState==="permission" ? "Poloha není povolená"
              : initialGpsState==="uncertain" ? "Zpřesňuji GPS…"
              : "GPS připravena";

  const idleBlocked=!running&&!requestingLocation&&elapsed===0&&(initialGpsState==="permission"||initialGpsState==="off");
  const tone:GpsStatusTone=gpsUnavailable||idleBlocked?"error":backgrounded?"background":paused||requestingLocation||(running&&accuracy!==null&&accuracy>GPS_MAX_ACCURACY)||(!running&&elapsed===0&&initialGpsState!=="ready")?"waiting":"ready";
  const gpsHint=idleBlocked?"Zapni polohu v telefonu a povol přístup k poloze pro tuto aplikaci.":undefined;
  const distanceKm=distance/1000;
  const canContinue=!running && !requestingLocation && elapsed>0;

  return <section className="activity-recorder" aria-label={`Měření ${activityName.toLowerCase()}`}>
    {!running && elapsed===0 && !requestingLocation && <InstallPwaPrompt compact type={type} />}

    <ActivityGpsStatus status={status} accuracy={accuracy} tone={tone} hint={gpsHint}/>

    {(running || elapsed===0) && <p className="activity-recorder-help">
      Při měření nech aplikaci otevřenou a nezamykej displej. Jinak může dojít k výpadku měření.
    </p>}
    {(requestingLocation || running && (!paused || gpsUnavailable)) && !backgrounded && screenStatus!=="idle" && <>
      <small className="activity-recorder-gps" role="status">
        {screenStatus==="held" ? "Displej zůstává zapnutý." :
          screenStatus==="requesting" ? "Zapínám ochranu proti zhasnutí…" :
          screenStatus==="unsupported" ? "Prohlížeč neumí udržet displej zapnutý. Prodluž čas zhasnutí v nastavení telefonu." :
          "Udržování displeje se nezapnulo. Zkontroluj úsporný režim nebo prodluž čas zhasnutí displeje."}
      </small>
      {screenStatus==="unavailable" && <button type="button" className="run-secondary-button gps-action" onClick={keepScreenOn}>
        <Smartphone size={17}/> Zkusit udržet displej zapnutý
      </button>}
    </>}

    <ActivityMeasurementMetrics distanceKm={distanceKm} seconds={elapsed} activityType={type}/>
    {(running||canContinue)&&trackPoints.length>0&&<LiveTrackToggle points={trackPoints} position={livePosition}/>}

    {requestingLocation&&<p className="activity-recorder-help" role="status">Počkej na přesnější GPS. Měření začne automaticky.</p>}
    {hasGap && <p className="activity-recorder-warning" role="status">Část trasy se kvůli výpadku GPS nezměřila. Před uložením zkontroluj vzdálenost.</p>}
    {recoveryWarning&&<div className="activity-recorder-warning" role="status">{recoveryWarning}</div>}
    {gpsError && <div className="activity-recorder-error">{gpsError}</div>}
    {backgrounded && <div className="activity-recorder-warning"><Smartphone size={18}/> Telefon je zamčený nebo aplikace běží na pozadí. Prohlížeč může GPS omezit; po návratu zkontroluj výsledek.</div>}

    <div className="activity-recorder-actions">
      {!running && elapsed===0 && !requestingLocation && <button type="button" className="run-primary-button gps-action-full" onClick={start}><Play size={18}/> Spustit {activityName.toLowerCase()}</button>}
      {requestingLocation && <button type="button" className="run-secondary-button gps-action-full" onClick={()=>cancelAcquisition()}><Square size={18}/> Zrušit čekání na GPS</button>}
      {running && !requestingLocation && !gpsUnavailable && <button type="button" className="run-secondary-button gps-action" onClick={()=>pause(Date.now())}>{paused?<Play size={18}/>:<Pause size={18}/>} {paused?"Pokračovat":"Pozastavit"}</button>}
      {running && !requestingLocation && gpsUnavailable && <button type="button" className="run-secondary-button gps-action" onClick={retryGps}><MapPin size={18}/> Zkusit GPS znovu</button>}
      {running && <button type="button" className="run-primary-button gps-action" onClick={stop}><Square size={17}/> Ukončit</button>}
      {canContinue && <button type="button" className="run-primary-button gps-action gps-action-finish" onClick={()=>finishDraft(elapsed)}>Vytvořit záznam</button>}
      {!running && elapsed>0 && <button type="button" className="detail-quiet-action is-danger gps-discard-action" onClick={async()=>{if(await requestConfirmation("Naměřené údaje budou odstraněny.", "Zahodit měření", true)&&!runningRef.current)reset();}}>Zahodit měření</button>}
    </div>
  </section>;
}

export default function ActivityRecorder(props:{type:ActivityType;ownerUid?:string;onFinished?:MeasurementFinished;onActiveChange?:(active:boolean)=>void;initialGpsPreview?:GpsPreviewSession}){return hasNativeGps()?<NativeGpsRecorder {...props}/>:<WebActivityRecorder {...props}/>;}



