"use client";

import { useEffect, useRef, useState } from "react";
import { Gauge } from "lucide-react";
import { auth } from "../lib/firebase";
import {getAdminUsagePushStatus,registerAdminUsagePush,removeAdminUsagePush,testAdminUsagePush} from "../lib/pushNotifications";
type UsageView=ServiceUsage & {emailConfigured?:boolean;pushRegistered?:boolean;lastScheduledCheck?:string|null;lastPushAt?:string|null;lastEmailAt?:string|null};
import { FIRESTORE_LIMITS, type ServiceUsage } from "../lib/serviceUsage";

const format = new Intl.NumberFormat("cs-CZ", { maximumFractionDigits: 2 });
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
  if (used === null) return <p>{title} · údaj není dostupný</p>;
  const fraction = used / limit;
  const tone = fraction >= .95 ? "#dc4141" : fraction >= .85 ? "#dc9a25" : fraction >= .7 ? "#c2a126" : "#279967";
  return <div className="admin-usage-meter">
    <div><strong>{title}</strong><span>{format.format(used)} / {format.format(limit)} · {format.format(fraction * 100)} %</span></div>
    <div role="progressbar" aria-label={title} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.round(fraction*100))} aria-valuetext={format.format(fraction*100)+" %"} style={{height:9,borderRadius:8,background:"var(--ui-bg-soft)",border:"1px solid var(--ui-border)",overflow:"hidden"}}><div style={{height:"100%",width:Math.max(0,Math.min(100,fraction*100))+"%",background:tone,borderRadius:8}}/></div>
    {fraction >= .95 ? <small>Kritická hranice</small> : fraction >= .85 ? <small>Zvýšené riziko</small> : fraction >= .7 ? <small>Včasné upozornění</small> : <small>V normě · zbývá {format.format(Math.max(0,limit-used))}</small>}
  </div>;
}

