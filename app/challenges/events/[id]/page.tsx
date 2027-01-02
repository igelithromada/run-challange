"use client";
import BackButton from "../../../components/BackButton";
import {useCallback,useEffect,useState} from "react";
import {useParams,useRouter} from "next/navigation";
import {onAuthStateChanged} from "firebase/auth";
import {Save,LogOut,Users,UserCheck,Activity,Pencil} from "lucide-react";
import {auth} from "../../../lib/firebase";
import Navbar from "../../../components/Navbar";
import Sidebar from "../../../components/Sidebar";
import LoadingSkeleton from "../../../components/LoadingSkeleton";
import EntryFormPanel from "../../../components/EntryFormPanel";
import Metric from "../../../components/Metric";
import {RecordMetrics} from "../../../components/RecordCard";
import {formatMetricNumber,formatCompactActivityTime,activityRateMetric,paceFromDistance} from "../../../lib/activityMetrics";
import {eventPaceInput,eventPaceForStorage} from "../../../lib/eventPace";
import PeopleList from "../../../components/PeopleList";
import {EventCard,EventFields,emptyEvent,localTime,eventEnd,validEventWindow,type EventItem} from "../../../components/CommunityEvents";
import {getPublicProfiles} from "../../../lib/services/publicProfiles";
import {requestConfirmation} from "../../../components/AppConfirmation";
import {showAppToast} from "../../../components/AppToast";
import {isStrengthActivity} from "../../../lib/activity";
import type {PublicProfileData} from "../../../types";

