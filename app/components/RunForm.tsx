"use client";
import { hasTrack, trackPreview, type TrackPoint } from "../lib/activityTrack";
import TrackAttachment from "./TrackAttachment";
import DateTimeField from "./DateTimeField";
import { requestConfirmation } from "./AppConfirmation";
import EntryFormPanel from "./EntryFormPanel";
import OverlayDialog from "./OverlayDialog";
import ActivityTypeSelector from "./ActivityTypeSelector";
import {hasNativeGps} from "../lib/nativeGps";
import {createBrowserGpsPreview,type GpsPreviewSession} from "../lib/gpsPreview";
import {GPS_GOOD_ACCURACY} from "../lib/gpsTrackFilter";
import { parseActivityDuration, isStrengthActivity, activityLabel as labelFor } from "../lib/activity";
import { readFormDraft, saveFormDraft, readRecorderDraft, clearRecovery, draftPhotos, type Measurement } from "../lib/activityRecovery";
import ActivityMeasurementMetrics from "./ActivityMeasurementMetrics";
import { activityRateMetric, paceFromDistance } from "../lib/activityMetrics";
import FormField from "./FormField";
import { uploadPhoto, type UploadedPhoto } from "../lib/uploadPhoto";

import { useEffect, useMemo, useRef, useState } from "react";
import { auth } from "../lib/firebase";
import { ImagePlus, MapPin, Play, Plus, Save, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { showAppToast } from "./AppToast";
import { putQueuedActivity } from "../lib/activityOutbox";
import {isRetryableActivityError} from "../lib/activityRequestError";
import { createRun } from "../lib/services/runs";

import dynamic from "next/dynamic";
const ActivityRecorder = dynamic(() => import("./ActivityRecorder"), { ssr: false, loading: () => <p role="status">Načítám GPS měření…</p> });


const localDateTime = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};
const translateSaveError = (error: unknown) => {
  const code = error && typeof error === "object" && "code" in error ? String((error as { code?: unknown }).code || "") : "";
  if (code.includes("permission-denied")) return "Aktivitu se nepodařilo uložit kvůli oprávnění. Zkontroluj přihlášení a zkus to znovu.";
  if (code.includes("failed-precondition")) return "Aktivitu se nepodařilo uložit. Firebase čeká na dokončení nastavení databáze.";
  if (code.includes("unavailable")) return "Databáze je momentálně nedostupná. Zkus to za chvíli znovu.";
  if (error instanceof Error && /Function addDoc\(\) called with invalid data|Unsupported field value: undefined|found in field/i.test(error.message)) return "Aktivitu se nepodařilo uložit. Některý údaj nebyl vyplněný správně. Zkontroluj údaje a zkus to znovu.";
  if (error instanceof Error && /permission|Permission denied|Missing or insufficient permissions/i.test(error.message)) return "Aktivitu se nepodařilo uložit kvůli oprávnění. Zkontroluj přihlášení a zkus to znovu.";
  if (error instanceof Error && /network|fetch/i.test(error.message)) return "Nepodařilo se připojit k serveru. Zkontroluj internetové připojení.";
  return error instanceof Error ? error.message : "Aktivitu se nepodařilo uložit. Zkus to prosím znovu.";
};

