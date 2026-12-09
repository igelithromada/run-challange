"use client";
import {useEffect,useState} from "react";
import Link from "next/link";
import {auth} from "../lib/firebase";
import {isStrengthActivity} from "../lib/activity";
import {formatMetricNumber} from "../lib/activityMetrics";
import type {ActivityType} from "../types";
import type {TeamSummary} from "../lib/teams/standings";
import ActivityTypeSelector from "./ActivityTypeSelector";
import RecordCard,{RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
type Entry=TeamSummary&{id:string;name:string};
export default function TeamComparison({uid}:{uid:string}){
 const [type,setType]=useState<ActivityType>("běh"),[period,setPeriod]=useState<"week"|"month">("month"),[data,setData]=useState<Entry[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{const u=auth.currentUser;if(u?.uid!==uid)return;const controller=new AbortController();setLoading(true);setError(false);void u.getIdToken().then(token=>fetch("/api/teams/statistics?period="+period,{headers:{Authorization:"Bearer "+token},signal:controller.signal,cache:"no-store"})).then(async r=>{if(!r.ok)throw Error();return r.json();}).then(r=>{if(!controller.signal.aborted&&auth.currentUser?.uid===uid)setData(r.data);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();},[uid,period,retry]);
 const unit=isStrengthActivity(type)?"opak.":"km",sorted=[...data].sort((a,b)=>Number(b.memberCount>=3)-Number(a.memberCount>=3)||b.sports[type].average-a.sports[type].average||a.name.localeCompare(b.name,"cs"));
 return <section className="team-performance"><div className="results-main-tabs" role="group" aria-label="Období porovnání"><button aria-pressed={period==="week"} onClick={()=>setPeriod("week")}>Týden</button><button aria-pressed={period==="month"} onClick={()=>setPeriod("month")}>Měsíc</button></div><ActivityTypeSelector value={type} onChange={setType}/><p className="chart-hint">Průměr na všechny současné členy, i neaktivní. Týmy s méně než třemi členy zobrazujeme bez porovnání.</p>{loading?<p role="status">Načítám přehled…</p>:error?<p role="alert">Přehled se nepodařilo načíst. <button onClick={()=>setRetry(v=>v+1)}>Zkusit znovu</button></p>:sorted.length?sorted.map(t=><RecordCard key={t.id} className="team-performance-ranking"><Link href={"/teams/"+encodeURIComponent(t.id)} className="record-detail-link"><strong>{t.name}</strong></Link><small>{t.memberCount} členů</small><RecordMetrics layout="summary"><Metric label="Na člena" value={t.memberCount>=3?formatMetricNumber(t.sports[type].average):"—"} unit={t.memberCount>=3?unit:undefined}/><Metric label="Celkem" value={formatMetricNumber(t.sports[type].amount)} unit={unit}/><Metric label="Zapojení" value={t.memberCount?formatMetricNumber(100*t.sports[type].active/t.memberCount,1):"0"} unit="%"/><Metric label="Aktivní členové" value={t.sports[type].active+" / "+t.memberCount}/></RecordMetrics></RecordCard>):<p>Zatím nejsou žádné týmy.</p>}</section>;
}
