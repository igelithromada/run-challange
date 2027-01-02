"use client";
import {useState,useSyncExternalStore} from "react";
import type {ActivityType} from "../types";

/** Browser preferences are external data. The server and initial hydration use
 * the same fallback, then React reads the browser snapshot without an effect
 * that schedules another local-state update. A local selection takes priority. */
function subscribe(notify:()=>void){
 if(typeof window==="undefined")return ()=>{};
 window.addEventListener("storage",notify);
 return ()=>window.removeEventListener("storage",notify);
}
export function useBrowserPreference<T>(read:()=>T,fallback:T){
 const external=useSyncExternalStore(subscribe,read,()=>fallback);
 const [selected,setSelected]=useState<T|undefined>(undefined);
 return [selected===undefined?external:selected,setSelected] as const;
}
export function readDefaultActivity():ActivityType{
 try{
  const value=localStorage.getItem("dolni-lhota-default-activity-v1");
  if(value==="běh"||value==="chůze"||value==="dřepy"||value==="kliky")return value;
 }catch{}
 return "běh";
}
export function useDefaultActivity(){
 return useBrowserPreference(readDefaultActivity,"běh" as ActivityType);
}
