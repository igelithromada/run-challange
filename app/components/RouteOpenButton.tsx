"use client";
import {useEffect,useRef,useState,useSyncExternalStore} from "react";
import {ExternalLink} from "lucide-react";
import {gpxFilename} from "../lib/gpxSharing";

type NativeShare={postMessage:(data:string)=>void;onmessage:((event:{data:unknown})=>void)|null};
const native=()=>typeof window==="undefined"?undefined:(window as Window&{LhotaGpxShare?:NativeShare}).LhotaGpxShare;

const readNativeReady=()=>typeof native()?.postMessage==="function";
const subscribeNative=()=>()=>{}; // APK registers its bridge before the web document loads.

export default function RouteOpenButton({url,name}:{url:string;name:string}){
 const [busy,setBusy]=useState(false),[notice,setNotice]=useState("");
 const nativeReady=useSyncExternalStore(subscribeNative,readNativeReady,()=>false);
 const pending=useRef(false);
 const timeout=useRef<ReturnType<typeof setTimeout>|null>(null);
 const clearTimer=()=>{if(timeout.current!==null){clearTimeout(timeout.current);timeout.current=null;}};

 const scopeKey=JSON.stringify([url,name]);
 const [scope,setScope]=useState(scopeKey);
 if(scope!==scopeKey){setScope(scopeKey);setBusy(false);setNotice("");}
 useEffect(()=>{
  let live=true;
  const bridge=native();
  pending.current=false;
  const supported=typeof bridge?.postMessage==="function";
  // Chromium Web Share excludes GPX from its permitted file extensions.
  // canShare() alone does not prove a GPX can actually be passed to another app.
  // The download remains available in every browser; only the real APK bridge
  // can send a GPX file directly without relying on the browser file-share API.
  if(!supported||!bridge)return;
  bridge.onmessage=event=>{
   if(!live||!pending.current)return;
   clearTimer();pending.current=false;setBusy(false);
   try{
    const result=JSON.parse(String(event.data));
    if(result.error)setNotice("Trasu se nepodařilo předat. Použij Stáhnout GPX.");
   }catch{setNotice("Trasu se nepodařilo předat. Použij Stáhnout GPX.");}
  };
  return()=>{live=false;clearTimer();pending.current=false;bridge.onmessage=null;};
 },[url,name]);

 const open=()=>{
  const bridge=native();
  if(pending.current||typeof bridge?.postMessage!=="function")return;
  pending.current=true;setBusy(true);setNotice("");
  timeout.current=setTimeout(()=>{pending.current=false;setBusy(false);setNotice("Telefon neodpověděl. Použij Stáhnout GPX.");},60000);
  try{bridge.postMessage(JSON.stringify({url,name:gpxFilename(name)}));}
  catch{clearTimer();pending.current=false;setBusy(false);setNotice("Trasu se nepodařilo předat. Použij Stáhnout GPX.");}
 };
 if(!nativeReady)return null;
 return <><button type="button" className="route-secondary-action run-secondary-button route-open-app" disabled={busy} onClick={open}><ExternalLink size={19} aria-hidden="true"/><span>{busy?"Připravuji trasu…":"Otevřít v aplikaci"}</span></button>{notice&&<p className="route-open-notice" role="status">{notice}</p>}</>;
}

