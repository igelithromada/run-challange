"use client";
import {useEffect,useState} from "react";
import {useParams,useRouter} from "next/navigation";
import {onAuthStateChanged} from "firebase/auth";
import {ArrowLeft,Save,LogOut} from "lucide-react";
import {auth} from "../../../lib/firebase";
import Navbar from "../../../components/Navbar";
import Sidebar from "../../../components/Sidebar";
import LoadingSkeleton from "../../../components/LoadingSkeleton";
import EntryFormPanel from "../../../components/EntryFormPanel";
import PeopleList from "../../../components/PeopleList";
import {EventCard,EventFields,emptyEvent,localTime,type EventItem} from "../../../components/CommunityEvents";
import {getPublicProfiles} from "../../../lib/services/publicProfiles";
import {showAppToast} from "../../../components/AppToast";
import {isStrengthActivity} from "../../../lib/activity";
import type {PublicProfileData} from "../../../types";

export default function EventDetailPage(){
 const router=useRouter(),params=useParams<{id:string}>(),id=String(params.id||"");
 const [uid,setUid]=useState(""),[menu,setMenu]=useState(false),[item,setItem]=useState<EventItem|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(false),[busy,setBusy]=useState(false),[editing,setEditing]=useState(false),[draft,setDraft]=useState(emptyEvent),[reload,setReload]=useState(0),[now,setNow]=useState(Date.now),[profiles,setProfiles]=useState<Record<string,PublicProfileData>>({}),[rosterLimit,setRosterLimit]=useState(10);
 useEffect(()=>onAuthStateChanged(auth,u=>{setUid(u?.uid||"");if(!u)router.push("/login");}),[router]);
 useEffect(()=>{const t=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(t);},[]);
 async function request(body?:object,signal?:AbortSignal){
  const u=auth.currentUser;if(!u||u.uid!==uid)throw new Error("Nejsi přihlášen.");
  const token=await u.getIdToken();
  const response=await fetch("/api/community-events"+(body?"":"?id="+encodeURIComponent(id)),{method:body?"POST":"GET",cache:"no-store",signal,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},...(body?{body:JSON.stringify({id,...body})}:{})});
  const data=await response.json();if(!response.ok)throw new Error(data.error||"Operaci se nepodařilo dokončit.");return data;
 }
 useEffect(()=>{
  if(!uid||!id)return;
  const controller=new AbortController();
  setLoading(true);setError(false);setItem(null);setEditing(false);
  void request(undefined,controller.signal).then(data=>{if(!controller.signal.aborted)setItem(data.item);}).catch(()=>{if(!controller.signal.aborted)setError(true);}).finally(()=>{if(!controller.signal.aborted)setLoading(false);});
  return()=>controller.abort();
 },[uid,id,reload]);
 const memberIds=Object.keys(item?.members||{});
 useEffect(()=>{
  let active=true;const ids=Object.keys(item?.members||{}).slice(0,rosterLimit);
  if(ids.length)void getPublicProfiles(ids).then(p=>{if(active)setProfiles(p);}).catch(()=>{});
  return()=>{active=false;};
 },[item,rosterLimit]);
 const finished=!!item&&item.startsAt<=now,owner=item?.owner===uid,joined=!!item?.members[uid];
 const valid=draft.name.trim()&&draft.place.trim()&&Date.parse(draft.when)>now&&Date.parse(draft.when)<=now+90*86400000;
 const action=async(body:object,remove=false)=>{
  if(busy||finished)return;setBusy(true);
  try{await request(body);showAppToast(remove?"Akce byla zrušena.":"Uloženo.","success");if(remove)router.push("/challenges");else{setEditing(false);setReload(v=>v+1);}}
  catch(e){showAppToast(e instanceof Error?e.message:"Operaci se nepodařilo dokončit.","error");}finally{setBusy(false);}
 };
 return <><Navbar title="Společná aktivita" onMenuClick={()=>setMenu(true)} onHomeClick={()=>router.push("/")}/><Sidebar visible={menu} onClose={()=>setMenu(false)}/>
 <main className="container challenge-detail-page"><button className="back-button" onClick={()=>router.push("/challenges")}><ArrowLeft size={18}/> Zpět na výzvy a akce</button>
 {loading?<LoadingSkeleton count={3}/>:error||!item?<div className="tile teams-empty"><strong>{error?"Aktivitu se nepodařilo načíst.":"Aktivita nebyla nalezena."}</strong>{error&&<button className="run-secondary-button" onClick={()=>setReload(v=>v+1)}>Zkusit znovu</button>}</div>:<>
 <EventCard e={item} uid={uid} history={finished} detail/>
 {owner&&!finished&&<section className="tile challenge-edit-card">{editing?<EntryFormPanel title="Upravit aktivitu" busy={busy} onClose={()=>setEditing(false)}><EventFields draft={draft} field={(k,v)=>setDraft(d=>({...d,[k]:v}))}/><button className="run-primary-button" disabled={busy||!valid} onClick={()=>void action({...draft,distance:isStrengthActivity(draft.type)?"":draft.distance,pace:isStrengthActivity(draft.type)?"":draft.pace,startsAt:Date.parse(draft.when),action:"edit"})}><Save size={17}/> Uložit změny</button></EntryFormPanel>:<button className="run-secondary-button" onClick={()=>{setDraft({name:item.name,description:item.description,place:item.place,type:item.type,when:localTime(item.startsAt),distance:item.distance,pace:item.pace});setEditing(true);}}><Save size={17}/> Upravit aktivitu</button>}</section>}
 {!finished&&<section className="tile challenge-action-row">{owner?<button className="run-danger-button" disabled={busy} onClick={()=>{if(confirm("Opravdu chceš zrušit společnou aktivitu?"))void action({action:"cancel"},true);}}>Zrušit akci</button>:<button className="run-primary-button" disabled={busy} onClick={()=>void action({action:joined?"leave":"join"})}>{joined?<><LogOut size={17}/> Odhlásit se</>:"Přidat se k aktivitě"}</button>}</section>}
 <PeopleList id="ucastnici" title="Účastníci" people={memberIds.slice(0,rosterLimit).map(id=>({...profiles[id],id,nickname:profiles[id]?.nickname||item.members[id]}))} empty="Aktivita zatím nemá účastníky.">{memberIds.length>rosterLimit&&<button className="run-secondary-button people-list-action" onClick={()=>setRosterLimit(v=>v+10)}>Zobrazit další účastníky</button>}</PeopleList>
 </>}
 </main></>;
}
