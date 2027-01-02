"use client";
import { requestConfirmation } from "./AppConfirmation";
import {useState,useRef,useEffect} from "react";
import {HardDrive, ChevronDown, RefreshCw, Camera, Trash2} from "lucide-react";
import {auth} from "../lib/firebase";
import {RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
import GalleryThumbnail from "./GalleryThumbnail";
import PhotoViewer from "./PhotoViewer";
import type {MediaReference} from "../lib/mediaAuditReferences";
type Asset={url?:string;publicId:string;bytes:number;sizeLimit:number;oversized:boolean;sizeKind:string;createdAt:string;status:"referenced"|"review"|"historical";references:MediaReference[];canDelete:boolean;deleteReason:string|null;cleanupAfter?:string|null;managed?:boolean;legacy?:boolean;assetId?:string;version?:number};
export default function AdminMediaAudit(){
 const [assets,setAssets]=useState<Asset[]>([]),[cursor,setCursor]=useState<string|null>(null),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [filter,setFilter]=useState<"review"|"all"|"historical"|"referenced"|"oversized"|"legacy">("review"),[opened,setOpened]=useState<string|null>(null),[deleting,setDeleting]=useState(false);
 const [cleaning,setCleaning]=useState(false),[cleanupMessage,setCleanupMessage]=useState("");
 const [copyMessage,setCopyMessage]=useState(""),[scanAt,setScanAt]=useState("");
 const [removeTarget,setRemoveTarget]=useState<string|null>(null),[deleteError,setDeleteError]=useState("");
 const request=useRef<AbortController|null>(null);
 useEffect(()=>()=>request.current?.abort(),[]);
 const scan=async(append:boolean)=>{
  if(request.current)return;
  const controller=new AbortController();request.current=controller;setBusy(true);setError("");setCopyMessage("");setDeleteError("");setRemoveTarget(null);
  try{
   const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
   const token=await user.getIdToken();
   const query=append&&cursor?"?cursor="+encodeURIComponent(cursor):"";
   const response=await fetch("/api/admin/media-audit"+query,{headers:{Authorization:"Bearer "+token},cache:"no-store",signal:controller.signal});
   const data=await response.json();
   if(!response.ok||!Array.isArray(data.assets))throw new Error(data.error||"Inventuru se nepodařilo načíst.");
   if(controller.signal.aborted||auth.currentUser?.uid!==user.uid)return;
   setAssets(previous=>[...new Map((append?[...previous,...data.assets]:data.assets).map((asset:Asset)=>[asset.publicId,asset])).values()] as Asset[]);
   setCursor(typeof data.nextCursor==="string"&&data.nextCursor!==cursor?data.nextCursor:null);setLoaded(true);setScanAt(new Date().toISOString());
  }catch(e){if(!controller.signal.aborted)setError(e instanceof Error?e.message:"Inventuru se nepodařilo načíst.");}
  finally{if(request.current===controller){request.current=null;if(!controller.signal.aborted)setBusy(false);}}
 };
 const legacy=assets.filter(a=>a.legacy);
 const review=assets.filter(a=>a.status==="review");
 const size=(n:number)=>new Intl.NumberFormat("cs-CZ",{maximumFractionDigits:2}).format(n/1000000)+" MB";
 const oversized=assets.filter(a=>a.oversized);
 const displayed=assets.filter(a=>filter==="all"||(filter==="oversized"?a.oversized:filter==="legacy"?a.legacy:a.status===filter));
 const sizeWarning=(a:Asset)=>a.oversized?<small className="admin-inline-warning" style={{fontWeight:700}}>Nad limit · {Math.round(a.bytes/a.sizeLimit*10)/10}× · max. {a.sizeLimit/1000} kB{a.sizeKind==="unknown"?" (obecný limit)":""}</small>:null;
 const current=displayed.find(a=>a.publicId===opened);
 const label=(a:Asset)=>a.status==="referenced"?"Používaná":a.status==="historical"?"Historický odkaz":"Bez aktivní vazby";
 const scheduled=assets.filter(a=>a.cleanupAfter);
 const cleanupLabel=(a:Asset)=>a.cleanupAfter
   ? (Date.parse(a.cleanupAfter)<=Date.parse(scanAt)?"Čeká na úklid":"Úklid nejdříve "+new Date(a.cleanupAfter).toLocaleString("cs-CZ"))
   : a.status==="review"&&!a.managed&&!a.legacy?"Starší soubor · ruční kontrola":null;
 async function copyReview(){
  try{
   if(cursor||busy||!loaded)return;
   const report=["Dolní Lhota v pohybu · inventura fotografií", "Kontrola: "+scanAt, ...assets.map(a=>[a.legacy?"runs":"dolni-lhota/users",a.publicId,a.status==="referenced"?"používaná":a.status==="historical"?"chráněná":a.canDelete?"bez nalezené vazby":"chráněná",a.bytes+" B"].join(" | "))].join("\n");
   await navigator.clipboard.writeText(report);setCopyMessage("Výsledek zkopírován.");
  }catch{setCopyMessage("Kopírování se nezdařilo. Zkus to v prohlížeči.");}
 }
 async function runCleanup(){
  if(cleaning||busy||deleting)return;
  if(!(await requestConfirmation("Spustit bezpečný úklid? Odstraní jen už evidované nepoužívané soubory, kterým uplynula ochranná lhůta. Starší neověřené fotografie se nesmažou.","Spustit bezpečný úklid",true)))return;
  setCleaning(true);setError("");setCleanupMessage("");
  try{
   const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
   const response=await fetch("/api/admin/media-audit",{method:"POST",headers:{Authorization:"Bearer "+await user.getIdToken(true)},cache:"no-store"});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Úklid se nezdařil.");
   setCleanupMessage(data.deleted||data.pending?`Vyřízeno: ${data.deleted}. Čeká na opakování: ${data.pending}.`:"Žádné evidované soubory po ochranné lhůtě.");
   await scan(false);
  }catch(e){setError(e instanceof Error?e.message:"Úklid se nezdařil.");}
  finally{setCleaning(false);}
 }
 const activeUses=(a:Asset)=>[...new Set((a.references||[]).filter(r=>r.active).map(r=>r.kind+" · "+r.label))];
 async function remove(a:Asset){
  if(deleting||busy||cleaning||!a.canDelete)return;
  if(!(await requestConfirmation("Trvale odstranit tuto fotografii z Cloudinary? Před smazáním znovu prověříme vazby v aplikaci. Místní neuložené koncepty nejsou zahrnuty. Tuto akci nelze vrátit.", "Trvale odstranit fotografii", true)))return;
  setDeleting(true);setError("");setRemoveTarget(a.publicId);setDeleteError("");
  try{
   const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
   const response=await fetch("/api/admin/media-audit",{method:"DELETE",headers:{Authorization:"Bearer "+await user.getIdToken(true),"Content-Type":"application/json"},body:JSON.stringify({publicId:a.publicId,confirmed:true,...(a.legacy?{assetId:a.assetId,version:a.version}:{})})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Mazání se nezdařilo.");
   setAssets(prev=>prev.filter(item=>item.publicId!==a.publicId));setOpened(null);setRemoveTarget(null);
  }catch(e){setDeleteError(e instanceof Error?e.message:"Mazání se nezdařilo.");}
  finally{setDeleting(false);}
 }
 return <section className="tile admin-panel" aria-busy={busy||deleting||cleaning}>
  <div className="admin-section-heading"><HardDrive size={21}/><div><h2>Kontrola obrázků</h2><span>{loaded?review.length+" bez vazby":"Inventura Cloudinary"}</span></div>{loaded&&<button type="button" className="ui-icon-button" aria-label="Obnovit inventuru" disabled={busy||deleting||cleaning} onClick={()=>void scan(false)}><RefreshCw size={18}/></button>}</div>
  {!loaded&&<button type="button" className="run-primary-button" disabled={busy} onClick={()=>void scan(false)}>{busy?"Kontroluji…":"Spustit inventuru"}</button>}
  {error&&<p role="alert" className="admin-inline-warning">{error}</p>}
  {loaded&&<>
   <RecordMetrics><Metric label="Prověřeno" value={assets.length}/><Metric label="Bez vazby" value={review.length}/><Metric label="Nadlimitní" value={oversized.length}/></RecordMetrics>
   <small className="admin-muted">Stará složka: {legacy.length} · lze odstranit: {legacy.filter(a=>a.canDelete).length}</small>
   <button type="button" className="run-secondary-button" disabled={busy||deleting||cleaning||!!cursor} onClick={()=>void copyReview()}>Zkopírovat výsledek inventury</button>
   {copyMessage&&<small role="status">{copyMessage}</small>}
   <small className="admin-muted">Naplánovaný automatický úklid: {scheduled.length}{cursor?" (načtené obrázky)":""}</small>
   <button type="button" className="run-secondary-button" disabled={busy||deleting||cleaning} onClick={()=>void runCleanup()}>{cleaning?"Uklízím…":"Spustit bezpečný úklid"}</button>
   {cleanupMessage&&<p role="status" className="admin-notification-feedback">{cleanupMessage}</p>}
   <div className="admin-panel-actions admin-media-filters">{([{id:"review",label:"Bez vazby"},{id:"historical",label:"Historické"},{id:"referenced",label:"Používané"},{id:"all",label:"Všechny"},{id:"oversized",label:"Nadlimitní"},{id:"legacy",label:"Stará složka"}] as const).map(item=><button key={item.id} type="button" className={`tile-button ${filter===item.id?"active":""}`} aria-pressed={filter===item.id} onClick={()=>setFilter(item.id)}>{item.label} ({item.id==="all"?assets.length:item.id==="oversized"?oversized.length:item.id==="legacy"?legacy.length:assets.filter(a=>a.status===item.id).length})</button>)}</div>
   {!displayed.length&&<p className="admin-muted">Žádné obrázky v této skupině.</p>}
   {cursor&&<small className="admin-muted">Počty platí pro dosud načtené obrázky.</small>}
   <div className="admin-media-grid">{displayed.map(a=><article key={a.publicId} className="admin-media-item">
     {a.url?<GalleryThumbnail url={a.url} date={Number.isFinite(Date.parse(a.createdAt))?new Date(a.createdAt):null} onOpen={()=>setOpened(a.publicId)}/>:<div className="admin-media-placeholder"><Camera size={24}/><small>Náhled nedostupný</small></div>}
     <div className="admin-media-meta"><small>{label(a)}</small><strong>{size(a.bytes)}</strong></div>{sizeWarning(a)}{a.legacy&&<small className="admin-media-legacy">Stará složka</small>}{activeUses(a).length>0&&<small style={{overflowWrap:"anywhere"}}>{activeUses(a)[0]}{activeUses(a).length>1?` (+${activeUses(a).length-1})`:""}</small>}{cleanupLabel(a)&&<small className="admin-muted">{cleanupLabel(a)}</small>}{a.status!=="referenced"&&a.deleteReason&&<small className="admin-media-reason">{a.deleteReason}</small>}
     {a.canDelete&&<button type="button" className="run-danger-button" disabled={busy||deleting||cleaning} onClick={()=>void remove(a)}><Trash2 size={16}/> {deleting&&removeTarget===a.publicId?"Mažu…":"Smazat"}</button>}
     {deleteError&&removeTarget===a.publicId&&<small role="alert" className="admin-inline-warning">{deleteError}</small>}
   </article>)}</div>
   {cursor&&<button type="button" className="run-secondary-button" disabled={busy||deleting||cleaning} onClick={()=>void scan(true)}>Načíst další</button>}
  </>}
  <details className="admin-disclosure"><summary>Jak kontrola funguje <ChevronDown size={16}/></summary><div className="admin-detail-content"><small>Inventura zahrnuje současnou složku fotografií a starou složku runs. Ukázky Cloudinary ani GPX trasy zde nejsou.</small><small>Skutečné použití je oddělené od historických odkazů a ochranné lhůty. Místní koncepty a neznámé podkolekce nejsou zahrnuty. Soubory v obou složkách bez aktivní nebo chráněné vazby lze odstranit po potvrzení a novém ověření. Staré soubory se nemažou automaticky. Nadlimitní používané soubory se nemažou. Automatická lhůta nových evidovaných souborů je 3 dny, po odpojení 1 den.</small>{cursor&&<small>Další stránky inventury zatím nebyly načteny.</small>}</div></details>
  {current?.url&&<PhotoViewer url={current.url} onClose={()=>setOpened(null)} onMove={direction=>{const i=displayed.findIndex(a=>a.publicId===opened);setOpened(displayed[(i+direction+displayed.length)%displayed.length]?.publicId||null);}} onDelete={current.canDelete?()=>void remove(current):undefined} deleting={deleting} footer={<><strong>{label(current)} · {size(current.bytes)}</strong>{sizeWarning(current)}<div className="admin-photo-uses">{(current.references||[]).some(r=>r.active)?<strong>Aktivní využití</strong>:<strong>Žádné nalezené aktivní využití</strong>}{(current.references||[]).filter(r=>r.active).map((r,i)=><div key={i}><strong>{r.kind}</strong><span>{r.label}</span>{r.date&&<small>{new Date(r.date).toLocaleString("cs-CZ")}</small>}</div>)}{current.deleteReason&&<small>{current.deleteReason}</small>}<details><summary>Technické odkazy ({(current.references||[]).length})</summary>{(current.references||[]).map((r,i)=><div key={i}><strong>{r.kind} · {r.label}</strong><small style={{overflowWrap:"anywhere"}}>{r.path} · {r.field}</small></div>)}<small style={{overflowWrap:"anywhere"}}>{current.publicId}</small></details></div>{error&&<small role="alert">{error}</small>}{deleteError&&removeTarget===current.publicId&&<small role="alert">{deleteError}</small>}</>}/>}
 </section>;
}

