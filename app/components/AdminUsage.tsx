"use client";

import { useEffect, useRef, useState } from "react";
import { Gauge, ChevronDown, RefreshCw, Bell, AlertCircle, Database, Cloud, ExternalLink, Smartphone, Mail } from "lucide-react";
import { auth } from "../lib/firebase";
import {getAdminUsagePushStatus,registerAdminUsagePush,removeAdminUsagePush,testAdminUsagePush} from "../lib/pushNotifications";
type UsageView=ServiceUsage & {emailConfigured?:boolean;emailRecipient?:string|null;pushRegistered?:boolean;lastScheduledCheck?:string|null;lastPushAt?:string|null;lastEmailAt?:string|null};
import { FIRESTORE_LIMITS, type CloudinaryUsageMetrics, type ServiceUsage } from "../lib/serviceUsage";

const format = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 2 });
const formatBytes=(value:number)=>value>=1e9?format.format(value/1e9)+" GB":value>=1e6?format.format(value/1e6)+" MB":value>=1000?format.format(value/1000)+" kB":format.format(value)+" B";
const cloudinaryRows:{key:keyof CloudinaryUsageMetrics;title:string;format:(value:number)=>string}[]=[
  {key:"credits",title:"Celkem kreditů",format:value=>format.format(value)},
  {key:"storage",title:"Úložiště",format:formatBytes},
  {key:"bandwidth",title:"Přenos dat",format:formatBytes},
  {key:"transformations",title:"Transformace",format:value=>format.format(value)},
  {key:"resources",title:"Originální soubory",format:value=>format.format(value)},
  {key:"derivedResources",title:"Vytvořené varianty",format:value=>format.format(value)},
];
function CloudinaryBreakdown({usage}:{usage:NonNullable<ServiceUsage["cloudinary"]>}){
 const previous=usage.previous;
 return <>
  <small>Aktuální souhrn Cloudinary</small>
  <div className="admin-status-rows">{cloudinaryRows.map(row=>{
   const value=usage[row.key];
   return <div key={row.key}><span>{row.title}</span><strong>{typeof value==="number"?row.format(value):"—"}</strong></div>;
  })}</div>
  {previous&&Object.values(previous).some(value=>typeof value==="number")?<><small>Samostatný denní report · {new Date(previous.date+"T12:00:00Z").toLocaleDateString("cs-CZ")}</small>
   <div className="admin-status-rows">{cloudinaryRows.filter(row=>row.key!=="credits").map(row=>{
    const value=previous[row.key];return <div key={row.key}><span>{row.title}</span><strong>{typeof value==="number"?row.format(value):"—"}</strong></div>;
   })}</div>
   <small>Denní přenos a transformace nejsou srovnatelné s 30denním souhrnem; úložiště a počty souborů jsou stav z daného dne.</small>
  </>:<small>Denní report není dostupný.</small>}
  <small>Kredity zahrnují úložiště, přenos a transformace v průběžném 30denním období. Prohlížení fotografií může zvýšit spotřebu i bez nahrávání.</small>
 </>;
}
const firebase = "https://console.firebase.google.com/project/dolni-lhota-run";
const monitoringApi = "https://console.cloud.google.com/apis/library/monitoring.googleapis.com?project=dolni-lhota-run";
const monitoringStatus = {
  api_disabled: "Cloud Monitoring API je pro projekt vypnuté.",
  permissions: "Cloud Monitoring zamítl přístup serverového účtu.",
  token: "Cloud Monitoring nepřijal přístupový token serverového účtu.",
  query: "Cloud Monitoring odmítl dotaz na metriky Firestore.",
  unavailable: "Cloud Monitoring teď nevrátil údaje.",
} as const;

function Meter({ title, used, limit }: { title: string; used: number | null; limit: number }) {
  if (used === null || !Number.isFinite(used) || !Number.isFinite(limit) || limit<=0) return <div className="admin-usage-meter admin-usage-unavailable"><div><strong>{title}</strong><small><AlertCircle size={14} aria-hidden="true"/> Údaje nedostupné</small></div></div>;
  const fraction = used / limit;
  const tone = fraction >= .95 ? "#dc4141" : fraction >= .85 ? "#dc9a25" : fraction >= .7 ? "#c2a126" : "#279967";
  return <div className="admin-usage-meter">
    <div><strong>{title}</strong><strong style={{color:tone}}>{format.format(fraction*100)} %</strong></div>
    <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(fraction*100))} aria-valuetext={format.format(fraction*100)+" %"} style={{height:9,borderRadius:8,background:"var(--ui-bg-soft)",border:"1px solid var(--ui-border)",overflow:"hidden"}}><div style={{height:"100%",width:Math.max(0,Math.min(100,fraction*100))+"%",background:tone,borderRadius:8}}/></div>
    {fraction >= .95 ? <small>Kritická hranice</small> : fraction >= .85 ? <small>Zvýšené riziko</small> : fraction >= .7 ? <small>Včasné upozornění</small> : <small>V normě · zbývá {format.format(Math.max(0,limit-used))}</small>}
    <small className="admin-meter-amount">{format.format(used)} / {format.format(limit)}</small>
  </div>;
}

