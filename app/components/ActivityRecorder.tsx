"use client";
import { appendTrackPoint, hasTrack, type TrackPoint } from "../lib/activityTrack";
import LiveTrackToggle from "./LiveTrackToggle";
import ActivityMeasurementMetrics from "./ActivityMeasurementMetrics";
import ActivityGpsStatus,{type GpsStatusTone} from "./ActivityGpsStatus";
import { requestConfirmation } from "./AppConfirmation";

import { useEffect, useRef, useState } from "react";
import { MapPin, Pause, Play, Square, Smartphone } from "lucide-react";
import { readRecorderDraft, saveRecorderDraft, clearRecovery, type MeasurementFinished } from "../lib/activityRecovery";
import type { ActivityType } from "../types";
import InstallPwaPrompt from "./InstallPwaPrompt";
import NativeGpsRecorder from "./NativeGpsRecorder";
import {hasNativeGps} from "../lib/nativeGps";
import {GpsTrackFilter,GPS_GOOD_ACCURACY,GPS_FALLBACK_ACCURACY,GPS_MAX_ACCURACY,GPS_ACQUIRE_TIMEOUT,validGpsFix,type GpsFix} from "../lib/gpsTrackFilter";

type ScreenStatus = "idle" | "requesting" | "held" | "unavailable" | "unsupported";
const SCREEN_RETRY_MS = 10000;
const GPS_BACKGROUND_GAP_MS = 10000;

