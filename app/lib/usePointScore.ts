"use client";
import { useEffect, useState } from "react";
import { useAuthUid } from "./useAuthUid";
import { auth } from "./firebase";
import type { ActivityPoints, RecordPoints } from "./activityPoints";
import type { RunningPointsConfig } from "./runningPointsConfig";

type Entry = { score?: ActivityPoints; retryAfter: number; pending?: Promise<void>; ids: Set<string>; listeners: Set<() => void>; activeIds: Map<string, number>; inFlight: Set<string>; checked: Map<string, number>; timer?: ReturnType<typeof setTimeout>; stopRefresh?: () => void; };
const entries = new Map<string, Entry>();
const TTL = 60_000;
const refreshers = new Set<() => void>();
let refreshTimer: ReturnType<typeof setInterval> | undefined;
function tick() {
  if (!document.hidden) for (const refresh of refreshers) refresh();
}
function subscribeRefresh(refresh: () => void) {
  refreshers.add(refresh);
  if (!refreshTimer) {
    refreshTimer = setInterval(tick, TTL);
    window.addEventListener("focus", tick);
    document.addEventListener("visibilitychange", tick);
  }
  return () => {
    refreshers.delete(refresh);
    if (refreshers.size) return;
    clearInterval(refreshTimer);
    refreshTimer = undefined;
    window.removeEventListener("focus", tick);
    document.removeEventListener("visibilitychange", tick);
  };
}
function queueId(entry: Entry, id: string) {
  if (!entry.inFlight.has(id)) entry.ids.add(id);
}
function refreshEntry(entry: Entry, viewer: string, uid: string) {
  const now=Date.now();
  if (entry.retryAfter>now) return;
  for (const id of entry.activeIds.keys()) if ((entry.checked.get(id)||0)<=now) queueId(entry,id);
  schedule(entry,viewer,uid);
}
function entryFor(key: string) {
  let entry = entries.get(key);
  if (!entry) {
    entry = { retryAfter: 0, ids: new Set(), listeners: new Set(), activeIds: new Map(), inFlight: new Set(), checked: new Map() };
    entries.set(key, entry);
    for (const [k,v] of entries) if (entries.size > 64 && !v.listeners.size && !v.pending && !v.timer) entries.delete(k);
  }
  return entry;
}
function schedule(entry: Entry, viewer: string, uid: string) {
  if (entry.pending || entry.timer || !entry.listeners.size || document.hidden) return;
  if (!entry.ids.size || entry.retryAfter>Date.now()) return;
  entry.timer = setTimeout(() => {
    entry.timer = undefined;
    const user = auth.currentUser;
    if (!user || user.uid !== viewer || !entry.listeners.size || document.hidden) return;
    const ids = [...entry.ids].filter(id => entry.activeIds.has(id)).slice(0,30);
    for (const id of entry.ids) if (!entry.activeIds.has(id)) entry.ids.delete(id);
    if (!ids.length) return;
    ids.forEach(id => {entry.ids.delete(id);entry.inFlight.add(id);});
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
        ids.forEach(id => {records.delete(id);entry.checked.set(id,Date.now()+TTL);});
        if (score) for (const [id,points] of score.records) records.set(id,points);
        entry.score = score ? {...score,records} : undefined;
        entry.retryAfter = 0;
        entry.listeners.forEach(fn=>fn());
      } catch {
        entry.retryAfter = Date.now()+15_000;
      } finally {
        entry.pending = undefined;
        ids.forEach(id => entry.inFlight.delete(id));
        if (entry.ids.size) schedule(entry,viewer,uid);
      }
    })();
  },40);
}
export function usePointScore(uid: string, id: string, enabled: boolean, day: number, rules: RunningPointsConfig | null) {
  const viewer = useAuthUid();
  const key = JSON.stringify([viewer,uid,day,rules]);
  const [state,setState] = useState<{key:string;score?:ActivityPoints}>({key:""});
  useEffect(()=>{
    if (!viewer || !uid || !id || !rules || !enabled) return;
    const entry = entryFor(key);
    const update = () => setState({key,score:entry.score});
    entry.listeners.add(update);
    entry.activeIds.set(id,(entry.activeIds.get(id) || 0)+1);
    update();
    if (!entry.stopRefresh) entry.stopRefresh = subscribeRefresh(() => refreshEntry(entry,viewer,uid));
    refreshEntry(entry,viewer,uid);
    return ()=>{
      entry.listeners.delete(update);
      const count = (entry.activeIds.get(id) || 1)-1;
      if (count) entry.activeIds.set(id,count);
      else {
        entry.activeIds.delete(id);
        entry.ids.delete(id);
      }
      if (!entry.listeners.size) {
        entry.stopRefresh?.();entry.stopRefresh=undefined;
        if(entry.timer){clearTimeout(entry.timer);entry.timer=undefined;}
      }
    };
  },[viewer,uid,id,enabled,key,rules]);
  return state.key===key ? state.score : undefined;
}

