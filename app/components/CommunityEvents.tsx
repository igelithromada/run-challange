"use client";

import Link from "next/link";
import typeStyles from "./EventType.module.css";
import ChallengeCountdown from "./ChallengeCountdown";
import {CalendarDays,MapPin,Users,ChevronRight} from "lucide-react";


import RecordCard,{RecordMetrics} from "./RecordCard";
import Metric from "./Metric";

import FormField from "./FormField";
import {RecordCardHeading} from "./ActivityCardContent";
import timingStyles from "./ChallengeCountdown.module.css";
import ActivityTypeSelector,{ActivityType,ActivityTypeIcon} from "./ActivityTypeSelector";
import {activityLabel,isStrengthActivity} from "../lib/activity";
import {localDateKey} from "../lib/calendarDates";
export type EventItem={id:string;name:string;place:string;description:string;type:ActivityType;startsAt:number;distance:string;pace:string;owner:string;author:string;members:Record<string,string>};
export const localTime=(n:number)=>{const d=new Date(n);return localDateKey(d)+"T"+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");};
export const emptyEvent={name:"",place:"",description:"",type:"běh" as ActivityType,when:"",distance:"",pace:""};
export function EventFields({draft,field,commonFields=true}:{draft:typeof emptyEvent;field:(k:keyof typeof emptyEvent,v:string)=>void;commonFields?:boolean}){
 const invalidTime = !draft.when || !(Date.parse(draft.when)>Date.now()) || Date.parse(draft.when)>Date.now()+90*86400000;
 return <>
 {commonFields&&<><FormField label="Název"><input maxLength={60} value={draft.name} onChange={e=>field("name",e.target.value)}/></FormField>
 <FormField label="Typ aktivity" group><ActivityTypeSelector value={draft.type} onChange={v=>field("type",v)}/></FormField></>}
 <FormField label="Datum a čas srazu"><input type="datetime-local" min={localTime(Math.ceil((Date.now()+1000)/60000)*60000)} max={localTime(Date.now()+90*86400000)} value={draft.when} onChange={e=>field("when",e.target.value)}/></FormField>
 {invalidTime && <p role="status" style={{margin:0,fontSize:".85rem"}}>Vyber budoucí datum a čas srazu (nejvýše 90 dní dopředu).</p>}
 <FormField label="Místo srazu"><input maxLength={120} value={draft.place} onChange={e=>field("place",e.target.value)}/></FormField>
 {!isStrengthActivity(draft.type)&&<><FormField label="Vzdálenost (km, nepovinné)"><input maxLength={20} value={draft.distance} onChange={e=>field("distance",e.target.value)}/></FormField>
 <FormField label="Tempo (min/km, nepovinné)"><input placeholder="Např. 6:30" maxLength={20} value={draft.pace} onChange={e=>field("pace",e.target.value)}/></FormField></>}
 {commonFields&&<FormField label="Popis (nepovinné)"><textarea maxLength={300} value={draft.description} onChange={e=>field("description",e.target.value)}/></FormField>}
 {(!draft.name.trim()||!draft.place.trim()) && <p role="status" style={{margin:0,fontSize:".85rem"}}>Pro uložení vyplň název a místo srazu.</p>}
 </>;
}
export function EventCard({e,uid,history,detail=false}:{e:EventItem;uid:string;history:boolean;detail?:boolean}){
 const Heading=detail?"h1":"h3";
 return <RecordCard className={`record-summary-card ${typeStyles.card}`} data-event-type="event">
 <RecordCardHeading title={<Heading>{e.name}</Heading>} avatar={<span className="activity-avatar" aria-hidden="true"><Users size={22}/></span>} meta={<span className="challenge-state-label">{history?"Dokončená":"Plánovaná"}</span>}>
 <small className={`challenge-activity-label activity-kind-label ${typeStyles.label}`}><ActivityTypeIcon type={e.type} size={16}/>Společná aktivita · {activityLabel(e.type)}</small>
 </RecordCardHeading>
 {e.description&&<div className={detail?"activity-description":"activity-description challenge-summary-description"}>{e.description}</div>}
 <div className={`activity-metrics ${timingStyles.timing}`} data-metric-layout="row">
 <Metric icon={<CalendarDays/>} tone="time" label="Termín" value={<span className={timingStyles.dates}><span>{new Date(e.startsAt).toLocaleDateString("cs-CZ")}</span><span>{new Date(e.startsAt).toLocaleTimeString("cs-CZ",{hour:"2-digit",minute:"2-digit"})}</span></span>}/>
 <ChallengeCountdown meetingAt={e.startsAt} completed={history}/>
 </div>
 {detail&&<><RecordMetrics><Metric icon={<MapPin/>} tone="distance" label="Místo srazu" value={e.place}/><Metric icon={<Users/>} tone="count" label="Účastníci" value={Object.keys(e.members).length} href="#ucastnici"/></RecordMetrics>
 {(e.distance||e.pace)&&<RecordMetrics>{e.distance&&<Metric tone="distance" label="Vzdálenost" value={e.distance} unit="km"/>}{e.pace&&<Metric tone="pace" label="Tempo" value={e.pace} unit="min/km"/>}</RecordMetrics>}</>}
 <footer className="activity-card-actions record-summary-footer"><span>{e.members[uid]?"Účastníš se":"Společná aktivita"}</span>{detail?<span>Autor: {e.author}</span>:<Link href={"/challenges/events/"+encodeURIComponent(e.id)} className="record-detail-link">Detail aktivity <ChevronRight size={16}/></Link>}</footer>
 </RecordCard>;
}
