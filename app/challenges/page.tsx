"use client";
import MonthYearHeading from "../components/MonthYearChooser";
import {selectableMonth} from "../lib/monthSelection";
import DateTimeField from "../components/DateTimeField";
import { isValidDateOnly, isValidChallengeGoal } from "../lib/validation";
import { challengeToday, latestChallengeStart } from "../lib/challengeDates";
import { EventCard, EventFields, emptyEvent, localTime, eventEnd, validEventWindow, type EventItem } from "../components/CommunityEvents";
import EntryFormPanel from "../components/EntryFormPanel";
import { challengeKindFor, challengeUnit } from "../lib/challengeMeasurement";
import { isStrengthActivity } from "../lib/activity";
import {eventPaceForStorage} from "../lib/eventPace";
import CoverField, { useCoverDraft } from "../components/CoverField";

import { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Flag, Plus, Target, Trophy, Users } from "lucide-react";
import { auth } from "../lib/firebase";
import ChallengeSummaryCard from "../components/ChallengeSummaryCard";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import LoadingSkeleton from "../components/LoadingSkeleton";
import { rememberListReturn, consumeListReturn } from "../lib/listReturnState";
import { fetchTeamDirectory } from "../lib/services/teams";
import { readCommunity } from "../lib/services/community";
import { showAppToast } from "../components/AppToast";
import ActivityTypeSelector from "../components/ActivityTypeSelector";
import FormField from "../components/FormField";
import type { ActivityType, ChallengeData, ChallengeKind, ChallengeList, TeamData } from "../types";
import styles from "./page.module.css";
import { ChallengeChoices, ChallengeGoalChoices } from "./ChallengeChoices";


const entryTypes = {
  competition: {
    label: "Soutěž jednotlivců",
    description: "Každý se přihlásí sám. Rozhoduje vlastní výkon.",
    submit: "Vytvořit soutěž jednotlivců",
    example: "Např. 50 km za měsíc",
    Icon: Trophy,
  },
  team: {
    label: "Soutěž týmů",
    description: "Jeden člen přihlásí celý tým. Výkony se sčítají.",
    submit: "Vytvořit soutěž týmů",
    example: "Např. Prosincový běh týmů",
    Icon: Flag,
  },
  goal: {
    label: "Společný cíl",
    description: "Všichni přispívají k jednomu cíli.",
    submit: "Vytvořit společný cíl",
    example: "Např. Společně 500 km",
    Icon: Target,
  },
  event: {
    label: "Společná aktivita",
    description: "Společný sport na domluveném místě a v čase.",
    submit: "Vytvořit společnou aktivitu",
    example: "Např. Nedělní běh",
    Icon: Users,
  },
} as const;

type EntryType = keyof typeof entryTypes;
const entryChoices = (Object.keys(entryTypes) as EntryType[]).map(value => ({ value, ...entryTypes[value] }));

