"use client";
import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "./firebase";
import type { ActivityPoints, RecordPoints } from "./activityPoints";
import type { RunningPointsConfig } from "./runningPointsConfig";

type Entry = { score?: ActivityPoints; expires: number; pending?: Promise<void>; ids: Set<string>; listeners: Set<() => void>; timer?: ReturnType<typeof setTimeout>; };
const entries = new Map<string, Entry>();
const TTL = 60_000;
function entryFor(key: string) {
  let entry = entries.get(key);
  if (!entry) {
    entry = { expires: 0, ids: new Set(), listeners: new Set() };
    entries.set(key, entry);
    for (const [k,v] of entries) if (entries.size > 64 && !v.listeners.size && !v.pending && !v.timer) entries.delete(k);
  }
  return entry;
}
function schedule(entry: Entry, viewer: string, uid: string) {
  if (entry.pending || entry.timer || !entry.listeners.size || document.hidden) return;
  if (entry.expires > Date.now() && entry.ids.size === 0) return;
  entry.timer = setTimeout(() => {
    entry.timer = undefined;
    const user = auth.currentUser;
    if (!user || user.uid !== viewer || !entry.listeners.size || document.hidden) return;
    const ids = [...entry.ids].slice(0,30);
    ids.forEach(id => entry.ids.delete(id));
    entry.pending = (async () => {
      try {
        const query = new URLSearchParams({uid});
        ids.forEach(id => query.append("id",id));
        const response = await fetch("/api/point-score?" + query, {
          headers: {Authorization: "Bearer " + await user.getIdToken()},
          cache:"no-store", signal:AbortSignal.timeout(15000)
        });
        if (!response.ok) throw new Error("Body se nepodařilo načíst.");
        const {score} = await response.json() as {score: (Omit<ActivityPoints,"records"> & {records:[string,RecordPoints][]}) | null};
        if (auth.currentUser?.uid !== viewer) return;
        // A refresh replaces the requested records, including records that now earn zero.
        const records = new Map(entry.score?.records);
        ids.forEach(id => records.delete(id));
        if (score) for (const [id,points] of score.records) records.set(id,points);
        entry.score = score ? {...score,records} : undefined;
        entry.expires = Date.now()+TTL;
        entry.listeners.forEach(fn=>fn());
      } catch {
        entry.expires = Date.now()+15_000;
      } finally {
        entry.pending = undefined;
        if (entry.ids.size) schedule(entry,viewer,uid);
      }
    })();
  },40);
}
export function usePointScore(uid: string, id: string, enabled: boolean, day: number, rules: RunningPointsConfig | null) {
  const [viewer,setViewer] = useState(auth.currentUser?.uid || "");
  useEffect(()=>onAuthStateChanged(auth,user=>setViewer(user?.uid||"")),[]);
  const key = JSON.stringify([viewer,uid,day,rules]);
  const [state,setState] = useState<{key:string;score?:ActivityPoints}>({key:""});
  useEffect(()=>{
    if (!viewer || !uid || !id || !rules || !enabled) return;
    const entry = entryFor(key);
    const update = () => setState({key,score:entry.score});
    const refresh = (force = false) => {
      if (force || entry.expires <= Date.now() || !entry.score?.records.has(id)) entry.ids.add(id);
      schedule(entry,viewer,uid);
    };
    entry.listeners.add(update);
    update();
    refresh();
    const tick = () => { if (!document.hidden && entry.expires <= Date.now()) refresh(true); };
    const timer = setInterval(tick,TTL);
    window.addEventListener("focus",tick);
    document.addEventListener("visibilitychange",tick);
    return ()=>{
      clearInterval(timer);
      window.removeEventListener("focus",tick);
      document.removeEventListener("visibilitychange",tick);
      entry.listeners.delete(update);
      if (!entry.listeners.size && entry.timer) {clearTimeout(entry.timer);entry.timer=undefined;}
    };
  },[viewer,uid,id,enabled,key,rules]);
  return state.key===key ? state.score : undefined;
}
