"use client";
import { activityLabel, activityAmount, activityUnit } from "../lib/activity";
import type { GalleryPhoto } from "../lib/myGallery";
import PhotoViewer from "./PhotoViewer";
export default function MyGalleryViewer({photo,onClose,onMove,onOpenRun,status,onDelete,deleting,canNavigate=true}:{photo:GalleryPhoto;onClose:()=>void;onMove:(direction:number)=>void;onOpenRun:()=>void;status?:string;onDelete?:()=>void;deleting?:boolean;canNavigate?:boolean}) {
  return <PhotoViewer canNavigate={canNavigate} url={photo.url} onClose={onClose} onMove={onMove} onDelete={onDelete} deleting={deleting} footer={<><div><strong>{photo.date?.toLocaleString("cs-CZ",{day:"numeric",month:"long",year:"numeric",hour:"2-digit",minute:"2-digit"})||"Datum neuvedeno"}</strong><span>{activityLabel(photo.type)} · {activityAmount(photo).toLocaleString("cs-CZ")} {activityUnit(photo.type)}</span></div>{status && <small role="status">{status}</small>}<button type="button" className="tile-button" onClick={onOpenRun}>Otevřít záznam</button></>}/>;
}
