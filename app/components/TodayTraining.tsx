"use client";
import {useEffect,useMemo,useState} from "react";
import {CalendarDays,CheckCircle2,ChevronRight} from "lucide-react";
import {getUserProfile} from "../lib/services/users";
import {useScoringDay} from "../lib/useScoringDay";
import {localDateKey} from "../lib/calendarDates";
import {activityAmount,activityLabel,activityUnit,ACTIVITY_TYPES,recordActivityType} from "../lib/activity";
import {filteredRunsQuery} from "../lib/services/runs";
import {useSharedFirestoreQuery} from "../lib/useSharedFirestoreQuery";
import {parseActivityDate} from "../lib/runData";
import type {ActivityType,RunData,UserData,TrainerPlan} from "../types";
import RecordCard from "./RecordCard";
import Link from "next/link";
export default function TodayTraining({uid,available,onStart}:{uid:string;available:readonly ActivityType[];onStart:(type:ActivityType)=>void}){
 const day=useScoringDay();
 const date=localDateKey(new Date());
 const [profile,setProfile]=useState<UserData|null>(null);
 useEffect(()=>{
  let active=true;
  const refresh=()=>void getUserProfile(uid).then(data=>{if(active)setProfile(data);}).catch(()=>{});
  refresh();window.addEventListener("focus",refresh);
  return()=>{active=false;window.removeEventListener("focus",refresh);};
 },[uid,day]);
 const yesterday=localDateKey(new Date(new Date(date+"T12:00:00").getTime()-86400000));
 const source=useMemo(()=>filteredRunsQuery(yesterday,date),[yesterday,date]);
 const plans=ACTIVITY_TYPES.flatMap(type=>{
  const monthly=profile?.personalTrainerPlans?.[type]?.[date.slice(0,7)];
  const old=profile?.personalTrainerPlan as TrainerPlan|undefined;
  const plan=monthly??(old?.type===type&&old.monthKey===date.slice(0,7)?old:undefined);
  const target=Number(plan?.dayKm?.[date]);
  return plan?.dates?.includes(date)&&target>0?[{type,target}]:[];
 });
 const runs=useSharedFirestoreQuery<RunData>("community-pulse:"+date,source,!!uid&&!!plans.length);
 if(!plans.length)return null;
 return <RecordCard className="today-training">
  <div className="progress-section-title"><CalendarDays/><div><h2>Dnešní trénink</h2></div></div>
  {plans.map(({type,target})=>{
   const actual=runs.data.filter(r=>r.uid===uid&&recordActivityType(r)===type&&localDateKey(parseActivityDate(r.timestamp)??new Date(0))===date).reduce((sum,r)=>sum+activityAmount(r),0);
   const done=!runs.loading&&!runs.error&&actual>=target;
   return <div key={type} className="today-training-row"><div><strong>{activityLabel(type)}</strong><small>{runs.loading||runs.error?"Cíl "+target:actual.toLocaleString("cs-CZ",{maximumFractionDigits:2})+" / "+target} {activityUnit(type)}</small></div>{done?<span className="today-training-complete"><CheckCircle2 size={18}/> Splněno</span>:available.includes(type)?<button type="button" className="run-secondary-button" onClick={()=>onStart(type)}>Přidat aktivitu <ChevronRight size={16}/></button>:<Link href="/trainer">Plán</Link>}</div>;
  })}
 </RecordCard>;
}