export default function EventDetailPage(){
 const router=useRouter(),params=useParams<{id:string}>(),id=String(params.id||"");
 const [uid,setUid]=useState(""),[menu,setMenu]=useState(false),[item,setItem]=useState<EventItem|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[draft,setDraft]=useState(emptyEvent),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now),[profiles,setProfiles]=useState<Record<string,PublicProfileData>>({}),[rosterLimit,setRosterLimit]=useState(10);
 useEffect(()=>onAuthStateChanged(auth,u=>{setUid(u?.uid||"");if(!u)router.push("/login");}),[router]);
 const startsAt=item?.startsAt, endsAt=item?eventEnd(item):undefined;
 useEffect(()=>{
  let timer:ReturnType<typeof setTimeout>|undefined;
  const sync=()=>{if(timer!==undefined)clearTimeout(timer);if(document.hidden)return;const current=Date.now();setNow(current);
    const nextBoundary=[startsAt,endsAt].filter((value):value is number=>typeof value==="number"&&value>current).sort((a,b)=>a-b)[0];
    timer=setTimeout(sync,Math.min(60000,nextBoundary?nextBoundary-current:60000));
  };
  sync();document.addEventListener("visibilitychange",sync);
  return()=>{if(timer!==undefined)clearTimeout(timer);document.removeEventListener("visibilitychange",sync);};
 },[startsAt,endsAt]);
 const request=useCallback(async (body?:object,signal?:AbortSignal)=>{
  const u=auth.currentUser;if(!u||u.uid!==uid)throw new Error("Nejsi přihlášen.");
  const token=await u.getIdToken();
  const response=await fetch("/api/community-events"+(body?"":"?id="+encodeURIComponent(id)),{method:body?"POST":"GET",cache:"no-store",signal,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify({id,...body})}:{})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Operaci se nepodařilo dokončit.");return data;
 },[uid,id]);
  const requestScopeKey = JSON.stringify([uid,id,reload]);
  const [requestScope, setRequestScope] = useState(requestScopeKey);
  if (requestScope !== requestScopeKey) {
    setRequestScope(requestScopeKey);
  setLoading(true);setError(false);setItem(null);setEditing(false);
  }
 useEffect(()=>{
  if(!uid||!id)return;
  const controller=new AbortController();
  void request(undefined,controller.signal).then(data=>{if(!controller.signal.aborted)setItem(data.item);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  const timer=setInterval(()=>{if(!document.hidden)void request(undefined,controller.signal).then(data=>{if(!controller.signal.aborted)setItem(data.item);}).catch(()=>{});},60000);
  return()=>{controller.abort();clearInterval(timer);};
 },[uid,id,reload,request]);
 const memberIds=Object.keys(item?.members||{});
 const rosterKey=JSON.stringify(memberIds.slice(0,rosterLimit));
 useEffect(()=>{
  let active=true;const ids=JSON.parse(rosterKey) as string[];
  if(ids.length)void getPublicProfiles(ids).then(p=>{if(active)setProfiles(p);}).catch(()=>{});
  return()=>{active=false;};
 },[rosterKey]);
 const started=!!item&&item.startsAt<=now,finished=!!item&&eventEnd(item)<=now,owner=item?.owner===uid,joined=!!item?.members[uid];
 const eventPace=eventPaceForStorage(draft.type,draft.pace,item??undefined);
 const resultAmount=Object.values(item?.results||{}).reduce((s,r)=>s+r.amount,0);
 const resultMinutes=Object.values(item?.results||{}).reduce((s,r)=>s+r.minutes,0);
 const valid=eventPace!==null&&validEventWindow(draft)&&draft.name.trim()&&draft.place.trim()&&Date.parse(draft.when)>now&&Date.parse(draft.when)<=now+90*86400000;
 const action=async(body:object,remove=false)=>{
  if(busy||started)return;setBusy(true);
  try{await request(body);showAppToast(remove?"Akce byla zrušena.":"Uloženo.","success");if(remove)router.push("/challenges");else{setEditing(false);setReload(v=>v+1);}}
  catch(e){showAppToast(e instanceof Error?e.message:"Operaci se nepodařilo dokončit.","error");}finally{setBusy(false);}
 };
 return <><Navbar title="Společná aktivita" onMenuClick={()=>setMenu(true)} onHomeClick={()=>router.push("/app")}/><Sidebar visible={menu} onClose={()=>setMenu(false)}/>
 <main className="container challenge-detail-page"><BackButton onClick={()=>router.push("/challenges")}>Zpět na výzvy a akce</BackButton>
 {loading?<LoadingSkeleton count={3}/>:error||!item?<div className="tile teams-empty"><strong>{error?"Aktivitu se nepodařilo načíst.":"Aktivita nebyla nalezena."}</strong>{error&&<button className="run-secondary-button" onClick={()=>setReload(v=>v+1)}>Zkusit znovu</button>}</div>:<>
 <EventCard now={now} e={item} uid={uid} history={finished} detail/>
 {owner&&!started&&<section className="challenge-edit-card detail-edit-section"><button type="button" className="detail-quiet-action detail-edit-launch" aria-haspopup="dialog" aria-expanded={editing} disabled={busy} onClick={()=>{setDraft({name:item.name,description:item.description,place:item.place,type:item.type,when:localTime(item.startsAt),until:localTime(item.endsAt??item.startsAt+7200000),repetitions:item.repetitions||"",distance:item.distance,pace:eventPaceInput(item.type,item.pace||"")});setEditing(true);}}><Pencil size={17}/> Upravit aktivitu</button>{editing&&<EntryFormPanel title="Upravit aktivitu" busy={busy} onClose={()=>setEditing(false)}><EventFields now={now} draft={draft} original={item} field={(k,v)=>setDraft(d=>({...d,[k]:v}))}/><button className="run-primary-button" disabled={busy||!valid} onClick={()=>void action({...draft,distance:isStrengthActivity(draft.type)?"":draft.distance,pace:eventPace??"",startsAt:Date.parse(draft.when),endsAt:Date.parse(draft.until),action:"edit"})}><Save size={17}/> Uložit změny</button></EntryFormPanel>}</section>}
 {!started&&!owner&&!joined&&<section className="challenge-action-row"><button className="run-primary-button" disabled={busy} onClick={()=>void action({action:"join"})}>Přidat se k aktivitě</button></section>}
 <PeopleList id="ucastnici" title="Účastníci" people={memberIds.slice(0,rosterLimit).map(id=>({...profiles[id],id,nickname:profiles[id]?.nickname||item.members[id]}))} empty="Aktivita zatím nemá účastníky.">{memberIds.length>rosterLimit&&<button className="run-secondary-button people-list-action" onClick={()=>setRosterLimit(v=>v+10)}>Zobrazit další účastníky</button>}</PeopleList>
 {started&&item.endsAt&&<section className="tile challenge-results-section">
 <div className="challenge-results-header"><h2>Společný výsledek</h2></div>
 <RecordMetrics layout="summary"><Metric icon={<Users/>} tone="count" label="Přihlášení" value={memberIds.length}/><Metric icon={<UserCheck/>} tone="success" label="Se záznamem" value={Object.keys(item.results||{}).length}/><Metric icon={<Activity/>} tone="distance" label="Celkem" value={formatMetricNumber(resultAmount)} unit={isStrengthActivity(item.type)?"opakování":"km"}/><Metric tone="time" label="Celkový čas" value={formatCompactActivityTime(resultMinutes)}/>{!isStrengthActivity(item.type)&&resultAmount>0&&<Metric tone="pace" {...activityRateMetric(item.type,paceFromDistance(resultAmount,resultMinutes),"average")}/>}</RecordMetrics>
 <p>Výsledky se počítají z běžných záznamů účastníků podle času a druhu sportu. Záznam lze doplnit do 48 hodin po konci.</p>
 <ul className="challenge-result-list">{memberIds.map(id=><li key={id} className="challenge-result-entry"><header><strong>{id===uid?"Ty":item.members[id]}</strong><span>{item.results?.[id]?formatMetricNumber(item.results[id].amount)+" "+(isStrengthActivity(item.type)?"opakování":"km"):"Bez záznamu"}</span></header></li>)}</ul>
 </section>}
 {!started&&(owner||joined)&&<section className="detail-secondary-actions" aria-label="Správa účasti a aktivity">{owner?<button className="detail-quiet-action is-danger" disabled={busy} onClick={async()=>{if(await requestConfirmation("Společná aktivita bude zrušena pro všechny účastníky.","Zrušit akci",true))void action({action:"cancel"},true);}}>Zrušit akci</button>:<button className="detail-quiet-action" disabled={busy} onClick={()=>void action({action:"leave"})}><LogOut size={17}/> Odhlásit se z aktivity</button>}</section>}
 </>}
 </main></>;
}

