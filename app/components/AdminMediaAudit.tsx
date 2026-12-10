"use client";
import {useState,useRef,useEffect} from "react";
import {HardDrive} from "lucide-react";
import {auth} from "../lib/firebase";
import {RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
type Asset={publicId:string;bytes:number;createdAt:string;status:"referenced"|"review"|"recent_or_unknown"};
export default function AdminMediaAudit(){
 const [assets,setAssets]=useState<Asset[]>([]),[cursor,setCursor]=useState<string|null>(null),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 const scan=async(append:boolean)=>{
  if(request.current)return;
  const controller=new AbortController();request.current=controller;setBusy(true);setError("");
  try{
   const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
   const token=await user.getIdToken();
   const query=append&&cursor?"?cursor="+encodeURIComponent(cursor):"";
   const response=await fetch("/api/admin/media-audit"+query,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:controller.signal});
   const data=await response.json();
   if(!response.ok||!Array.isArray(data.assets))throw new Error(data.error||"Inventuru se nepodařilo načíst.");
   if(controller.signal.aborted||auth.currentUser?.uid!==user.uid)return;
   setAssets(previous=>[...new Map((append?[...previous,...data.assets]:data.assets).map((asset:Asset)=>[asset.publicId,asset])).values()] as Asset[]);
   setCursor(typeof data.nextCursor==="string"&&data.nextCursor!==cursor?data.nextCursor:null);setLoaded(true);
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Inventuru se nepodařilo načíst.");}
  finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
 };
 const review=assets.filter(a=>a.status==="review");
 const size=(n:number)=>new Intl.NumberFormat("cs-CZ",{maximumFractionDigits:2}).format(n/1048576)+" MB";
 return <section className="tile" aria-busy={busy}>
  <div className="admin-section-heading"><HardDrive size={21}/><div><h2>Kontrola obrázků</h2><span>Inventura úložiště Cloudinary bez mazání.</span></div></div>
  <p className="admin-muted">Pouze ruční kontrola. Nenalezený odkaz neznamená, že je soubor nepotřebný. Lokální koncepty a některé historické podkolekce nejsou zahrnuty.</p>
  <button type="button" className="run-secondary-button" disabled={busy} onClick={()=>void scan(false)}>{busy?"Kontroluji…":loaded?"Obnovit inventuru":"Spustit inventuru"}</button>
  {error&&<p role="alert" className="admin-muted">{error}</p>}
  {loaded&&<>
   <RecordMetrics><Metric label="Prověřeno" value={assets.length}/><Metric label="Ke kontrole" value={review.length}/><Metric label="Objem ke kontrole" value={size(review.reduce((s,a)=>s+(Number(a.bytes)||0),0))}/></RecordMetrics>
   <p className="admin-muted">{cursor?"Dílčí výsledek – další soubory ještě nebyly prověřeny.":"Konec dostupné inventury obrázků."}</p>
   {review.length>0&&<details><summary>Kandidáti k ruční kontrole ({review.length})</summary>{review.map(a=><p key={a.publicId} className="admin-muted" style={{overflowWrap:"anywhere"}}>{a.publicId} · {size(a.bytes)}</p>)}</details>}
   {cursor&&<button type="button" className="run-secondary-button" disabled={busy} onClick={()=>void scan(true)}>Načíst dalších 100</button>}
  </>}
 </section>;
}
