"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { auth } from "../lib/firebase";
import { ACTIVITY_TYPES, isStrengthActivity } from "../lib/activity";
import { readCommunity } from "../lib/services/community";
import { rankResultPeople, type ResultPerson } from "../lib/results";
import { activityRateLabel, type ActivityMetric } from "../lib/activityMetrics";
import { periodStart, type Period } from "../lib/teams/standings";
import RecordCard from "./RecordCard";
import ResultMetrics from "./ResultMetrics";
import ResultsPersonRow from "./ResultsPersonRow";
import ActivityTypeSelector from "./ActivityTypeSelector";
import PeopleList from "./PeopleList";
import type { ActivityType, PublicProfileData } from "../types";

type Entry = ResultPerson & {memberResults?: (ActivityMetric & {uid:string})[]};
const periods = [["week","Tento týden"],["month","Tento měsíc"],["all","Celkem"]] as const;
const zero: ActivityMetric = {km:0,repetitions:0,minutes:0,pace:0,count:0};

export default function TeamPerformance({id,uid,members,managerId}: {
  id:string; uid:string; members?:PublicProfileData[]; managerId?:string;
}) {
  const router = useRouter();
  const [period,setPeriod] = useState<Period>("month");
  const [type,setType] = useState<ActivityType>("běh");
  const [metric,setMetric] = useState<"km"|"tempo">("km");
  const [data,setData] = useState<{key:string;bySport:Record<ActivityType,Entry[]>}|null>(null);
  const [errorKey,setErrorKey]=useState("");
  const [retry,setRetry] = useState(0);
  const from = periodStart(period,new Date());
  const key = JSON.stringify([id,uid,from,retry]);
  const error=errorKey===key;
  useEffect(()=>{
    if(!uid || auth.currentUser?.uid!==uid) return;
    const controller = new AbortController();
    void readCommunity<{bySport:Record<ActivityType,Entry[]>}>("teamResults",id,{signal:controller.signal,filters:{activityType:"all",from,to:""}}).then(result=>{
      if(!controller.signal.aborted && auth.currentUser?.uid===uid) setData({key,bySport:result.bySport});
    }).catch(()=>{if(!controller.signal.aborted)setErrorKey(key);});
    return ()=>controller.abort();
  },[id,uid,from,key]);
  const entry = data?.key===key ? data.bySport[type]?.[0] || null : null;
  const loading = data?.key!==key && !error;
  const strength = isStrengthActivity(type);
  const amounts = new Map((entry?.memberResults || []).map(member=>[member.uid,member]));
  const people = rankResultPeople((members||[]).map(member=>({
    ...(amounts.get(member.id)||zero),uid:member.id,name:member.nickname||"Uživatel",avatarUrl:member.avatarUrl||"",rank:0,
  })),strength?"repetitions":metric);
  return <>
    <section className="team-performance-controls">
      <h2 className="team-performance-heading">Výkony týmu</h2>
      <ActivityTypeSelector value={type} onChange={setType} ariaLabel="Typ aktivity týmu" types={ACTIVITY_TYPES}/>
      <div className="results-main-tabs team-period-tabs" role="group" aria-label="Období">
        {periods.map(([value,label])=><button type="button" key={value} aria-pressed={period===value} onClick={()=>setPeriod(value)}>{label}</button>)}
      </div>
    </section>
    <RecordCard className="team-performance">
      {loading && <p role="status">Načítám výkony týmu…</p>}
      {error && <p role="alert">Výsledky nejsou dostupné. <button type="button" onClick={()=>{setErrorKey("");setRetry(v=>v+1);}}>Zkusit znovu</button></p>}
      {!loading && !error && !entry && <p>Tým nebyl nalezen.</p>}
      {entry && <><ResultMetrics totals={entry} type={type} summary/>{!entry.count && <p>V tomto období tým nemá žádné aktivity.</p>}</>}
    </RecordCard>
    {members && entry ? <section id="clenove" className="unified-results" aria-label="Výsledky členů">
      <h2 className="team-performance-heading">Výsledky členů</h2>
      {!strength && <div className="results-main-tabs results-ranking-tabs" role="group" aria-label="Řazení členů">
        <button type="button" aria-pressed={metric==="km"} onClick={()=>setMetric("km")}>Kilometry</button>
        <button type="button" aria-pressed={metric==="tempo"} onClick={()=>setMetric("tempo")}>{activityRateLabel(type)}</button>
      </div>}
      <div className="unified-results-list results-compact-list">
        {people.map(person=><ResultsPersonRow key={person.uid} person={person} type={type} alpha={false} mine={person.uid===uid} winner={false} manager={person.uid===managerId} onOpen={()=>router.push("/user/"+encodeURIComponent(person.uid))}/>)}
        {!people.length && <p>Tým nemá žádné členy.</p>}
      </div>
      <p className="chart-hint">Součet týmu zahrnuje i výkony bývalých členů během jejich členství.</p>
    </section> : members && <PeopleList id="clenove" title="Členové" people={members} managerId={managerId} empty="Tým nemá žádné členy."/>}
  </>;
}

