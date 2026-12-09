"use client";
import {useMemo} from "react";
import {Users,MapPin,Target,Trophy} from "lucide-react";
import {weekStart,addDays,localDateKey} from "../lib/calendarDates";
import {filteredRunsQuery} from "../lib/services/runs";
import {useSharedFirestoreQuery} from "../lib/useSharedFirestoreQuery";
import {useScoringDay} from "../lib/useScoringDay";
import {parseActivityDate} from "../lib/runData";
import {activityAmount,recordActivityType} from "../lib/activity";
import {formatMetricNumber} from "../lib/activityMetrics";
import RecordCard,{RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
import ChallengeCountdown from "./ChallengeCountdown";
import styles from "./Motivation.module.css";
import type {RunData} from "../types";
export default function CommunityGoal({uid}:{uid:string}){
 const day=useScoringDay(), monday=weekStart(new Date()), start=localDateKey(monday), end=localDateKey(addDays(monday,6)), oldest=localDateKey(addDays(monday,-28));
 const q=useMemo(()=>filteredRunsQuery(oldest,end),[oldest,end]);
 const state=useSharedFirestoreQuery<RunData>("community-goal:"+start,q,!!uid&&!!day);
 const weeks=[0,0,0,0];let total=0,mine=0;const people=new Set<string>();
 for(const run of state.data){const d=parseActivityDate(run.timestamp),type=recordActivityType(run);if(!d||+d>Date.now()||!["běh","chůze"].includes(type))continue;const key=localDateKey(d),amount=activityAmount(run);if(!amount)continue;
 if(key>=start&&key<=end){total+=amount;if(run.uid)people.add(run.uid);if(run.uid===uid)mine+=amount;}
 else for(let i=0;i<4;i++){const a=localDateKey(addDays(monday,-28+i*7)),b=localDateKey(addDays(monday,-21+i*7));if(key>=a&&key<b){weeks[i]+=amount;break;}}
 }
 const goal=Math.max(10,Math.round(weeks.reduce((a,b)=>a+b,0)/4/5)*5);
 const fmt=(n:number)=>formatMetricNumber(n,1);
 return <RecordCard className={styles.pulse}>
 <div className="progress-section-title"><Target/><div><h2>Komunitní výzva</h2><p>Společně za pohybem · běh a chůze</p></div></div>
 {state.loading?<p>Načítám společný cíl…</p>:state.error?<p>Komunitní výzvu se nepodařilo načíst.</p>:<>
 <div className={styles.goalProgress}><strong>{fmt(total)} / {goal} km</strong><progress max={goal} value={Math.min(total,goal)} aria-label="Společný týdenní cíl"/><small>{total>=goal?"Společný cíl splněn! Děkujeme všem.":`Společně zbývá ${fmt(goal-total)} km.`}</small></div>
 <RecordMetrics><Metric icon={<Users/>} tone="count" label="Sportovci" value={people.size}/><Metric icon={<MapPin/>} tone="distance" label="Tvůj příspěvek" value={fmt(mine)} unit="km"/></RecordMetrics>
 <div className={styles.goalTime}><ChallengeCountdown startDate={start} endDate={end} completed={false}/></div>
 {total>=goal&&<div className={styles.goalProgress}><Trophy size={22}/><strong>Týdenní komunitní milník splněn</strong><small>Společně jsme překonali {goal} km. Každý další kilometr se počítá.</small></div>}
 <p className={styles.pulseNote}>{new Date(start+"T12:00:00").toLocaleDateString("cs-CZ")} – {new Date(end+"T12:00:00").toLocaleDateString("cs-CZ")} · Automatická účast všech</p>
 </>}
 </RecordCard>;
}
