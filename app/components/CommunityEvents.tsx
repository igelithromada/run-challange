"use client";
import {useEffect,useState} from "react";
import {CalendarDays,MapPin,Users,Plus,Clock3} from "lucide-react";
import {auth} from "../lib/firebase";
import {showAppToast} from "./AppToast";
import RecordCard,{RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
import EntryFormPanel from "./EntryFormPanel";
import FormField from "./FormField";
import ActivityTypeSelector,{ActivityType} from "./ActivityTypeSelector";
import {activityLabel} from "../lib/activity";
import {localDateKey} from "../lib/calendarDates";
type EventItem={id:string;name:string;place:string;description:string;type:ActivityType;startsAt:number;distance:string;pace:string;owner:string;author:string;members:Record<string,string>};
const localTime=(n:number)=>{const d=new Date(n);return localDateKey(d)+"T"+String(d.getHours()).padStart(2,"0")+":"+String(d.getMinutes()).padStart(2,"0");};
const empty={name:"",place:"",description:"",type:"běh" as ActivityType,when:"",distance:"",pace:""};
export default function CommunityEvents({uid}:{uid:string}){
 const [items,setItems]=useState<EventItem[]>([]),[loading,setLoading]=useState(true),[error,setError]=useState(false),[busy,setBusy]=useState(false),[history,setHistory]=useState(false),[edit,setEdit]=useState<string|null>(null),[draft,setDraft]=useState(empty),[now,setNow]=useState(Date.now);
 const request=async(body?:object)=>{const u=auth.currentUser;if(!u||u.uid!==uid)throw new Error("Nejsi přihlášen.");const token=await u.getIdToken();const r=await fetch("/api/community-events",{cache:"no-store",method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});const d=await r.json();if(!r.ok)throw new Error(d.error||"Operace se nezdařila.");return d;};
 const refresh=async()=>{try{const d=await request();setItems(d.items);setError(false);}catch{setError(true);}finally{setLoading(false);}};
 useEffect(()=>{void refresh();const tick=setInterval(()=>{setNow(Date.now());void refresh();},60000);return()=>clearInterval(tick);},[uid]);
 const save=async(body:object)=>{if(busy)return;setBusy(true);try{await request(body);setEdit(null);await refresh();showAppToast("Hotovo.","success");}catch(e){showAppToast(e instanceof Error?e.message:"Operace se nezdařila.","error");}finally{setBusy(false);}};
 const field=(k:keyof typeof empty,v:string)=>setDraft(d=>({...d,[k]:v}));
 const invalidTime = !draft.when || !(Date.parse(draft.when)>Date.now()) || Date.parse(draft.when)>Date.now()+90*86400000;
 const list=items.filter(e=>history?e.startsAt<=now:e.startsAt>now).sort((a,b)=>history?b.startsAt-a.startsAt:a.startsAt-b.startsAt);
 return <>
 {edit===null?<button className="run-primary-button challenges-create-launch" onClick={()=>{setDraft({...empty,when:localTime(Math.ceil((Date.now()+3600000)/900000)*900000)});setNow(Date.now());setEdit("");}}><Plus size={18}/> Naplánovat aktivitu</button>:<EntryFormPanel title={edit?"Upravit aktivitu":"Naplánovat aktivitu"} busy={busy} onClose={()=>setEdit(null)}>
 <FormField label="Název"><input maxLength={60} value={draft.name} onChange={e=>field("name",e.target.value)}/></FormField>
 <ActivityTypeSelector value={draft.type} onChange={v=>field("type",v)}/>
 <FormField label="Datum a čas srazu"><input type="datetime-local" min={localTime(Math.ceil((Date.now()+1000)/60000)*60000)} max={localTime(Date.now()+90*86400000)} value={draft.when} onChange={e=>field("when",e.target.value)}/></FormField>
 {invalidTime && <p role="status" style={{margin:0,fontSize:".85rem"}}>Vyber budoucí datum a čas srazu (nejvýše 90 dní dopředu).</p>}
 <FormField label="Místo srazu"><input maxLength={120} value={draft.place} onChange={e=>field("place",e.target.value)}/></FormField>
 <FormField label="Vzdálenost (km, nepovinné)"><input maxLength={20} value={draft.distance} onChange={e=>field("distance",e.target.value)}/></FormField>
 <FormField label="Tempo (min/km, nepovinné)"><input placeholder="Např. 6:30" maxLength={20} value={draft.pace} onChange={e=>field("pace",e.target.value)}/></FormField>
 <FormField label="Popis (nepovinné)"><textarea maxLength={300} value={draft.description} onChange={e=>field("description",e.target.value)}/></FormField>
 {(!draft.name.trim()||!draft.place.trim()) && <p role="status" style={{margin:0,fontSize:".85rem"}}>Pro uložení vyplň název a místo srazu.</p>}
 <button className="run-primary-button" disabled={busy||!draft.name.trim()||!draft.place.trim()||invalidTime} onClick={()=>void save({...draft,startsAt:Date.parse(draft.when),id:edit,action:edit?"edit":"create"})}>Uložit aktivitu</button>
 </EntryFormPanel>}
 <div className="teams-tabs" role="group" aria-label="Termín akcí"><button aria-pressed={!history} onClick={()=>setHistory(false)}>Nadcházející</button><button aria-pressed={history} onClick={()=>setHistory(true)}>Historie</button></div>
 {loading?<p>Načítám akce…</p>:error?<button className="run-secondary-button" onClick={()=>void refresh()}>Načtení se nezdařilo. Zkusit znovu</button>:!list.length?<div className="tile teams-empty">Zatím žádné {history?"proběhlé":"naplánované"} aktivity.</div>:<div className="teams-grid">{list.map(e=><RecordCard key={e.id}>
 <div className="activity-description"><strong>{e.name}</strong><p>{activityLabel(e.type)} · {e.author}</p>{e.description&&<p>{e.description}</p>}<p><CalendarDays size={16}/> {new Date(e.startsAt).toLocaleString("cs-CZ",{dateStyle:"medium",timeStyle:"short"})}</p><p><MapPin size={16}/> {e.place}</p></div>
 <RecordMetrics><Metric icon={<Users/>} tone="count" label="Účastníci" value={Object.keys(e.members).length}/>{e.distance&&<Metric tone="distance" label="Vzdálenost" value={e.distance} unit="km"/>}{e.pace&&<Metric icon={<Clock3/>} tone="time" label="Tempo" value={e.pace} unit="min/km"/>}</RecordMetrics>
 <div className="activity-description">{Object.values(e.members).join(", ")}</div>
 {!history&&(e.owner===uid?<div className="activity-card-actions"><button className="run-secondary-button" disabled={busy} onClick={()=>{setDraft({name:e.name,place:e.place,description:e.description,type:e.type,when:localTime(e.startsAt),distance:e.distance,pace:e.pace});setEdit(e.id);window.scrollTo({top:0});}}>Upravit</button><button className="run-secondary-button" disabled={busy} onClick={()=>{if(window.confirm("Zrušit společnou aktivitu?"))void save({id:e.id,action:"cancel"});}}>Zrušit akci</button></div>:<button className="run-secondary-button" disabled={busy} onClick={()=>void save({id:e.id,action:e.members[uid]?"leave":"join"})}>{e.members[uid]?"Odhlásit se":"Přidat se"}</button>)}
 </RecordCard>)}</div>}
 </>;
}