export function WebActivityRecorder({ type, onFinished, ownerUid,onActiveChange }:{
  type:ActivityType; ownerUid?:string;
  onFinished?: MeasurementFinished; onActiveChange?:(active:boolean)=>void;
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
  const [initialGpsState,setInitialGpsState]=useState<"checking"|"ready"|"off"|"permission"|"uncertain">("checking");
  const activeMeasurement=running||requestingLocation||elapsed>0;
  useEffect(()=>{onActiveChange?.(activeMeasurement);},[activeMeasurement,onActiveChange]);

  const readinessEpoch=useRef(0);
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
  const [,refreshTrack]=useState(0);
  const recordPoint=(p:GpsFix,newSegment=false,refine=false)=>{
    if(refine&&trackRef.current.length){
      const last=trackRef.current.at(-1)!;
      const corrected=appendTrackPoint([],p.lat,p.lon,p.altitude,distanceRef.current)[0];
      if(corrected){trackRef.current=[...trackRef.current.slice(0,-1),[corrected[0],corrected[1],corrected[2],last[3],last[4]]];refreshTrack(v=>v+1);}
      return;
    }
    const next=appendTrackPoint(trackRef.current,p.lat,p.lon,p.altitude,distanceRef.current,newSegment);
    if(next!==trackRef.current){trackRef.current=next;refreshTrack(v=>v+1);}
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
    const saved=saveRecorderDraft(ownerUid,type,{elapsed:seconds,distance:distanceRef.current,hasGap:gapDetected.current,track:trackRef.current,running:runningRef.current,savedAt:Date.now()});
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
    trackRef.current=[];setLivePosition(null);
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
  };

  const startGps=(onFirstFix?:()=>void)=>{
    if(!("geolocation" in navigator)){
      setGpsError("Tento prohlížeč nepodporuje GPS.");
      return false;
    }
    setGpsError("");
    try {
      const epoch=readinessEpoch.current;
      const onFix=(pos:GeolocationPosition)=>{
        if(epoch!==readinessEpoch.current)return;
        const p:GpsFix={
          lat:pos.coords.latitude,
          lon:pos.coords.longitude,
          accuracy:pos.coords.accuracy,
          timestamp:pos.timestamp,
          speed:pos.coords.speed===null||!Number.isFinite(pos.coords.speed)||pos.coords.speed<0?null:pos.coords.speed,
          altitude: Number.isFinite(pos.coords.altitude) && (pos.coords.altitudeAccuracy===null||pos.coords.altitudeAccuracy<=35) ? pos.coords.altitude : null
        };
        const now=Date.now();
        if(!validGpsFix(p)||p.timestamp>now+1000||now-p.timestamp>10000)return;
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
        if(p.accuracy<=GPS_MAX_ACCURACY)setLivePosition([p.lon,p.lat]);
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
          setInitialGpsState("off");
          markGpsUnavailable("Přístup k poloze není povolen. Zapni polohu v telefonu a zkus GPS znovu.");
        } else if(err.code===2) {
          setInitialGpsState("off");
          markGpsUnavailable("GPS není dostupné. Zapni polohu v telefonu a zkus GPS znovu.");
        } else {
          setGpsError("GPS signál se nepodařilo získat. Zkontroluj polohu v telefonu.");
        }
        if(acquiringFixRef.current){
          acquiringFixRef.current=false;
          stopGps();
          setInitialGpsState("off");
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
    trackRef.current=[];setLivePosition(null);
    filterRef.current.reset();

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
    });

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
      persist();
      filterRef.current.reset();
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

  // Prepare the receiver only while the user is looking at the GPS screen.
  // High accuracy watch keeps GNSS warm without recording any points or time.
  const previewEnabled=!running&&!requestingLocation&&elapsed===0;
  useEffect(() => {
    if(!previewEnabled)return;
    let active=true,starting=false,permissionRequested=false,positionUnavailable=false;
    let unavailableSince=0;
    let previewWatch:number|null=null;
    let previewFix:((pos:GeolocationPosition)=>void)|null=null,lastFixAt=0,polling=false;
    let permission:PermissionStatus|undefined;
    let generation=0;
    const idle=()=>active&&!runningRef.current&&!acquiringFixRef.current&&document.visibilityState!=="hidden";
    const stop=()=>{
      generation++;previewFix=null;lastFixAt=0;
      if(previewWatch!==null){navigator.geolocation?.clearWatch(previewWatch);previewWatch=null;}
    };
    const prepare=async()=>{
      if(!idle())return;
      if(!navigator.geolocation){setInitialGpsState("off");setAccuracy(null);return;}
      if(starting||previewWatch!==null)return;
      starting=true;
      const attempt=++generation;
      const valid=()=>idle()&&attempt===generation;
      try{
        let state:PermissionState|undefined;
        try{
          const next=await navigator.permissions?.query({name:"geolocation"});
          if(!valid())return;
          if(next!==permission){
            if(permission)permission.onchange=null;
            permission=next;
            if(permission)permission.onchange=()=>{stop();void prepare();};
          }
          state=next?.state;
        }catch{/* A confirmed GPS view may request location even without the Permissions API. */}
        if(!valid())return;
        // The user explicitly confirmed GPS. Request permission once, not repeatedly.
        // If denied, wait for a settings/permission change instead of prompting in a loop.
        if(state==="denied"||(state!=="granted"&&permissionRequested)){
          setAccuracy(null);setInitialGpsState("permission");return;
        }
        if(state!=="granted")permissionRequested=true;
        positionUnavailable=false;
        setInitialGpsState("checking");
        const receive=(pos:GeolocationPosition)=>{
          if(!valid())return;
          const accuracy=pos.coords.accuracy;
          if(!Number.isFinite(accuracy)||accuracy<=0||Date.now()-pos.timestamp>10000||pos.timestamp>Date.now()+1000)return;
          lastFixAt=Date.now();positionUnavailable=false;
          setAccuracy(Math.round(accuracy));
          setInitialGpsState(accuracy<=GPS_GOOD_ACCURACY?"ready":"uncertain");
          setGpsUnavailable(false);gpsUnavailableRef.current=false;setGpsError("");
        };
        previewFix=receive;
        previewWatch=navigator.geolocation.watchPosition(receive,err=>{
          if(!valid())return;
          setAccuracy(null);
          setInitialGpsState(err.code===1?"permission":err.code===2?"off":"uncertain");
          if(err.code===1){permissionRequested=true;stop();}
          // Keep the watch alive for provider changes, but avoid repeated system
          // enable-location prompts while the provider reports it is unavailable.
          if(err.code===2&&!positionUnavailable){positionUnavailable=true;unavailableSince=Date.now();}
        },{enableHighAccuracy:true,maximumAge:0,timeout:15000});
      }catch{if(valid()){setAccuracy(null);setInitialGpsState("off");}}
      finally{starting=false;}
    };
    void prepare();
    const pulse=window.setInterval(()=>{
      if(!idle()||previewWatch===null||!previewFix||polling||positionUnavailable||Date.now()-lastFixAt<4000)return;
      polling=true;
      const receive=previewFix;
      navigator.geolocation.getCurrentPosition(pos=>{polling=false;receive(pos);},()=>{polling=false;},{enableHighAccuracy:true,maximumAge:0,timeout:4000});
    },2500);
    const visibility=()=>{
      if(!idle()){stop();return;}
      // Android quick settings or returning from system settings can restore GPS.
      if(positionUnavailable&&previewWatch!==null&&Date.now()-unavailableSince>=5000)stop();
      void prepare();
    };
    window.addEventListener("focus",visibility);window.addEventListener("pageshow",visibility);document.addEventListener("visibilitychange",visibility);
    return()=>{
      active=false;stop();window.clearInterval(pulse);
      if(permission)permission.onchange=null;
      window.removeEventListener("focus",visibility);window.removeEventListener("pageshow",visibility);document.removeEventListener("visibilitychange",visibility);
    };
  },[previewEnabled,ownerUid,type]);

  useEffect(()=>{
    if(!running) return;
    const timer=window.setInterval(()=>{
      setElapsed(activeSecondsAt(Date.now()));
      persist();
    },1000);
    return()=>window.clearInterval(timer);
  },[running]);

  useEffect(()=>{
    if(!running) return;

    const watchdog=window.setInterval(()=>{
      if (!runningRef.current || document.hidden || acquiringFixRef.current || (pausedRef.current && !gpsUnavailableRef.current)) return;
      if (watchIdRef.current !== null && !gpsUnavailableRef.current && lastGpsSuccessAtRef.current !== null && Date.now() - lastGpsSuccessAtRef.current < 8000) return;
      const epoch=readinessEpoch.current;
      navigator.geolocation.getCurrentPosition(
        pos=>{
          if(epoch!==readinessEpoch.current||!runningRef.current || (pausedRef.current && !gpsUnavailableRef.current)) return;
          lastGpsSuccessAtRef.current = Date.now();
          gpsWatchdogFailuresRef.current = 0;
          setAccuracy(Math.round(pos.coords.accuracy));
          if(gpsUnavailableRef.current && pos.coords.accuracy <= GPS_FALLBACK_ACCURACY)retryGps();
          else if(!gpsUnavailableRef.current)fixHandlerRef.current?.(pos);
        },
        err=>{
          if(epoch!==readinessEpoch.current||!runningRef.current || (pausedRef.current && !gpsUnavailableRef.current)) return;
          gpsWatchdogFailuresRef.current += 1;
          const lastSuccessAge = lastGpsSuccessAtRef.current === null
            ? Infinity
            : Date.now() - lastGpsSuccessAtRef.current;

          if(err.code===1 || err.code===2) {
            markGpsUnavailable(err.code===1
              ? "Přístup k poloze není povolen. Zapni polohu v telefonu a zkus GPS znovu."
              : "GPS není dostupné. Zapni polohu v telefonu a zkus GPS znovu.");
            return;
          }

          // Některé telefony po vypnutí systémové polohy vrátí nejprve timeout
          // místo chyby 2. Teprve několik po sobě jdoucích timeoutů označí GPS
          // jako nedostupné, aby krátký výpadek signálu nezastavil měření.
          if(err.code===3 && gpsWatchdogFailuresRef.current >= 3 && lastSuccessAge > 8000) {
            markGpsUnavailable("GPS není dostupné. Zapni polohu v telefonu a zkus GPS znovu.");
          }
        },
        {enableHighAccuracy:true,maximumAge:0,timeout:2000}
      );
    },2500);

    return()=>window.clearInterval(watchdog);
  },[running]);

  useEffect(()=>{
    const onVisibility=()=>{
      if(document.visibilityState==="hidden"){
        if(!keepScreenOnRef.current && !runningRef.current) return;
        hiddenAtRef.current ??= Date.now();
        if(runningRef.current){
          setBackgrounded(true);
          persist();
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
          stopGps();
          if(!startGps()) markGpsUnavailable("GPS se po návratu nepodařilo spustit. Zkus GPS znovu.");
          persist();
        }
      }
      void acquireWakeLock();
    };
    document.addEventListener("visibilitychange",onVisibility);
    window.addEventListener("pageshow",onVisibility);
    return()=>{
      document.removeEventListener("visibilitychange",onVisibility);
      window.removeEventListener("pageshow",onVisibility);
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
      if (saved.hasGap || saved.running) flagGap();
      trackRef.current=saved.track??[];
      distanceRef.current=saved.distance;setDistance(saved.distance);setElapsed(saved.elapsed);
      if(saved.running){
        startedAtRef.current=Date.now()-saved.elapsed*1000;pausedAtRef.current=Date.now();
        runningRef.current=true;pausedRef.current=true;setRunning(true);setPaused(true);
        setGpsError("Měření bylo obnoveno a je pozastavené. Při pokračování znovu ověříme GPS.");
      }else setGpsError("Dokončené měření bylo obnoveno. Můžeš ho použít pro záznam.");
    }
    return()=>{startedAtRef.current=null;runningRef.current=false;stopGps();releaseWakeLock();};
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

  useEffect(()=>{
    if(!requestingLocation)return;
    const timeout=window.setTimeout(()=>cancelAcquisition(true),GPS_ACQUIRE_TIMEOUT);
    return()=>window.clearTimeout(timeout);
  },[requestingLocation]);

  const status=requestingLocation
    ? "Zpřesňuji GPS…"
    : gpsUnavailable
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
  const gpsHint=idleBlocked?(initialGpsState==="permission"?"Povol přesnou polohu v nastavení telefonu.":"Zapni polohu v telefonu.") : undefined;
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

    <ActivityMeasurementMetrics distanceKm={distanceKm} seconds={elapsed}/>
    {(running||canContinue)&&trackRef.current.length>0&&<LiveTrackToggle points={trackRef.current} position={livePosition}/>}

    {requestingLocation&&<p className="activity-recorder-help" role="status">Počkej na přesnější GPS. Měření začne automaticky.</p>}
    {hasGap && <p className="activity-recorder-warning" role="status">Část trasy se kvůli výpadku GPS nezměřila. Před uložením zkontroluj vzdálenost.</p>}
    {recoveryWarning&&<div className="activity-recorder-warning" role="status">{recoveryWarning}</div>}
    {gpsError && <div className="activity-recorder-error">{gpsError}</div>}
    {backgrounded && <div className="activity-recorder-warning"><Smartphone size={18}/> Telefon je zamčený nebo aplikace běží na pozadí. Prohlížeč může GPS omezit; po návratu zkontroluj výsledek.</div>}

    <div className="activity-recorder-actions">
      {!running && elapsed===0 && !requestingLocation && <button type="button" className="run-primary-button gps-action-full" disabled={idleBlocked} onClick={start}><Play size={18}/> Spustit {activityName.toLowerCase()}</button>}
      {requestingLocation && <button type="button" className="run-secondary-button gps-action-full" onClick={()=>cancelAcquisition()}><Square size={18}/> Zrušit čekání na GPS</button>}
      {running && !requestingLocation && !gpsUnavailable && <button type="button" className="run-secondary-button gps-action" onClick={()=>pause(Date.now())}>{paused?<Play size={18}/>:<Pause size={18}/>} {paused?"Pokračovat":"Pozastavit"}</button>}
      {running && !requestingLocation && gpsUnavailable && <button type="button" className="run-secondary-button gps-action" onClick={retryGps}><MapPin size={18}/> Zkusit GPS znovu</button>}
      {running && <button type="button" className="run-primary-button gps-action" onClick={stop}><Square size={17}/> Ukončit</button>}
      {canContinue && <button type="button" className="run-primary-button gps-action gps-action-finish" onClick={()=>finishDraft(elapsed)}>Vytvořit záznam</button>}
      {!running && elapsed>0 && <button type="button" className="detail-quiet-action is-danger gps-discard-action" onClick={async()=>{if(await requestConfirmation("Naměřené údaje budou odstraněny.", "Zahodit měření", true)&&!runningRef.current)reset();}}>Zahodit měření</button>}
    </div>
  </section>;
}

export default function ActivityRecorder(props:{type:ActivityType;ownerUid?:string;onFinished?:MeasurementFinished;onActiveChange?:(active:boolean)=>void}){return hasNativeGps()?<NativeGpsRecorder {...props}/>:<WebActivityRecorder {...props}/>;}