function monthKey(date: Date) { return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,"0")}`; }

export default function ChallengesPage() {
  const router=useRouter();
  const [menuVisible,setMenuVisible]=useState(false);
  const [formType,setFormType]=useState<EntryType>("competition");
  const [memberTeams, setMemberTeams] = useState<TeamData[] | null>(null);
  const [teamsError, setTeamsError] = useState(false);
  const [teamAttempt,setTeamAttempt]=useState(0);
  const sharedGoal = formType === "goal";
  const teamCompetition = formType === "team";
  const [eventDraft,setEventDraft]=useState(emptyEvent);
  const [events,setEvents]=useState<EventItem[]>([]);
  const [eventsLoading,setEventsLoading]=useState(true);
  const [eventsError,setEventsError]=useState(false);
  const [eventAttempt,setEventAttempt]=useState(0);
  const restoredFor=useRef("");
  const [eventBusy,setEventBusy]=useState(false);
  const [now,setNow]=useState(Date.now);
  const [filter,setFilter]=useState<"current"|"planned"|"completed">("current");
  const [user,setUser]=useState<User|null>(null);
  const [activityType,setActivityType]=useState<ActivityType>("běh");
  const [month,setMonth]=useState(()=>new Date());
  const [creating,setCreating]=useState(false);
  const [showCreate,setShowCreate]=useState(false);
  const [name,setName]=useState("");
  const [description,setDescription]=useState("");
  const [kind,setKind]=useState<ChallengeKind>("distance");
  const [goal,setGoal]=useState("");
  const [startDate,setStartDate]=useState("");
  const [endDate,setEndDate]=useState("");
  const today = challengeToday();
  const lastStart = latestChallengeStart(today);
  const earliestEnd = startDate > today ? startDate : today;
  const validDates = isValidDateOnly(startDate) && isValidDateOnly(endDate) && startDate >= today && startDate <= lastStart && endDate >= startDate;
  function changeStart(value: string) {
    setStartDate(value);
    if (value && endDate && endDate < value) setEndDate("");
  }
  const cover = useCoverDraft(user?.uid || "");

  const [lists, setLists] = useState<Record<string, ChallengeList>>({});
  const [listTimes,setListTimes]=useState<Record<string,number>>({});
  const [failedKey, setFailedKey] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(()=>{ const unsub=onAuthStateChanged(auth,u=>{ if(!u){setUser(null);restoredFor.current="";router.push("/login");return;} if(restoredFor.current!==u.uid){restoredFor.current=u.uid;const saved=consumeListReturn("challenges",u.uid);setFilter(saved?.filter==="planned"||saved?.filter==="completed"?saved.filter:"current");const storedMonth=typeof saved?.month==="string"&&/^\d{4}-(0[1-9]|1[0-2])$/.test(saved.month)?new Date(saved.month+"-01T12:00:00"):new Date();setMonth(Number.isFinite(storedMonth.getTime())?storedMonth:new Date());} setUser(u); try{const v=localStorage.getItem("dolni-lhota-default-activity-v1"); if(v==="běh"||v==="chůze"||v==="dřepy"||v==="kliky")setActivityType(v);}catch{} }); return ()=>unsub(); },[router]);

  const memberScopeKey = JSON.stringify([user?.uid,formType,showCreate,teamAttempt]);
  const [memberScope, setMemberScope] = useState(memberScopeKey);
  if (memberScope !== memberScopeKey) {
    setMemberScope(memberScopeKey);
    setTeamsError(false);
    setMemberTeams(null);
  }
  useEffect(() => {
    if (!user || !showCreate || formType !== "team") return;
    const controller = new AbortController();
    void fetchTeamDirectory(controller.signal).then(({ teams, joinedIds }) => {
      if (controller.signal.aborted) return;
      const mine = teams.filter(team => joinedIds.includes(team.id));
      setMemberTeams(mine);
    }).catch(() => {
      if (!controller.signal.aborted) setTeamsError(true);
    });
    return () => controller.abort();
  }, [formType, showCreate, user, teamAttempt]);

  const validChallenge = validDates && (teamCompetition ? memberTeams?.length === 1 : isValidChallengeGoal(challengeKindFor(activityType,sharedGoal ? "sharedDistance" : kind),goal));
  const request=async(action:string,payload:Record<string,unknown>)=>{
    if(!auth.currentUser)throw new Error("Nejsi přihlášen.");
    const token=await auth.currentUser.getIdToken(true);
    const res=await fetch("/api/challenges/manage",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({action,...payload})});
    const data=await res.json().catch(()=>({})); if(!res.ok)throw new Error(data.error||"Operaci se nepodařilo dokončit."); return data;
  };

  const create=async()=>{
    if(!user||creating||!name.trim()||!validChallenge)return;
    setCreating(true);
    try{
      const data=await request("create",{name,description,kind:challengeKindFor(activityType,sharedGoal ? "sharedDistance" : kind),activityType,goal:Number(goal),startDate,endDate,...(teamCompetition ? {scope:"teams"} : {}),...await cover.resolve()});
      const createdChallenge = data.challenge as ChallengeData | undefined;
      setName("");setDescription("");setGoal("");setStartDate("");setEndDate("");cover.reset();
      setLists({});
      setFailedKey(null);
      setLoadAttempt(current => current + 1);
      if (createdChallenge) {
        setFilter(createdChallenge.startDate>today?"planned":"current");
        setActivityType(createdChallenge.activityType);
      }
      showAppToast("Výzva byla vytvořena.","success");
      setShowCreate(false);
      const createdStart = new Date(startDate + "T12:00:00");
      if (!Number.isNaN(createdStart.getTime())) setMonth(new Date(createdStart.getFullYear(), createdStart.getMonth(), 1));
    }catch(e){showAppToast(e instanceof Error?e.message:"Výzvu se nepodařilo vytvořit.","error");}
    finally{setCreating(false);}
  };

  const key=monthKey(month);
  const monthStart = `${key}-01`;
  const monthEndDate = new Date(month.getFullYear(), month.getMonth() + 1, 0);
  const monthEnd = `${monthKey(monthEndDate)}-${String(monthEndDate.getDate()).padStart(2, "0")}`;
  const shift=(delta:number)=>{setMonth(current=>new Date(current.getFullYear(),current.getMonth()+delta,1));};

  const uid = user?.uid;
  const listKey = JSON.stringify([uid, filter, filter==="current"?"all":key]);
  const list = lists[listKey];
  useEffect(() => {
    if (!uid || failedKey === listKey || (list && Date.now()-(listTimes[listKey]||0)<60000)) return;
    const controller = new AbortController();
    const { signal } = controller;
    void readCommunity<ChallengeList>("challengeList",undefined,{filters:{activityType:"all",state:filter,monthStart,monthEnd},signal})
      .then(result => {if (!signal.aborted) {setLists(current => Object.fromEntries([...Object.entries(current).filter(([k])=>k!==listKey).slice(-5),[listKey,result]]));setListTimes(current=>Object.fromEntries([...Object.entries(current).filter(([k])=>k!==listKey).slice(-5),[listKey,Date.now()]]));}})
      .catch(() => {if (!signal.aborted) setFailedKey(listKey);});
    return () => controller.abort();
  }, [failedKey,list,listKey,listTimes,loadAttempt,monthStart,monthEnd,filter,uid]);
  const eventRequest=useCallback(async(body?:object,signal?:AbortSignal)=>{
    const u=auth.currentUser;if(!u||u.uid!==uid)throw new Error("Nejsi přihlášen.");
    const token=await u.getIdToken();
    const response=await fetch("/api/community-events"+(!body&&filter!=="current"?"?month="+encodeURIComponent(key):""),{cache:"no-store",signal,method:body?"POST":"GET",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify(body)}:{})});
    const result=await response.json();if(!response.ok)throw new Error(result.error||"Operaci se nepodařilo dokončit.");return result;
  },[uid,filter,key]);
  const eventScopeKey=JSON.stringify([uid,filter,key,eventAttempt]);
  const [eventScope,setEventScope]=useState(eventScopeKey);
  if(eventScope!==eventScopeKey){setEventScope(eventScopeKey);setEventsLoading(true);setEvents([]);setEventsError(false);}
  useEffect(()=>{
    if(!uid)return;
    const controller=new AbortController();
    let inFlight=false;
    const current=()=>!controller.signal.aborted&&auth.currentUser?.uid===uid;
    const refreshEvents=async()=>{
      if(inFlight||!current())return;
      inFlight=true;
      try{const result=await eventRequest(undefined,controller.signal);if(current()){setEvents(result.items);setEventsError(false);}}
      catch{if(current())setEventsError(true);}
      finally{inFlight=false;if(current())setEventsLoading(false);}
    };
    void refreshEvents();
    const tick=setInterval(()=>{if(document.visibilityState==="visible")setNow(Date.now());},60000);
    const refreshTick=setInterval(()=>{if(filter==="current"&&document.visibilityState==="visible")void refreshEvents();},180000);
    const onVisible=()=>{if(document.visibilityState==="visible"){setNow(Date.now());if(filter==="current")void refreshEvents();}};
    document.addEventListener("visibilitychange",onVisible);
    return()=>{controller.abort();clearInterval(tick);clearInterval(refreshTick);document.removeEventListener("visibilitychange",onVisible);};
  },[uid,filter,key,eventAttempt,eventRequest]);
  const eventAction=async(body:object,closeForm=false)=>{
    if(eventBusy)return;setEventBusy(true);
    try{await eventRequest(body);if(closeForm){setShowCreate(false);setName("");setDescription("");cover.reset();setFilter("current");}setEventAttempt(v=>v+1);showAppToast("Uloženo.","success");}
    catch(e){showAppToast(e instanceof Error?e.message:"Operaci se nepodařilo dokončit.","error");}
    finally{setEventBusy(false);}
  };
  const resetEvent=()=>{const start=Math.ceil((Date.now()+3600000)/900000)*900000;setEventDraft({...emptyEvent,when:localTime(start),until:localTime(start+7200000)});};
  const eventPace=eventPaceForStorage(activityType,eventDraft.pace);
  const validEvent=eventPace!==null&&validEventWindow(eventDraft)&&name.trim()&&eventDraft.place.trim()&&Date.parse(eventDraft.when)>now&&Date.parse(eventDraft.when)<=now+90*86400000;
  const visibleEvents=events.filter(e=>filter==="completed"?eventEnd(e)<=now&&localTime(e.startsAt).slice(0,7)===key:eventEnd(e)>now&&(filter==="current"||e.startsAt>now&&localTime(e.startsAt).slice(0,7)===key));
  const entries=[...(list?.items??[]).map(challenge=>({kind:"challenge" as const,challenge,date:challenge.startDate+"T00:00",id:challenge.id})),...(!eventsLoading&&!eventsError?visibleEvents:[]).map(event=>({kind:"event" as const,event,date:localTime(event.startsAt),id:event.id}))].sort((a,b)=>{const joined=(entry:typeof a)=>entry.kind==="challenge"?!!list?.joinedIds.includes(entry.id):!!uid&&Object.prototype.hasOwnProperty.call(entry.event.members,uid);return filter==="completed"?b.date.localeCompare(a.date):Number(joined(b))-Number(joined(a))||a.date.localeCompare(b.date);});
  return <>
    <Navbar title="Výzvy a akce" onMenuClick={()=>setMenuVisible(true)} onHomeClick={()=>router.push("/app")}/>
    <Sidebar visible={menuVisible} onClose={()=>setMenuVisible(false)}/>
    <main className="container challenges-page">
      <header className="teams-header"><h1>Výzvy a akce</h1><p>Vyber si výzvu nebo společnou aktivitu.</p></header>
      <button type="button" className="run-primary-button challenges-create-launch" aria-haspopup="dialog" aria-expanded={showCreate} onClick={() => {resetEvent();setFormType("competition");setShowCreate(true);}}>
          <Plus size={18}/> Vytvořit událost
        </button>
      {showCreate && <EntryFormPanel title="Vytvořit událost" busy={creating||eventBusy} onClose={() => {setShowCreate(false);}}>
            <ChallengeChoices label="Co chceš vytvořit?" choices={entryChoices} value={formType}
              onChange={setFormType} disabled={creating || eventBusy} />
            <FormField label="Typ aktivity" group><ActivityTypeSelector value={activityType} onChange={v=>{if(v!==activityType)setEventDraft(d=>({...d,pace:""}));setActivityType(v);}} ariaLabel="Typ aktivity pro novou událost" disabled={creating || eventBusy}/></FormField>
            <FormField label="Název"><input className="professional-input" maxLength={40} placeholder={entryTypes[formType].example} value={name} onChange={e=>setName(e.target.value)}/></FormField>
            <FormField label="Popis" hint="volitelné"><textarea className="professional-input" maxLength={200} value={description} onChange={e=>setDescription(e.target.value)}/></FormField>
            {formType==="event"?<EventFields now={now} draft={{...eventDraft,name,description,type:activityType}} field={(k,v)=>setEventDraft(d=>({...d,[k]:v}))} commonFields={false}/>:<>
            {(formType === "competition" || teamCompetition) && <ChallengeGoalChoices activityType={activityType} value={kind}
              onChange={setKind} disabled={creating} />}
            {!teamCompetition && <FormField label={`${sharedGoal?"Společný cíl":"Cíl"} (${challengeUnit(challengeKindFor(activityType,sharedGoal?"sharedDistance":kind))})`}>
              <input className="professional-input" type="number" inputMode={!isStrengthActivity(activityType)&&(sharedGoal||kind==="distance")?"decimal":"numeric"} min={!isStrengthActivity(activityType) && (sharedGoal||kind==="distance")?"0.1":"1"} max="100000" step={!isStrengthActivity(activityType) && (sharedGoal||kind==="distance")?"0.1":"1"} placeholder={sharedGoal||kind==="distance"?"Např. 50":kind==="activities"?"Např. 10":"Např. 15"} value={goal} onChange={e=>setGoal(e.target.value)}/>
            </FormField>}
            <FormField label="Termín výzvy" group>
              <div className="challenge-dates">
              <FormField label="Začátek"><DateTimeField type="date" label="Začátek výzvy" min={today} max={lastStart} value={startDate} onChange={changeStart}/></FormField>
              <FormField label="Konec"><DateTimeField type="date" label="Konec výzvy" min={earliestEnd} value={endDate} onChange={setEndDate}/></FormField>
              </div>
            </FormField>
            </>}
            {formType!=="event"&&<CoverField draft={cover} busy={creating}/>}
            {teamCompetition && <div className={styles.teamEnrollment}>
              {teamsError ? <div role="alert"><p>Členství v týmu se nepodařilo načíst.</p><button type="button" className="run-secondary-button" onClick={()=>setTeamAttempt(v=>v+1)}>Zkusit znovu</button></div> :
                !memberTeams ? <p role="status">Načítám tým…</p> :
                memberTeams.length === 0 ? <p>Nejdřív se přidej k týmu v sekci Týmy.</p> :
                memberTeams.length > 1 ? <p>V sekci Týmy si nejdřív ponech jeden tým.</p> :
                <p>Vytvořením přihlásíš celý tým <strong>{memberTeams[0].name}</strong>.</p>}
            </div>}
            <div className="professional-form-actions">
            <button type="button" className="run-primary-button" disabled={creating||eventBusy||!name.trim()||(formType==="event"?!validEvent:!validChallenge)} onClick={()=>formType==="event"?void eventAction({...eventDraft,name,description,type:activityType,distance:isStrengthActivity(activityType)?"":eventDraft.distance,pace:eventPace??"",startsAt:Date.parse(eventDraft.when),endsAt:Date.parse(eventDraft.until),action:"create"},true):void create()}><Plus size={18}/>{creating||eventBusy?"Ukládám…":entryTypes[formType].submit}</button>
            </div>
        </EntryFormPanel>}
      <div className={`teams-tabs ${styles.stateTabs}`} role="group" aria-label="Stav výzvy nebo aktivity"><button aria-pressed={filter==="current"} onClick={()=>{setFailedKey(null);setFilter("current");}}>Aktuální</button><button aria-pressed={filter==="planned"} onClick={()=>{setFailedKey(null);setFilter("planned");}}>Plánované</button><button aria-pressed={filter==="completed"} onClick={()=>{setFailedKey(null);setFilter("completed");}}>Dokončené</button></div>
      {filter!=="current"&&<div className="challenge-month"><button type="button" disabled={!selectableMonth(month.getFullYear(),month.getMonth()-1)} onClick={()=>shift(-1)} aria-label="Předchozí měsíc"><ChevronLeft/></button><MonthYearHeading month={month} onSelect={setMonth}/><button type="button" disabled={!selectableMonth(month.getFullYear(),month.getMonth()+1)} onClick={()=>shift(1)} aria-label="Další měsíc"><ChevronRight/></button></div>}
      <section aria-label="Výzvy a společné aktivity" aria-busy={(!list&&failedKey!==listKey)||eventsLoading}>
        {failedKey===listKey&&<div className="tile teams-empty" role="alert"><strong>Výzvy se nepodařilo načíst.</strong><button className="run-secondary-button" onClick={()=>setFailedKey(null)}>Zkusit znovu</button></div>}
        {eventsError&&<div className="tile teams-empty" role="alert"><strong>Akce se nepodařilo načíst.</strong><button type="button" className="run-secondary-button" onClick={()=>setEventAttempt(v=>v+1)}>Zkusit znovu</button></div>}
        {(!list&&failedKey!==listKey||eventsLoading)&&<LoadingSkeleton count={2}/>}
        <div className="teams-grid" onClickCapture={event=>{const target=event.target;if(uid&&target instanceof Element&&target.closest("a.record-detail-link"))rememberListReturn("challenges",uid,{filter,month:key});}}>{entries.map(entry=>entry.kind==="challenge"?<ChallengeSummaryCard key={"challenge-"+entry.id} challenge={entry.challenge} joined={!!list?.joinedIds.includes(entry.id)} personalResult={list?.myResults?.[entry.id]}/>:uid&&<EventCard now={now} key={"event-"+entry.id} e={entry.event} uid={uid} history={filter==="completed"}/>)}</div>
        {list&&!eventsLoading&&!eventsError&&!entries.length&&<div className="tile teams-empty teams-empty--inline"><Target size={30} aria-hidden="true"/><strong>{filter==="current"?"Zatím žádné aktuální výzvy ani společné aktivity.":filter==="planned"?"V tomto měsíci nejsou žádné plánované výzvy ani společné aktivity.":"V tomto měsíci nejsou žádné dokončené výzvy ani společné aktivity."}</strong></div>}
      </section>
    </main>
  </>;
}

