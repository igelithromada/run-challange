"use client";

import {CalendarDays,MapPin,Users,Clock3} from "lucide-react";


import RecordCard,{RecordMetrics} from "./RecordCard";
import Metric from "./Metric";

import FormField from "./FormField";
import ActivityTypeSelector,{ActivityType} from "./ActivityTypeSelector";
import {activityLabel,isStrengthActivity} from "../lib/activity";
import {localDateKey} from "../lib/calendarDates";
export type EventItem={id:string;name:string;place:string;description:string;type:ActivityType;startsAt:number;distance:string;pace:string;owner:string;author:string;members:Record<string,string>};
export const localTime=(n:number)=>{const d=new Date(n);return localDateKey(d)+"T"+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");};
export const emptyEvent={name:"",place:"",description:"",type:"běh" as ActivityType,when:"",distance:"",pace:""};
export function EventFields({draft,field}:{draft:typeof emptyEvent;field:(k:keyof typeof emptyEvent,v:string)=>void}){
 const invalidTime = !draft.when || !(Date.parse(draft.when)>Date.now()) || Date.parse(draft.when)>Date.now()+90*86400000;
 return <>
 <FormField label="Název"><input maxLength={60} value={draft.name} onChange={e=>field("name",e.target.value)}/></FormField>
 <FormField label="Typ aktivity" group><ActivityTypeSelector value={draft.type} onChange={v=>field("type",v)}/></FormField>
 <FormField label="Datum a čas srazu"><input type="datetime-local" min={localTime(Math.ceil((Date.now()+1000)/60000)*60000)} max={localTime(Date.now()+90*86400000)} value={draft.when} onChange={e=>field("when",e.target.value)}/></FormField>
 {invalidTime && <p role="status" style={{margin:0,fontSize:".85rem"}}>Vyber budoucí datum a čas srazu (nejvýše 90 dní dopředu).</p>}
 <FormField label="Místo srazu"><input maxLength={120} value={draft.place} onChange={e=>field("place",e.target.value)}/></FormField>
 {!isStrengthActivity(draft.type)&&<><FormField label="Vzdálenost (km, nepovinné)"><input maxLength={20} value={draft.distance} onChange={e=>field("distance",e.target.value)}/></FormField>
 <FormField label="Tempo (min/km, nepovinné)"><input placeholder="Např. 6:30" maxLength={20} value={draft.pace} onChange={e=>field("pace",e.target.value)}/></FormField></>}
 <FormField label="Popis (nepovinné)"><textarea maxLength={300} value={draft.description} onChange={e=>field("description",e.target.value)}/></FormField>
 {(!draft.name.trim()||!draft.place.trim()) && <p role="status" style={{margin:0,fontSize:".85rem"}}>Pro uložení vyplň název a místo srazu.</p>}
 </>;
}
export function EventCard({e,uid,history,busy,onEdit,onAction}:{e:EventItem;uid:string;history:boolean;busy:boolean;onEdit:(e:EventItem)=>void;onAction:(body:object)=>void}){return <RecordCard>
 <div className="activity-description"><strong>{e.name}</strong><p>Společná aktivita · {activityLabel(e.type)} · {e.author}</p>{e.description&&<p>{e.description}</p>}<p><CalendarDays size={16}/> {new Date(e.startsAt).toLocaleString("cs-CZ",{dateStyle:"medium",timeStyle:"short"})}</p><p><MapPin size={16}/> {e.place}</p></div>
 <RecordMetrics><Metric icon={<Users/>} tone="count" label="Účastníci" value={Object.keys(e.members).length}/>{e.distance&&<Metric tone="distance" label="Vzdálenost" value={e.distance} unit="km"/>}{e.pace&&<Metric icon={<Clock3/>} tone="time" label="Tempo" value={e.pace} unit="min/km"/>}</RecordMetrics>
 <div className="activity-description">{Object.values(e.members).join(", ")}</div>
 {!history&&(e.owner===uid?<div className="activity-card-actions"><button className="run-secondary-button" disabled={busy} onClick={()=>onEdit(e)}>Upravit</button><button className="run-secondary-button" disabled={busy} onClick={()=>{if(window.confirm("Zrušit společnou aktivitu?"))onAction({id:e.id,action:"cancel"});}}>Zrušit akci</button></div>:<button className="run-secondary-button" disabled={busy} onClick={()=>onAction({id:e.id,action:e.members[uid]?"leave":"join"})}>{e.members[uid]?"Odhlásit se":"Přidat se"}</button>)}
 </RecordCard>;
}
