"use client";

import { useEffect, useRef, useState } from "react";
import { Gauge } from "lucide-react";
import { auth } from "../lib/firebase";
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
  return <div className="admin-usage-meter">
    <div><strong>{title}</strong><span>{format.format(used)} / {format.format(limit)} · {format.format(fraction * 100)} %</span></div>
    <progress aria-label={title} value={Math.min(used, limit)} max={limit} />
    {fraction >= .9 ? <small>Kritická hranice</small> : fraction >= .7 ? <small>Blízko limitu</small> : null}
  </div>;
}

export default function AdminUsage() {
  const [data, setData] = useState<ServiceUsage | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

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
      const next: ServiceUsage = await response.json();
      if (auth.currentUser?.uid === user.uid) setData(next);
    } catch {
      if (auth.currentUser?.uid === user.uid) setError("Spotřebu se nepodařilo načíst.");
    } finally {
      requestInFlight.current=false;
      setBusy(false);
    }
  }

  useEffect(()=>{void fetchUsage();},[]);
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
      <section>
        <h3>Vercel a přihlášení</h3>
        <p><a href="https://vercel.com/radeks-projects-ddd77e55/~/usage" target="_blank" rel="noreferrer">Spotřeba Vercelu</a></p>
        <p><a href={firebase + "/authentication/users"} target="_blank" rel="noreferrer">Firebase Authentication</a></p>
      </section>
    </div>
  </details>;
}
