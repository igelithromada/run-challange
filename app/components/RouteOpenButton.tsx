"use client";
import {useEffect,useRef,useState} from "react";
import {ExternalLink} from "lucide-react";
import {gpxDownloadUrl,gpxFilename} from "../lib/gpxSharing";
import {MAX_GPX_SIZE} from "../lib/gpx";
type NativeShare={postMessage:(data:string)=>void;onmessage:((event:{data:unknown})=>void)|null};
const native=()=>typeof window==="undefined"?undefined:(window as Window&{LhotaGpxShare?:NativeShare}).LhotaGpxShare;
export default function RouteOpenButton({url,name}:{url:string;name:string}){
 const [file,setFile]=useState<File|null>(null),[busy,setBusy]=useState(false),[preparing,setPreparing]=useState(true);
 const pending=useRef(false);
 const [notice,setNotice]=useState("");
 const timeout=useRef<ReturnType<typeof setTimeout>|null>(null);
 const clearTimer=()=>{if(timeout.current!==null){clearTimeout(timeout.current);timeout.current=null;}};
 const endpoint=gpxDownloadUrl(url,name);
 useEffect(()=>{
  const controller=new AbortController();let live=true;
  const bridge=native();
  if(bridge){
   setPreparing(false);
   bridge.onmessage=event=>{if(!live)return;clearTimer();pending.current=false;setBusy(false);try{const result=JSON.parse(String(event.data));if(result.error)setNotice(result.error);}catch{setNotice("Trasu se nepodařilo otevřít.");}};
   return()=>{live=false;clearTimer();bridge.onmessage=null;};
  }
  if(typeof navigator.share!=="function"||typeof navigator.canShare!=="function"){setPreparing(false);return;}
  void fetch(endpoint,{signal:controller.signal}).then(async response=>{
   if(!response.ok)throw Error("GPX");
   const blob=await response.blob();if(!blob.size||blob.size>MAX_GPX_SIZE)throw Error("GPX");
   if(live)setFile(new File([blob],gpxFilename(name),{type:"application/gpx+xml"}));
  }).catch(()=>{}).finally(()=>{if(live)setPreparing(false);});
  return()=>{live=false;controller.abort();};
 },[endpoint,name]);
 const open=async()=>{
  if(pending.current)return;
  setNotice("");
  const bridge=native();
  if(bridge){pending.current=true;setBusy(true);timeout.current=setTimeout(()=>{pending.current=false;setBusy(false);setNotice("Telefon neodpověděl. Zkus to znovu nebo použij Stáhnout GPX.");},60000);try{bridge.postMessage(JSON.stringify({url,name:gpxFilename(name)}));}catch{clearTimer();pending.current=false;setBusy(false);setNotice("Trasu nelze otevřít. Použij Stáhnout GPX.");}return;}
  if(file&&typeof navigator.share==="function"&&navigator.canShare?.({files:[file]})){
   try{await navigator.share({files:[file]});return;}catch(e){if(e instanceof Error&&e.name==="AbortError")return;}
  }
  setNotice("Tento prohlížeč neumí přímo předat GPX soubor. Použij Stáhnout GPX a otevři soubor ve správci souborů, nebo použij Android aplikaci od verze 1.0.1.");
 };
 return <><button type="button" className="route-secondary-action run-secondary-button route-open-app" disabled={busy||preparing} onClick={()=>void open()}><ExternalLink size={19} aria-hidden="true"/><span>{busy||preparing?"Připravuji trasu…":"Otevřít v aplikaci"}</span></button>{notice&&<p className="route-open-notice" role="status">{notice}</p>}</>;
}
