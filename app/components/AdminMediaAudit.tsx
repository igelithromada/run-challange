"use client";
import {useState,useRef,useEffect} from "react";
import {HardDrive, ChevronDown, RefreshCw, Camera, Trash2} from "lucide-react";
import {auth} from "../lib/firebase";
import {RecordMetrics} from "./RecordCard";
import Metric from "./Metric";
import GalleryThumbnail from "./GalleryThumbnail";
import PhotoViewer from "./PhotoViewer";
type Asset={url?:string;publicId:string;bytes:number;createdAt:string;status:"referenced"|"review"|"recent_or_unknown"};
export default function AdminMediaAudit(){
 const [assets,setAssets]=useState<Asset[]>([]),[cursor,setCursor]=useState<string|null>(null),[loaded,setLoaded]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState("");
 const [filter,setFilter]=useState<"review"|"all">("review"),[opened,setOpened]=useState<string|null>(null),[deleting,setDeleting]=useState(false);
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
 const displayed=assets.filter(a=>filter==="all"||a.status==="review");
 const current=displayed.find(a=>a.publicId===opened);
 const label=(a:Asset)=>a.status==="referenced"?"Používaná":a.status==="review"?"Ke kontrole":"Nová / neověřená";
 async function remove(a:Asset){
  if(deleting||busy||a.status!=="review")return;
  if(!window.confirm("Trvale odstranit tuto fotografii z Cloudinary? Kontrola nezahrnuje všechny historické odkazy ani místní koncepty. Tuto akci nelze vrátit."))return;
  setDeleting(true);setError("");
  try{
   const user=auth.currentUser;if(!user)throw new Error("Nejsi přihlášen.");
   const response=await fetch("/api/admin/media-audit",{method:"DELETE",headers:{Authorization:"Bearer "+await user.getIdToken(true),"Content-Type":"application/json"},body:JSON.stringify({publicId:a.publicId,confirmed:true})});
   const data=await response.json();if(!response.ok)throw new Error(data.error||"Mazání se nezdařilo.");
   setAssets(prev=>prev.filter(item=>item.publicId!==a.publicId));setOpened(null);
  }catch(e){setError(e instanceof Error?e.message:"Mazání se nezdařilo.");}
  finally{setDeleting(false);}
 }
 return <section className="tile admin-panel" aria-busy={busy||deleting}>
  <div className="admin-section-heading"><HardDrive size={21}/><div><h2>Kontrola obrázků</h2><span>{loaded?review.length+" ke kontrole":"Inventura Cloudinary"}</span></div><button type="button" className="ui-icon-button" aria-label="Obnovit inventuru" disabled={busy||deleting} onClick={()=>void scan(false)}><RefreshCw size={18}/></button></div>
  {!loaded&&<button type="button" className="run-primary-button" disabled={busy} onClick={()=>void scan(false)}>{busy?"Kontroluji…":"Spustit inventuru"}</button>}
  {error&&<p role="alert" className="admin-inline-warning">{error}</p>}
  {loaded&&<>
   <RecordMetrics><Metric label="Prověřeno" value={assets.length}/><Metric label="Ke kontrole" value={review.length}/><Metric label="Objem" value={size(review.reduce((s,a)=>s+(Number(a.bytes)||0),0))}/></RecordMetrics>
   <div className="admin-panel-actions"><button type="button" className={`tile-button ${filter==="review"?"active":""}`} aria-pressed={filter==="review"} onClick={()=>setFilter("review")}>Ke kontrole ({review.length})</button><button type="button" className={`tile-button ${filter==="all"?"active":""}`} aria-pressed={filter==="all"} onClick={()=>setFilter("all")}>Všechny ({assets.length})</button></div>
   {!displayed.length&&<p className="admin-muted">Žádné obrázky v této skupině.</p>}
   <div className="admin-media-grid">{displayed.map(a=><article key={a.publicId} className="admin-media-item">
     {a.url?<GalleryThumbnail url={a.url} date={Number.isFinite(Date.parse(a.createdAt))?new Date(a.createdAt):null} onOpen={()=>setOpened(a.publicId)}/>:<div className="admin-media-placeholder"><Camera size={24}/><small>Náhled nedostupný</small></div>}
     <div className="admin-media-meta"><small>{label(a)}</small><strong>{size(a.bytes)}</strong></div>
     {a.status==="review"&&<button type="button" className="run-danger-button" disabled={busy||deleting} onClick={()=>void remove(a)}><Trash2 size={16}/> Smazat</button>}
   </article>)}</div>
   {cursor&&<button type="button" className="run-secondary-button" disabled={busy||deleting} onClick={()=>void scan(true)}>Načíst dalších 100</button>}
  </>}
  <details className="admin-disclosure"><summary>Jak kontrola funguje <ChevronDown size={16}/></summary><div className="admin-detail-content"><small>Kontrola nezahrnuje všechny historické podkolekce ani místní koncepty. Ručně lze odstranit pouze starší neevidované kandidáty bez nalezeného odkazu; nové evidované fotografie řeší automatický úklid.</small>{cursor&&<small>Další stránky inventury zatím nebyly načteny.</small>}</div></details>
  {current?.url&&<PhotoViewer url={current.url} onClose={()=>setOpened(null)} onMove={direction=>{const i=displayed.findIndex(a=>a.publicId===opened);setOpened(displayed[(i+direction+displayed.length)%displayed.length]?.publicId||null);}} onDelete={current.status==="review"?()=>void remove(current):undefined} deleting={deleting} footer={<><strong>{label(current)} · {size(current.bytes)}</strong><small style={{overflowWrap:"anywhere"}}>{current.publicId}</small>{error&&<small role="alert">{error}</small>}</>}/>}
 </section>;
}
