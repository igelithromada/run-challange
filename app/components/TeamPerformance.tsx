"use client";
import {useEffect,useState} from "react";
import {auth} from "../lib/firebase";
import {ACTIVITY_TYPES,activityLabel,isStrengthActivity} from "../lib/activity";
import {formatMetricNumber} from "../lib/activityMetrics";
import {formatResultDuration} from "../lib/results";
import RecordCard,{RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
import {ActivityTypeIcon} from "./ActivityTypeSelector";
import type {Period,TeamSummary} from "../lib/teams/standings";
type Entry=TeamSummary&{id:string;name:string};
export default function TeamPerformance({id,uid}:{id:string;uid:string}){
 const [period,setPeriod]=useState<Period>("month");
 const [data,setData]=useState<Entry|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[retry,setRetry]=useState(0);
 useEffect(()=>{const user=auth.currentUser;if(!uid||user?.uid!==uid)return;const controller=new AbortController();setLoading(true);setError(false);
 void user.getIdToken().then(token=>fetch("/api/teams/statistics?"+new URLSearchParams({period,id}),{headers:{Authorization:"Bearer "+token},signal:controller.signal,cache:"no-store"})).then(async r=>{if(!r.ok)throw Error();return r.json();}).then(r=>{if(!controller.signal.aborted&&auth.currentUser?.uid===uid)setData(r.data);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});return()=>controller.abort();
 },[id,uid,period,retry]);
 return <RecordCard className="team-performance"><h2 className="team-performance-heading">Společně v pohybu</h2><div className="results-main-tabs" role="group" aria-label="Období">{([["week","Týden"],["month","Měsíc"],["all","Celkem"]] as const).map(([v,label])=><button type="button" key={v} aria-pressed={period===v} onClick={()=>setPeriod(v)}>{label}</button>)}</div>
 {loading?<p role="status">Načítám společné výkony…</p>:error?<p role="alert">Výsledky nejsou dostupné. <button onClick={()=>setRetry(v=>v+1)}>Zkusit znovu</button></p>:data?<><RecordMetrics layout="summary">{ACTIVITY_TYPES.map(t=><Metric key={t} icon={<ActivityTypeIcon type={t}/>} label={activityLabel(t)} tone={isStrengthActivity(t)?"repetitions":"distance"} value={formatMetricNumber(data.sports[t].amount)} unit={isStrengthActivity(t)?"opakování":"km"}/>)}</RecordMetrics><RecordMetrics layout="summary"><Metric label="Aktivity" tone="count" value={data.count}/><Metric label="Celkový čas" tone="time" value={formatResultDuration(data.minutes)}/></RecordMetrics><div className="team-participation"><div className="team-performance-row"><span>Aktivní členové</span><strong>{data.active} z {data.memberCount}</strong></div><progress className="team-participation-progress" aria-label="Zapojení současných členů" value={data.active} max={Math.max(1,data.memberCount)}/></div>{data.undated>0&&<p className="chart-hint">Příspěvky bez dohledatelného data jsou pouze v celkovém souhrnu. Čas některých starších záznamů nemusí být dostupný.</p>}</>:<p>Tým nebyl nalezen.</p>}</RecordCard>;
}