export default function RunForm({ type, openRequest = 0, onOpened,onTypeChange }: {
  type: import("../types").ActivityType;
  openRequest?: number;
  onOpened?: () => void;
  onTypeChange?: (type:import("../types").ActivityType)=>void;
}) {
  const strength = isStrengthActivity(type);
  const [showForm, setShowForm] = useState(false);
  const [showGpsRecorder, setShowGpsRecorder] = useState(false);
  const [gpsActive,setGpsActive]=useState(false);
  const [switching,setSwitching]=useState(false);
  const closing=useRef(false);
  const gpsLaunchPreview=useRef<GpsPreviewSession|undefined>(undefined);
  const [launchPreview,setLaunchPreview]=useState<GpsPreviewSession|undefined>(undefined);
  const closeGpsPreview=()=>{gpsLaunchPreview.current?.dispose();gpsLaunchPreview.current=undefined;setLaunchPreview(undefined);};
  useEffect(()=>()=>{gpsLaunchPreview.current?.dispose();},[]);
  const [track,setTrack]=useState<TrackPoint[]>([]);
  const [shareTrack,setShareTrack]=useState(true);
  const [measured,setMeasured]=useState(false);
  const [gpsGap,setGpsGap]=useState(false);
  const [showMeasuredValues,setShowMeasuredValues]=useState(false);
  const [km, setKm] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [durationSeconds, setDurationSeconds] = useState("");
  const [activityDate, setActivityDate] = useState(localDateTime);
  const [description, setDescription] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const uploadedFiles = useRef(new WeakMap<File, UploadedPhoto>());
  const submissionIdRef = useRef<string | null>(null);
  const formPanelRef = useRef<HTMLElement | null>(null);
  const persistEnabled = useRef(false);
  const [recoverable,setRecoverable]=useState<"form"|"gps"|null>(null);
  const [draftMessage,setDraftMessage]=useState("");
  const [photoDraftError,setPhotoDraftError]=useState("");
  const ownerUid=auth.currentUser?.uid;
  const draftOwner=useRef(ownerUid);
  useEffect(() => {
    if (draftOwner.current !== ownerUid) {
      draftOwner.current = ownerUid;
      uploadedFiles.current = new WeakMap();
      persistEnabled.current = false;
      setTrack([]);setShareTrack(true);setGpsActive(false);setShowForm(false);setShowGpsRecorder(false);closeGpsPreview();
    }
  }, [ownerUid]);
  const activityLabel = strength ? labelFor(type).toLowerCase() : type === "chůze" ? "chůzi" : "běh";
  const submitting = useRef(false);

  const previews = useMemo(() => files.map(file => ({ file, url: URL.createObjectURL(file) })), [files]);
  useEffect(() => () => previews.forEach(item => URL.revokeObjectURL(item.url)), [previews]);

  const parsedDuration = parseActivityDuration(durationMinutes, durationSeconds);
  const pace = paceFromDistance(Number(km.replace(",", ".")), (parsedDuration ?? 0) / 60);
  const rate = activityRateMetric(type,pace,"calculated");

  const handleGpsFinished = (draft: Measurement) => {
    const distance=draft.km.toFixed(2);
    const minutes=String(Math.floor(draft.seconds / 60));
    const seconds=String(draft.seconds % 60).padStart(2, "0");
    const date=localDateTime();
    // The recorder keeps its own recovery until this handoff is persisted.
    if(!saveFormDraft(ownerUid,type,{km:distance,minutes,seconds,date,description:"",measured:true,gpsGap:!!draft.hasGap,track:draft.track,shareTrack:true,savedAt:Date.now()}))return false;
    setKm(distance);setDurationMinutes(minutes);setDurationSeconds(seconds);
    setFiles([]);setDescription("");setActivityDate(date);
    submissionIdRef.current=null;
    setTrack(draft.track??[]);setShareTrack(true);
    setMeasured(true);setGpsGap(!!draft.hasGap);
    setShowMeasuredValues(Number(distance)<=0||draft.seconds<=0||!!draft.hasGap);
    persistEnabled.current=true;
    setError("");setUploadStatus("");setGpsActive(false);setShowGpsRecorder(false);closeGpsPreview();setShowForm(true);
    return true;
  };

  const reset = () => {
    persistEnabled.current=false;clearRecovery("form",ownerUid,type);
    if(ownerUid)void draftPhotos(ownerUid,type,null).catch(()=>{});
    setRecoverable(null);setDraftMessage("");setPhotoDraftError("");
    submissionIdRef.current = null;
    uploadedFiles.current = new WeakMap();
    setTrack([]);setShareTrack(true);
    setMeasured(false);setGpsGap(false);setShowMeasuredValues(false);
    setKm("");
    setDurationMinutes("");
    setDurationSeconds("");
    setFiles([]);
    setDescription("");
    setActivityDate(localDateTime());
    setError("");
    setUploadStatus("");
    setGpsActive(false);setShowGpsRecorder(false);closeGpsPreview();
  };

  useEffect(() => {
    if (!showForm) return;
    const frame = window.requestAnimationFrame(() => {
      const panel=formPanelRef.current;
      (panel?.querySelector(".activity-entry-content") ?? panel?.closest("dialog"))?.scrollTo({top:0,behavior:"instant"});
    });
    return () => window.cancelAnimationFrame(frame);
  }, [showForm, showGpsRecorder, measured]);

  useEffect(()=>{
    const form=readFormDraft(ownerUid,type),gps=readRecorderDraft(ownerUid,type);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the actual device recovery data after hydration.
    setRecoverable(gps&&(!form||gps.savedAt>form.savedAt)?"gps":form?"form":null);
  },[ownerUid,type]);
  useEffect(()=>{
    if(!persistEnabled.current||!showForm||showGpsRecorder)return;
    if(!km&&!durationMinutes&&!durationSeconds&&!description&&!files.length)return;
    const ok=saveFormDraft(ownerUid,type,{km,minutes:durationMinutes,seconds:durationSeconds,date:activityDate,description,measured,gpsGap,track,shareTrack,submissionId:submissionIdRef.current||undefined,savedAt:Date.now()});
    if(ok)setRecoverable("form");setDraftMessage(ok?"Rozepsaný záznam je uložený v tomto telefonu.":"Rozepsaný záznam se nepodařilo zálohovat do telefonu.");
  },[ownerUid,type,showForm,showGpsRecorder,km,durationMinutes,durationSeconds,activityDate,description,files,measured,gpsGap,track,shareTrack]);
  useEffect(()=>{
    if(!persistEnabled.current||!showForm||showGpsRecorder||!ownerUid)return;
    let active=true;
    void draftPhotos(ownerUid,type,files).then(()=>{if(active)setPhotoDraftError("");}).catch(()=>{if(active)setPhotoDraftError("Fotografie se nepodařilo zálohovat. Po obnovení je případně vyber znovu.");});
    return()=>{active=false;};
  },[ownerUid,type,showForm,showGpsRecorder,files]);
  const opening = useRef(false);
  const openForm=async()=>{
    if(opening.current || showForm || saving)return;
    opening.current=true;
    try {
    if(readRecorderDraft(ownerUid,type) && (!readFormDraft(ownerUid,type) || readRecorderDraft(ownerUid,type)!.savedAt > readFormDraft(ownerUid,type)!.savedAt)){setShowForm(true);setShowGpsRecorder(true);return;}
    const stored=readFormDraft(ownerUid,type);
    if(stored){
      setKm(stored.km);setDurationMinutes(stored.minutes);setDurationSeconds(stored.seconds);setActivityDate(stored.date);setDescription(stored.description);
      setTrack(stored.track??[]);setShareTrack(stored.shareTrack!==false);
      setMeasured(!!stored.measured);setGpsGap(!!stored.gpsGap);
      setShowMeasuredValues(!!stored.measured && (!!stored.gpsGap || Number(stored.km.replace(",","."))<=0 || !parseActivityDuration(stored.minutes,stored.seconds)));
      submissionIdRef.current=stored.submissionId||null;
      if(ownerUid)try{const restoredFiles=await draftPhotos(ownerUid,type);if(auth.currentUser?.uid!==ownerUid)return;setFiles(restoredFiles);}catch{setPhotoDraftError("Fotografie případně vyber znovu.");}
    }else reset();
    persistEnabled.current=true;setShowForm(true);
    } finally { opening.current=false; }
  };
  useEffect(()=>{
    if(!openRequest)return;
    void openForm();
    onOpened?.();
    // Only a new explicit request opens the form, never an ordinary render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[openRequest]);

  const handleSubmit = async () => {
    if (saving || switching || submitting.current) return;

    const kmVal = Number(km.replace(",", "."));
    if (!km.trim() || !Number.isFinite(kmVal) || kmVal <= 0 || parsedDuration === null || (!strength && (parsedDuration <= 0 || kmVal > 1000)) || (strength && (!Number.isInteger(kmVal) || kmVal > 100000))) {
      const invalidAmount = !km.trim() || !Number.isFinite(kmVal) || kmVal <= 0 || (strength ? !Number.isInteger(kmVal) || kmVal > 100000 : kmVal > 1000);
      const target = invalidAmount ? 'input[type="number"]' : parsedDuration === null && Number(durationSeconds) > 59 ? 'input[aria-label="Sekundy"]' : 'input[aria-label="Minuty"]';
      if(measured && !showMeasuredValues){setShowMeasuredValues(true);window.requestAnimationFrame(()=>formPanelRef.current?.querySelector<HTMLInputElement>(target)?.focus());}
      else formPanelRef.current?.querySelector<HTMLInputElement>(target)?.focus();
      setError(strength ? "Zadej celý počet opakování od 1 do 100 000. Čas je volitelný." : "Zadej platnou vzdálenost a celkový čas. Sekundy musí být v rozsahu 0–59.");
      return;
    }
    if (!activityDate || Number.isNaN(new Date(activityDate).getTime())) {
      setError("Zkontroluj datum a čas aktivity.");
      return;
    }
    if (new Date(activityDate).getTime() > Date.now()) {
      setError("Vyber datum a čas, kdy už aktivita proběhla.");
      formPanelRef.current?.querySelector<HTMLButtonElement>('[data-date-time-field="activity-date"]')?.focus();
      return;
    }
    if (files.length > 3 || files.some(file => !file.type.startsWith("image/"))) {
      setError("Vyber maximálně 3 fotografie.");
      return;
    }

    const user = auth.currentUser;
    if (!user) {
      setError("Pro uložení záznamu se nejprve přihlas.");
      return;
    }


    submitting.current = true;
    setSaving(true);
    setError("");

    try {
      submissionIdRef.current ||= crypto.randomUUID();
      saveFormDraft(ownerUid,type,{km,minutes:durationMinutes,seconds:durationSeconds,date:activityDate,description,measured,gpsGap,track,shareTrack,submissionId:submissionIdRef.current,savedAt:Date.now()});
      const duration = parsedDuration;
      const recordedTrack = !strength && shareTrack && hasTrack(track) ? track : undefined;
      const submissionId = submissionIdRef.current;
      const queueOffline = async () => {
        if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
        const uploaded: UploadedPhoto[] = [];
        for (const file of files) {
          const photo = uploadedFiles.current.get(file);
          if (!photo) break;
          uploaded.push(photo);
        }
        await putQueuedActivity({id:submissionId,uid:user.uid,files:[...files],uploaded,createdAt:Date.now(),run:{recordedTrack,uid:user.uid,km:strength?0:kmVal,repetitions:strength?kmVal:0,minuty:duration/60,tempo:strength?"0":(duration/60/kmVal).toFixed(2),type,activityType:type,description:description.trim().slice(0,500),timestamp:new Date(activityDate),imageUrls:[],imagePublicIds:[],likedBy:[],likeCount:0,commentCount:0}});
        reset();setShowForm(false);showAppToast("Aktivita je uložená v telefonu. Odešle se automaticky, jakmile bude připojení dostupné.","info");
      };
      if (!navigator.onLine) { await queueOffline(); return; }
      try {
      const imageUrls: string[] = [];
      const imagePublicIds: string[] = [];
      for (let i = 0; i < files.length; i++) {
        setUploadStatus(`Zmenšuji a nahrávám fotografii ${i + 1}/${files.length}…`);
        const file = files[i];
        const uploaded = uploadedFiles.current.get(file) ?? await uploadPhoto(file);
        if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
        uploadedFiles.current.set(file, uploaded);
        imageUrls.push(uploaded.secureUrl);
        if (uploaded.publicId) imagePublicIds.push(uploaded.publicId);
      }

      setUploadStatus("Ukládám aktivitu…");

      const runData = {
        recordedTrack,
        uid: user.uid,
        km: strength ? 0 : kmVal,
        repetitions: strength ? kmVal : 0,
        minuty: parsedDuration / 60,
        tempo: strength ? "0" : (parsedDuration / 60 / kmVal).toFixed(2),
        type,
        description: description.trim().slice(0, 500),
        timestamp: new Date(activityDate),
        imageUrls,
        imagePublicIds,
        activityType: type,
        likedBy: [],
        likeCount: 0,
        commentCount: 0
      };

      if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
      await createRun(runData, submissionIdRef.current);
      reset();
      setShowForm(false);
      showAppToast("Aktivita je uložená v komunitě.", "success");
      } catch (error) {
        if (auth.currentUser?.uid === user.uid && (!navigator.onLine || isRetryableActivityError(error))) {
          await queueOffline();
          return;
        }
        throw error;
      }
    } catch (err) {
      console.error(err);
      const message=translateSaveError(err);
      setError(message);
    } finally {
      submitting.current = false;
      setSaving(false);
      setUploadStatus("");
    }
  };

  const closeForm=async()=>{
    if(saving||switching||closing.current)return;
    closing.current=true;
    try{
      if(showGpsRecorder){
        if(!gpsActive&&!readRecorderDraft(ownerUid,type)){
          // Before recording anything, back returns to the manual entry.
          setShowGpsRecorder(false);closeGpsPreview();setGpsActive(false);return;
        }
        const text=hasNativeGps()
          ?"Rozpracované měření zůstane uložené v telefonu. Pokud stále běží, můžeš se k němu vrátit nebo ho ukončit v oznámení."
          :"Naměřené údaje zůstanou v telefonu. Po zavření okna se měření v prohlížeči přeruší.";
        if(!await requestConfirmation(text,"Odejít z měření",false,{title:"Opustit měření trasy?",cancelLabel:"Zůstat v měření"}))return;
      }
      setGpsActive(false);setShowForm(false);setShowGpsRecorder(false);closeGpsPreview();
      setRecoverable(readRecorderDraft(ownerUid,type)?"gps":readFormDraft(ownerUid,type)?"form":null);
    }finally{closing.current=false;}
  };
  const discardForm=async()=>{
    if(saving||switching||closing.current)return;
    closing.current=true;
    try{
      const message=measured?"Naměřená trasa, údaje a vybrané fotografie budou odstraněny.":"Rozepsaný záznam a vybrané fotografie budou odstraněny.";
      if(await requestConfirmation(message,"Zahodit záznam",true,{title:"Zahodit aktivitu?",cancelLabel:"Pokračovat"})){
        reset();setShowForm(false);
      }
    }finally{closing.current=false;}
  };
  const switchType=async(next:import("../types").ActivityType)=>{
    if(next===type||!onTypeChange||saving||switching||showGpsRecorder||closing.current)return;
    setSwitching(true);
    try{
      if(km||durationMinutes||durationSeconds||description||files.length||measured){
        if(!saveFormDraft(ownerUid,type,{km,minutes:durationMinutes,seconds:durationSeconds,date:activityDate,description,measured,gpsGap,track,shareTrack,submissionId:submissionIdRef.current||undefined,savedAt:Date.now()})){
          setError("Rozepsaný záznam se nepodařilo uložit. Nejdřív ho dokonči.");return;
        }
        if(ownerUid)try{await draftPhotos(ownerUid,type,files);}catch{
          if(files.length){setError("Fotografie se nepodařilo zálohovat. Nejdřív dokonči záznam.");return;}
        }
      }
      if(auth.currentUser?.uid===ownerUid)onTypeChange(next);
    }finally{setSwitching(false);}
  };
  const launchGps=()=>{
    if(saving||switching||closing.current||showGpsRecorder||auth.currentUser?.uid!==ownerUid)return;
    closeGpsPreview();
    // Measuring GPS is already an explicit user action. The browser may ask
    // for location itself; don't promise to turn on Android's location switch.
    if(!hasNativeGps()){
      const preview=createBrowserGpsPreview(GPS_GOOD_ACCURACY);
      gpsLaunchPreview.current=preview;setLaunchPreview(preview);
      preview.begin();
    }
    setGpsActive(false);setShowGpsRecorder(true);
  };
  const dialogTitle=showGpsRecorder?(type==="chůze"?"Měření chůze":"Měření běhu"):`${measured?"Dokončit":"Přidat"} ${activityLabel}`;

  return (
    <div className={`run-form-shell${showForm&&!showGpsRecorder?" activity-entry-compact":""}`}>
      <div className="run-form-start">
        <button type="button" className="run-primary-button" aria-haspopup="dialog" aria-expanded={showForm} onClick={() => void openForm()}>
          {recoverable ? <Play size={19} aria-hidden="true"/> : <Plus size={19} aria-hidden="true"/>}
          {recoverable ? "Pokračovat v aktivitě" : "Přidat záznam"}
        </button>
        {recoverable && <p className="draft-recovery-note">Rozpracovaná aktivita je uložená v telefonu.</p>}
      </div>
      {showForm && (
        <OverlayDialog className={`activity-entry-dialog${!showGpsRecorder?" activity-entry-dialog-form":""}${measured&&!showGpsRecorder?" activity-entry-dialog-measured":""}`} label={dialogTitle} onDismiss={()=>void closeForm()}>
        <EntryFormPanel inline panelRef={formPanelRef} title={dialogTitle} busy={saving||switching} onClose={()=>void closeForm()}>

          {showGpsRecorder && !strength && (type === "běh" || type === "chůze") ? (
            <div className="run-form-gps-recorder">
              <ActivityRecorder initialGpsPreview={launchPreview} ownerUid={ownerUid} type={type} onFinished={handleGpsFinished} onActiveChange={setGpsActive} />
            </div>
          ) : (
            <>
              <div className="activity-entry-content">
              {!measured&&onTypeChange&&<div className="activity-entry-type-panel">
                <ActivityTypeSelector value={type} onChange={next=>void switchType(next)} disabled={saving||switching} ariaLabel="Typ aktivity záznamu"/>
              </div>}
              {!strength && !measured && <>
                <button type="button" className="activity-entry-method activity-entry-method-gps" onClick={()=>void launchGps()} disabled={saving||switching}>
                  <MapPin size={23} aria-hidden="true"/>
                  <span><strong>Změřit trasu mobilem</strong><small>Telefon změří trasu pomocí GPS.</small></span>
                </button>
                <div className="activity-entry-manual-heading">
                  <strong>Aktivitu už mám změřenou</strong>
                  <small>Zadej údaje třeba z chytrých hodinek.</small>
                </div>
              </>}
              {measured && <>
                {!showMeasuredValues&&<ActivityMeasurementMetrics distanceKm={Number(km.replace(",", "."))} seconds={parsedDuration ?? 0} activityType={type}/>}
                {gpsGap && <p className="activity-recorder-warning" role="status">GPS zaznamenala výpadek. Zkontroluj naměřenou vzdálenost.</p>}
                {Number(km.replace(",","."))<=0 && <p className="activity-recorder-warning" role="status">GPS nenaměřila vzdálenost. Doplň ji před uložením.</p>}
                <button type="button" className="detail-quiet-action measured-values-toggle" aria-expanded={showMeasuredValues} disabled={saving||switching} onClick={()=>setShowMeasuredValues(value=>!value)}>
                  {showMeasuredValues ? <ChevronUp size={17} aria-hidden="true"/> : <ChevronDown size={17} aria-hidden="true"/>}
                  {showMeasuredValues ? "Hotovo" : "Upravit vzdálenost a čas"}
                </button>
              </>}
              {(!measured || showMeasuredValues) && <>
              <div className={`activity-entry-values${strength?" activity-entry-values-strength":""}`}>
              <FormField label={strength ? "Počet opakování" : "Vzdálenost"} className="activity-entry-distance">
                <span className={strength ? "activity-entry-plain-input" : "activity-entry-unit-input"}>
                  <input aria-label={strength ? "Počet opakování" : "Vzdálenost v kilometrech"} disabled={saving||switching} type="number" min={strength ? "1" : "0.01"} step={strength ? "1" : "0.01"} inputMode={strength ? "numeric" : "decimal"} value={km} onChange={e => setKm(e.target.value)} />
                  {!strength&&<span className="activity-entry-unit" aria-hidden="true">km</span>}
                </span>
              </FormField>

              <FormField label="Celkový čas" hint={strength ? "volitelné" : undefined} group className="activity-entry-duration">
                <div className="run-form-time-fields">
                  <label className="run-form-unit-field activity-entry-unit-input"><input aria-label="Minuty" disabled={saving||switching} type="number" min="0" max="9999" step="1" inputMode="numeric" value={durationMinutes} onChange={e => setDurationMinutes(e.target.value.replace(/[^0-9]/g, "").slice(0, 4))} />
                    <span className="activity-entry-unit" aria-hidden="true">min</span>
                  </label>
                  <label className="run-form-unit-field activity-entry-unit-input"><input aria-label="Sekundy" disabled={saving||switching} type="number" min="0" max="59" step="1" inputMode="numeric" value={durationSeconds} onChange={e => setDurationSeconds(e.target.value.replace(/[^0-9]/g, "").slice(0, 2))} />
                    <span className="activity-entry-unit" aria-hidden="true">s</span>
                  </label>
                </div>
              </FormField>
              </div>

              {!strength && pace !== null && (
                <div className="run-form-pace" role="status">
                  <span>{rate.label}</span>
                  <strong>{rate.value} {rate.unit}</strong>
                </div>
              )}

              </>}
              {measured&&hasTrack(track)&&<div className="activity-track-draft">
                <TrackAttachment preview={trackPreview(track)} points={track} compact/>
                <label className="activity-track-share">
                  <span><strong>Sdílet trasu</strong><small id="activity-track-share-note">{shareTrack?"Ostatní členové uvidí i start a cíl.":"Trasa se k záznamu neuloží."}</small></span>
                  <input type="checkbox" role="switch" aria-label="Sdílet trasu" aria-describedby="activity-track-share-note" checked={shareTrack} onChange={event=>setShareTrack(event.target.checked)} disabled={saving||switching}/>
                </label>
              </div>}

              <FormField label="Popis" hint="volitelné">
                <textarea className="run-form-description" rows={1} disabled={saving||switching} maxLength={500} placeholder="Poznámka k aktivitě" value={description} onChange={e => setDescription(e.target.value)} />
              </FormField>

              <FormField label="Datum a čas aktivity">
                <DateTimeField type="datetime-local" fieldKey="activity-date" label="Datum a čas aktivity" disabled={saving||switching} max={localDateTime()} maxMessage="Datum a čas nesmí být v budoucnosti." value={activityDate} onChange={setActivityDate}/>
              </FormField>

              <label className="run-form-upload">
                <ImagePlus size={19} aria-hidden="true" />
                <span>{files.length ? `Vybráno fotografií: ${files.length}` : "Přidat fotografie (max. 3)"}</span>
                <input type="file" accept="image/*" multiple disabled={saving||switching} onChange={event => {
                  const next = [...files];
                  for (const file of Array.from(event.target.files || [])) {
                    if (!next.some(photo => photo.name === file.name && photo.size === file.size && photo.lastModified === file.lastModified)) next.push(file);
                  }
                  if (next.length > 3) showAppToast("K aktivitě můžeš přidat nejvýše tři fotografie.", "error");
                  setFiles(next.slice(0, 3));
                  event.target.value = "";
                }} />
              </label>

              {previews.length > 0 && (
                <div className="run-form-previews">
                  {previews.map((item, index) => (
                    <div key={item.url}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- Local object URL; CSS covers the preview without a network request. */}
                      <img src={item.url} alt={`Náhled fotografie ${index + 1}`} />
                      <button type="button" disabled={saving||switching} onClick={() => setFiles(current => current.filter(file => file !== item.file))} aria-label={`Odebrat fotografii ${index + 1}`}>
                        ×
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {error && <p className="run-form-status" role="alert">{error}</p>}
              {draftMessage&&draftMessage.includes("nepodařilo")&&<p className="run-form-status" role="status">{draftMessage}</p>}
              {photoDraftError&&<p className="run-form-status" role="status">{photoDraftError}</p>}
              {uploadStatus && <p className="run-form-status" role="status">{uploadStatus}</p>}

              </div>
              <div className="activity-entry-footer">
                {(measured || km || description || durationMinutes || durationSeconds || files.length > 0) && <button type="button" className="run-danger-button activity-entry-discard" disabled={saving||switching} onClick={()=>void discardForm()}>
                  <Trash2 size={17} aria-hidden="true"/> Zahodit
                </button>}
                <button type="button" className="run-primary-button" onClick={handleSubmit} disabled={saving||switching}>
                  <Save size={18} aria-hidden="true"/> {saving ? "Ukládám…" : "Uložit aktivitu"}
                </button>
              </div>
            </>
          )}
        </EntryFormPanel>
        </OverlayDialog>
      )}

      
    </div>
  );
}



