"use client";
import { Camera } from "lucide-react";
import PhotoThumbnailImage from "./PhotoThumbnailImage";

export default function GalleryThumbnail({url, date, onOpen}: {url:string; date:Date|null; onOpen:()=>void}) {
  const caption = date?.toLocaleString("cs-CZ", {day:"numeric", month:"numeric", year:"numeric", hour:"2-digit", minute:"2-digit"}) || "Bez data";
  return <button type="button" className="gallery-thumbnail" onClick={onOpen} aria-label={`Otevřít fotografii · ${caption}`}>
    <span className="gallery-thumbnail-image"><PhotoThumbnailImage url={url} fallback={<Camera size={24} aria-hidden="true"/>}/></span>
    <span className="gallery-thumbnail-caption">{date ? <><time dateTime={date.toISOString()}>{date.toLocaleDateString("cs-CZ")}</time><small>{date.toLocaleTimeString("cs-CZ",{hour:"2-digit",minute:"2-digit"})}</small></> : "Bez data"}</span>
  </button>;
}