export default function AdminUsage() {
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
  async function sendTest(){setPushBusy(true);setPushMessage("");try{await testAdminUsagePush();setPushMessage("Push služba přijala test. Ověř oznámení na svém zařízení.");}catch(e){setPushMessage(e instanceof Error?e.message:"Test se nezdařil.");}finally{setPushBusy(false);}}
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

  useEffect(()=>{void fetchUsage();void refreshPush();},[]);
  const ratios=data?[...(data.firestore?[["Čtení",data.firestore.reads,FIRESTORE_LIMITS.reads],["Zápisy",data.firestore.writes,FIRESTORE_LIMITS.writes],["Smazání",data.firestore.deletes,FIRESTORE_LIMITS.deletes]]:[]),...(data.cloudinary?[["Cloudinary",data.cloudinary.credits,data.cloudinary.limit]]:[])]:[];
  const warnings=ratios.filter(([,used,max])=>typeof used==="number"&&typeof max==="number"&&used/max>=.7).map(([name,used,max])=>`${name} ${Math.round(Number(used)/Number(max)*100)} %`);
  return <details className="tile admin-usage" onToggle={event => {
    if (event.currentTarget.open && !data && !error) void fetchUsage();
  }}>
    <summary><Gauge size={20} aria-hidden="true" /> <span>Spotřeba služeb <small className="admin-attention-note">{busy?"Ověřuji…":error||((data?.firestoreIssue||data&&!data.cloudinary)?"Neúplné údaje":warnings.length?warnings.join(" · "):data?"Pod sledovanými limity":"")}</small></span></summary>
    <div className="admin-usage-body" aria-busy={busy}>
      <div className="admin-usage-actions">
        {data && <small>Načteno {new Date(data.checkedAt).toLocaleString("cs-CZ")}</small>}
        <button type="button" className="run-secondary-button" disabled={busy} onClick={() => void fetchUsage()}>{busy ? "Načítám…" : "Obnovit údaje"}</button>
      </div>
      {error && <p role="status">{error}</p>}
      <section>
        <h3>Firestore</h3>
        {data?.firestore ? <>
          <small>Od {new Date(data.firestore.since).toLocaleString("cs-CZ")} · Metriky se mohou zpozdit a lišit od účtované spotřeby.</small>
          <Meter title="Čtení" used={data.firestore.reads} limit={FIRESTORE_LIMITS.reads} />
          <Meter title="Zápisy" used={data.firestore.writes} limit={FIRESTORE_LIMITS.writes} />
          <Meter title="Smazání" used={data.firestore.deletes} limit={FIRESTORE_LIMITS.deletes} />
        </> : data && !data.firestoreIssue && <p>Údaje se nepodařilo načíst.</p>}
        {data?.firestoreIssue && <p>{monitoringStatus[data.firestoreIssue]}</p>}
        {data?.firestoreIssue === "api_disabled" && <p><a href={monitoringApi} target="_blank" rel="noreferrer">Otevřít Cloud Monitoring API</a></p>}
        <a href={firebase + "/firestore/usage"} target="_blank" rel="noreferrer">Otevřít spotřebu ve Firebase</a>
      </section>
      <section>
        <h3>Cloudinary</h3>
        {data?.cloudinary ? <>
          <Meter title="Kredity" used={data.cloudinary.credits} limit={data.cloudinary.limit} />
          {data.cloudinary.storage !== null && <p>Úložiště {format.format(data.cloudinary.storage / 1e9)} GB</p>}
          {data.cloudinary.bandwidth !== null && <p>Přenos {format.format(data.cloudinary.bandwidth / 1e9)} GB</p>}
        </> : data && <p>Údaje se nepodařilo načíst. Celkovou spotřebu najdeš v účtu.</p>}
        <a href="https://console.cloudinary.com/" target="_blank" rel="noreferrer">Otevřít Cloudinary</a>
      </section>
      <section><h3>Automatická upozornění</h3><p>Kontrola serverem jednou denně. Hranice 70 %, 85 % a 95 %. Při zvýšené spotřebě nebo nedostupných metrikách nejvýše jedno upozornění denně pro stejný stav.</p><p role="status">{data?.emailConfigured?"E-mail je nakonfigurován; doručení zatím nemusí být ověřeno.":data?"E-mail není nakonfigurován.":"Stav e-mailu se načítá."}</p><p>Poslední automatická kontrola: {data?.lastScheduledCheck?new Date(data.lastScheduledCheck).toLocaleString("cs-CZ"):"Dosud nepotvrzena"}</p><p>Poslední odeslané push upozornění: {data?.lastPushAt?new Date(data.lastPushAt).toLocaleString("cs-CZ"):"Dosud nepotvrzeno"}</p><p>Poslední e-mail: {data?.lastEmailAt?new Date(data.lastEmailAt).toLocaleString("cs-CZ"):"Dosud nepotvrzen"}</p><p>Push na tomto zařízení: {push?.enabled?"Zapnuto":push?.ready?"Vypnuto":push?"Nedostupné":"Stav neověřen"}</p><button type="button" className="run-secondary-button" disabled={pushBusy||!push?.ready} onClick={()=>void togglePush()}>{pushBusy?"Ukládám…":push?.enabled?"Vypnout upozornění na tomto zařízení":"Povolit upozornění na limity"}</button>{push?.enabled&&<button type="button" className="run-secondary-button" disabled={pushBusy} onClick={()=>void sendTest()}>Odeslat zkušební upozornění</button>}{pushMessage&&<p role="status">{pushMessage}</p>}<small>Denní kontrola nezachytí každou krátkodobou špičku.</small></section>
      <section>
        <h3>Vercel a přihlášení</h3>
        <p>Tyto služby nejsou zahrnuty do vlastního e-mailového monitoringu.</p>
        <p><a href="https://vercel.com/radeks-projects-ddd77e55/~/usage" target="_blank" rel="noreferrer">Spotřeba Vercelu</a></p>
        <p><a href={firebase + "/authentication/users"} target="_blank" rel="noreferrer">Firebase Authentication</a></p>
      </section>
    </div>
  </details>;
}
