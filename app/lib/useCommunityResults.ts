"use client";
import {useEffect,useState} from "react";
import {readCommunity} from "./services/community";
import type {ActivityType} from "../types";
import type {ResultPerson} from "./results";

type Snapshot={key:string;status:"loading"|"ready"|"fallback";bySport?:Record<ActivityType,ResultPerson[]>};
export function useCommunityResults(uid:string,from:string,to:string,attempt:number,enabled:boolean):Snapshot{
  const key=JSON.stringify([uid,from,to,attempt]);
  const [snapshot,setSnapshot]=useState<Snapshot|null>(null);
  useEffect(()=>{
    if(!enabled||!uid)return;
    let active=true,controller:AbortController|null=null,lastRequest=0,timer:ReturnType<typeof setTimeout>|undefined;
    const load=()=>{
      if(!active||controller||document.hidden)return;
      const request=new AbortController();controller=request;lastRequest=Date.now();
      setSnapshot(old=>old?.key===key&&old.status==="ready"?old:{key,status:"loading"});
      timer=setTimeout(()=>request.abort(),25000);
      void readCommunity<{bySport:Record<ActivityType,ResultPerson[]>}>("individualResults",undefined,{signal:request.signal,filters:{from,to}}).then(data=>{
        if(!active)return;
        if(!data?.bySport)throw new Error("Neplatné výsledky.");
        setSnapshot({key,status:"ready",bySport:data.bySport});
      }).catch(()=>{if(active)setSnapshot({key,status:"fallback"});}).finally(()=>{clearTimeout(timer);if(controller===request)controller=null;});
    };
    const refresh=()=>{if(Date.now()-lastRequest>=60000)load();};
    load();
    window.addEventListener("focus",refresh);
    document.addEventListener("visibilitychange",refresh);
    return()=>{active=false;controller?.abort();clearTimeout(timer);window.removeEventListener("focus",refresh);document.removeEventListener("visibilitychange",refresh);};
  },[uid,from,to,attempt,enabled,key]);
  return enabled&&snapshot?.key===key?snapshot:{key,status:"loading"};
}