export default function AdminUsage({showNotifications=true}:{showNotifications?:boolean}) {
  const [data, setData] = useState<UsageView | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [push,setPush]=useState<{enabled:boolean;ready:boolean}|null>(null);
  const [pushBusy,setPushBusy]=useState(false);
  const [pushMessage,setPushMessage]=useState("");
  async function refreshPush(){try{setPush(await getAdminUsagePushStatus());}catch{setPush(null);}}
  async function togglePush(){
    setPushBusy(true);setPushMessage("");
    try{if(push?.enabled)await removeAdminUsagePush();else await registerAdminUsagePush();await refreshPush();}
    catch(e){setPushMessage(e instanceof Error?e.message:"Nastavení se nepodařilo změnit.");}
    finally{setPushBusy(false);}
  }
  async function sendTest(){setPushBusy(true);setPushMessage("");try{await testAdminUsagePush();setPushMessage("Test odeslán. Zkontroluj oznámení v telefonu.");}catch(e){setPushMessage(e instanceof Error?e.message:"Test se nezdařil.");}finally{setPushBusy(false);}}
  const [emailBusy,setEmailBusy]=useState(false);
  const [emailMessage,setEmailMessage]=useState("");
  async function sendEmailTest(){
    const user=auth.currentUser;if(!user||emailBusy)return;
    setEmailBusy(true);setEmailMessage("");
    try{
      const response=await fetch("/api/admin/usage",{method:"POST",headers:{Authorization:`Bearer ${await user.getIdToken()}`},cache:"no-store"});
      const result=await response.json();
      if(!response.ok)throw new Error(result.error||"Test se nezdařil.");
      if(auth.currentUser?.uid!==user.uid)return;
      // The successful server response confirms the current configuration,
      // even if the previous status belonged to an older deployment.
      if(result.emailConfigured===true)setData(previous=>previous?{...previous,emailConfigured:true,emailRecipient:result.emailRecipient??previous.emailRecipient}:previous);
      setEmailMessage("Test odeslán. Zkontroluj doručenou poštu.");
      void fetchUsage();
    }catch(error){setEmailMessage(error instanceof Error?error.message:"Test se nezdařil.");}
    finally{setEmailBusy(false);}
  }
  const requestInFlight=useRef(false);
  async function fetchUsage() {
    const user = auth.currentUser;
    if (!user || requestInFlight.current) return;
    requestInFlight.current=true;
    setBusy(true);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/admin/usage", {
        headers: { Authorization: `Bearer ${token}` }, cache: "no-store",
      });
      if (!response.ok) throw new Error("Usage unavailable");
      const next: UsageView = await response.json();
      if (auth.currentUser?.uid === user.uid) setData(next);
    } catch {
      if (auth.currentUser?.uid === user.uid) setError("Spotřebu se nepodařilo načíst.");
    } finally {
      requestInFlight.current=false;
      setBusy(false);
    }
  }

  // This component stays mounted when switching between Overview and Services.
  // Refresh the server configuration when entering either section.
  // eslint-disable-next-line react-hooks/set-state-in-effect -- Refresh external service usage and push configuration when the admin section changes.
  useEffect(()=>{void fetchUsage();void refreshPush();},[showNotifications]);
  const ratios=data?[...(data.firestore?[[data.firestore.reads,FIRESTORE_LIMITS.reads],[data.firestore.writes,FIRESTORE_LIMITS.writes],[data.firestore.deletes,FIRESTORE_LIMITS.deletes]]:[]),...(data.cloudinary?[[data.cloudinary.credits,data.cloudinary.limit]]:[])]:[];
  const valid=ratios.filter(([used,max])=>typeof used==="number"&&typeof max==="number"&&max>0).map(([used,max])=>Number(used)/Number(max));
  const peak=Math.max(0,...valid), incomplete=!!error||!data||!!data.firestoreIssue||valid.length<4;
  const status=busy?"Načítám…":peak>=.95?"Kritická spotřeba":peak>=.85?"Zvýšené riziko":peak>=.7?"Blíží se limit":incomplete?"Neúplné údaje":"V normě";
  const tone=peak>=.95?"danger":peak>=.7||incomplete?"warning":"success";
  const timestamp=(value?:string|null)=>value?new Date(value).toLocaleString("cs-CZ"):"Dosud nepotvrzeno";
  return <>
    <section className="tile admin-usage admin-panel" aria-busy={busy}>
      <div className="admin-section-heading"><Gauge size={21}/><div><h2>Spotřeba služeb</h2><span className={`admin-health ${tone}`}>{status}</span></div><button type="button" className="ui-icon-button" aria-label="Obnovit spotřebu" title="Obnovit spotřebu" disabled={busy} onClick={()=>void fetchUsage()}><RefreshCw size={18}/></button></div>
      {error&&<p role="status" className="admin-inline-warning"><AlertCircle size={16}/>{error}</p>}
      <div className="admin-service-overview">
        <div className="admin-service"><h3><Database size={16}/>Firestore</h3>{data?.firestore?<><Meter title="Čtení" used={data.firestore.reads} limit={FIRESTORE_LIMITS.reads}/><Meter title="Zápisy" used={data.firestore.writes} limit={FIRESTORE_LIMITS.writes}/><Meter title="Mazání" used={data.firestore.deletes} limit={FIRESTORE_LIMITS.deletes}/></>:<p className="admin-inline-warning"><AlertCircle size={16}/>{busy?"Načítám…":"Údaje nedostupné"}</p>}</div>
        <div className="admin-service"><h3><Cloud size={16}/>Cloudinary</h3><Meter title="Kredity" used={data?.cloudinary?.credits??null} limit={data?.cloudinary?.limit??0}/></div>
      </div>
      <details className="admin-disclosure"><summary>Podrobnosti spotřeby <ChevronDown size={16}/></summary><div className="admin-detail-content">
        {data&&<small>Načteno {timestamp(data.checkedAt)}</small>}
        {data?.firestore&&<small>Firestore od {timestamp(data.firestore.since)}. Metriky mohou mít zpoždění.</small>}
        {data?.firestoreIssue&&<p className="admin-inline-warning"><AlertCircle size={16}/>{monitoringStatus[data.firestoreIssue]}</p>}
        {data?.firestoreIssue==="api_disabled"&&<a href={monitoringApi} target="_blank" rel="noreferrer">Otevřít Cloud Monitoring API</a>}
        {data?.cloudinary&&<CloudinaryBreakdown usage={data.cloudinary}/>}
        <a href={firebase+"/firestore/usage"} target="_blank" rel="noreferrer">Spotřeba Firebase <ExternalLink size={14}/></a>
        <a href="https://console.cloudinary.com/" target="_blank" rel="noreferrer">Spotřeba Cloudinary <ExternalLink size={14}/></a>
        <a href="https://vercel.com/radeks-projects-ddd77e55/~/usage" target="_blank" rel="noreferrer">Spotřeba Vercelu <ExternalLink size={14}/></a>
        <a href={firebase+"/authentication/users"} target="_blank" rel="noreferrer">Firebase Authentication <ExternalLink size={14}/></a>
        <small>Vercel a přihlášení nejsou zahrnuty do vlastního monitoringu limitů.</small>
      </div></details>
    </section>
    {showNotifications&&<section className="tile admin-panel"><div className="admin-section-heading"><Bell size={21}/><div><h2>Automatická upozornění</h2><span>Kontrola jednou denně · 70 / 85 / 95 %</span></div></div>
      <div className="admin-notification-channel">
        <div className="admin-notification-channel-heading"><Smartphone size={18} aria-hidden="true"/><h3>Oznámení v telefonu</h3><strong>{push?.enabled?"Zapnuto":push?.ready?"Vypnuto":push?"Nedostupné":"Neověřeno"}</strong></div>
        <div className="admin-panel-actions"><button type="button" className="run-primary-button" disabled={pushBusy||!push?.ready} onClick={()=>void togglePush()}>{pushBusy?"Chvíli strpení…":push?.enabled?"Vypnout":"Zapnout"}</button>{push?.enabled&&<button type="button" className="run-secondary-button" disabled={pushBusy} onClick={()=>void sendTest()}>Otestovat oznámení</button>}</div>
        {pushMessage&&<p role="status" className="admin-notification-feedback">{pushMessage}</p>}
      </div>
      <div className="admin-notification-channel">
        <div className="admin-notification-channel-heading"><Mail size={18} aria-hidden="true"/><h3>E-mailová upozornění</h3><strong>{busy?"Ověřuji…":error?"Neověřeno":data?.emailConfigured===true?"Zapnuto":data?.emailConfigured===false?"Nenastaveno":"Neověřeno"}</strong></div>
        {data?.emailConfigured===true&&<><small className="admin-notification-recipient">{data.emailRecipient}</small><div className="admin-panel-actions"><button type="button" className="run-secondary-button" disabled={emailBusy} onClick={()=>void sendEmailTest()}>{emailBusy?"Odesílám…":"Otestovat e-mail"}</button></div></>}
        {emailMessage&&<p role="status" className="admin-notification-feedback">{emailMessage}</p>}
      </div>
      <div className="admin-status-rows"><div><span>Poslední kontrola</span><strong>{timestamp(data?.lastScheduledCheck)}</strong></div></div>
      <details className="admin-disclosure"><summary>Historie a pravidla <ChevronDown size={16}/></summary><div className="admin-detail-content"><div className="admin-status-rows"><div><span>Poslední oznámení do telefonu</span><strong>{timestamp(data?.lastPushAt)}</strong></div><div><span>Poslední e-mail</span><strong>{timestamp(data?.lastEmailAt)}</strong></div></div><small>Při zvýšené spotřebě nebo nedostupnosti metrik nejvýše jedno upozornění denně pro stejný stav. Denní kontrola nezachytí každou krátkodobou špičku.</small></div></details>
    </section>}
  </>;
}

