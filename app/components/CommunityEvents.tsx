"use client";
import DateTimeField from "./DateTimeField";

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
import {eventPaceForStorage,eventPaceMetric,eventDistanceMetric} from "../lib/eventPace";
export type EventItem={id:string;name:string;place:string;description:string;type:ActivityType;startsAt:number;endsAt?:number;repetitions?:string;results?:Record<string,{amount:number;minutes:number;count:number}>;distance:string;pace:string;owner:string;author:string;members:Record<string,string>};
export const localTime=(n:number)=>{const d=new Date(n);return localDateKey(d)+"T"+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");};
export const emptyEvent={name:"",place:"",description:"",type:"běh" as ActivityType,when:"",until:"",repetitions:"",distance:"",pace:""};
export const eventEnd=(e:EventItem)=>e.endsAt??e.startsAt;
export const validEventWindow=(d:typeof emptyEvent)=>Date.parse(d.until)>Date.parse(d.when)&&Date.parse(d.until)-Date.parse(d.when)<=86400000;
export function EventFields({draft,field,commonFields=true,now,original}:{draft:typeof emptyEvent;field:(k:keyof typeof emptyEvent,v:string)=>void;commonFields?:boolean;now:number;original?:EventItem}){
 const invalidTime = !draft.when || !(Date.parse(draft.when)>now) || Date.parse(draft.when)>now+90*86400000;
 return <>
 {commonFields&&<><FormField label="Název"><input maxLength={60} value={draft.name} onChange={e=>field("name",e.target.value)}/></FormField>
 <FormField label="Typ aktivity" group><ActivityTypeSelector value={draft.type} onChange={v=>{if(v!==draft.type){field("type",v);field("pace","");}}}/></FormField></>}
 <FormField label="Začátek (datum a čas)"><DateTimeField type="datetime-local" label="Začátek společné aktivity" min={localTime(Math.ceil((now+1000)/60000)*60000)} max={localTime(now+90*86400000)} minMessage="Začátek musí být v budoucnosti." maxMessage="Nejvýše 90 dní dopředu." value={draft.when} onChange={value=>{field("when",value);const start=Date.parse(value);if(Number.isFinite(start)&&(!Number.isFinite(Date.parse(draft.until))||Date.parse(draft.until)<=start))field("until",localTime(start+7200000));}}/></FormField>
 <FormField label="Konec (datum a čas)"><DateTimeField type="datetime-local" label="Konec společné aktivity" min={draft.when} minMessage="Konec nesmí být před začátkem." value={draft.until} onChange={value=>field("until",value)}/></FormField>
 {!validEventWindow(draft)&&<p role="status">Aktivita může trvat nejvýše 24 hodin. Konec musí být po začátku.</p>}
 <p>Aktivity účastníků v tomto termínu se započítají automaticky.</p>
 {invalidTime && <p role="status" style={{margin:0,fontSize:".85rem"}}>Vyber budoucí datum a čas srazu (nejvýše 90 dní dopředu).</p>}
 <FormField label="Místo srazu"><input maxLength={120} value={draft.place} onChange={e=>field("place",e.target.value)}/></FormField>
 {!isStrengthActivity(draft.type)&&<><FormField label="Plánovaná vzdálenost (km)" hint="volitelné"><input inputMode="decimal" maxLength={20} value={draft.distance} onChange={e=>field("distance",e.target.value)}/></FormField>
 <FormField label={draft.type==="chůze"?"Plánovaná rychlost (km/h)":"Plánované tempo (min/km)"} hint="volitelné"><input inputMode={draft.type==="chůze"?"decimal":undefined} placeholder={draft.type==="chůze"?"Např. 4,5":"Např. 6:30"} maxLength={20} value={draft.pace} onChange={e=>field("pace",e.target.value)}/></FormField>{eventPaceForStorage(draft.type,draft.pace,original)===null&&<p role="status">Zadej kladnou rychlost v km/h, například 4,5.</p>}</>}
 {isStrengthActivity(draft.type)&&<FormField label="Plánovaný počet opakování" hint="volitelné"><input type="number" inputMode="numeric" min="1" max="100000" step="1" value={draft.repetitions} onChange={e=>field("repetitions",e.target.value)}/></FormField>}
 {commonFields&&<FormField label="Popis" hint="volitelné"><textarea maxLength={300} value={draft.description} onChange={e=>field("description",e.target.value)}/></FormField>}
 {(!draft.name.trim()||!draft.place.trim()) && <p role="status" style={{margin:0,fontSize:".85rem"}}>Pro uložení vyplň název a místo srazu.</p>}
 </>;
}
export function EventCard({e,uid,history,detail=false,now}:{e:EventItem;uid:string;history:boolean;detail?:boolean;now:number}){
 const Heading=detail?"h1":"h3";
 return <RecordCard className={`record-summary-card ${typeStyles.card}`} data-event-type="event">
 <RecordCardHeading title={<Heading>{e.name}</Heading>} avatar={<span className="activity-avatar" aria-hidden="true"><Users size={22}/></span>} meta={<span className="challenge-state-label">{history?"Dokončená":now>=e.startsAt?"Probíhá":"Plánovaná"}</span>}>
 <small className={`challenge-activity-label activity-kind-label ${typeStyles.label}`}><ActivityTypeIcon type={e.type} size={16}/>Společná aktivita · {activityLabel(e.type)}</small>
 </RecordCardHeading>
 {e.description&&<div className={detail?"activity-description":"activity-description challenge-summary-description"}>{e.description}</div>}
 <div className={`activity-metrics ${timingStyles.timing}`} data-metric-layout="row">
 <Metric icon={<CalendarDays/>} tone="time" label="Termín" value={<span className={timingStyles.dates}><span>{new Date(e.startsAt).toLocaleDateString("cs-CZ")}</span><span>{new Date(e.startsAt).toLocaleTimeString("cs-CZ",{hour:"2-digit",minute:"2-digit"})}{e.endsAt&&" – "+new Date(e.endsAt).toLocaleTimeString("cs-CZ",{hour:"2-digit",minute:"2-digit"})}</span>{e.endsAt&&localDateKey(new Date(e.endsAt))!==localDateKey(new Date(e.startsAt))&&<span>Do {new Date(e.endsAt).toLocaleDateString("cs-CZ")}</span>}</span>}/>
 <ChallengeCountdown meetingAt={e.startsAt} meetingEnd={e.endsAt} completed={history}/>
 </div>
 {!detail&&<div className="event-meeting-place"><MapPin size={16}/><span>{e.place}</span></div>}
 {detail&&<><RecordMetrics><Metric icon={<MapPin/>} tone="distance" label="Místo srazu" value={e.place}/><Metric icon={<Users/>} tone="count" label="Účastníci" value={Object.keys(e.members).length} href="#ucastnici"/></RecordMetrics>
 {(e.distance||e.pace||e.repetitions)&&<RecordMetrics>{e.repetitions&&<Metric icon={<ActivityTypeIcon type={e.type}/>} tone="repetitions" label="Plán opakování" value={e.repetitions}/>}{e.distance&&<Metric tone="distance" label="Vzdálenost" {...eventDistanceMetric(e.distance)}/>}{e.pace&&<Metric tone="pace" {...eventPaceMetric(e.type,e.pace)}/>}</RecordMetrics>}</>}
 <footer className="activity-card-actions record-summary-footer"><span>{e.members[uid]?"Účastníš se":"Společná aktivita"}</span>{detail?<span>Autor: {e.author}</span>:<Link href={"/challenges/events/"+encodeURIComponent(e.id)} className="record-detail-link">Detail aktivity <ChevronRight size={16}/></Link>}</footer>
 </RecordCard>;
}

