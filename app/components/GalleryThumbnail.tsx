"use client";
import { useState } from "react";
import { Camera } from "lucide-react";
import { activityThumbnailUrl } from "../lib/imageUrl";

export default function GalleryThumbnail({url, date, onOpen}: {url:string; date:Date|null; onOpen:()=>void}) {
  const [failed, setFailed] = useState("");
  const thumbnail = activityThumbnailUrl(url);
  const caption = date?.toLocaleString("cs-CZ", {day:"numeric", month:"numeric", year:"numeric", hour:"2-digit", minute:"2-digit"}) || "Bez data";
  return <button type="button" className="gallery-thumbnail" onClick={onOpen} aria-label={`Otevřít fotografii · ${caption}`}>
    <span className="gallery-thumbnail-image">{thumbnail && failed !== thumbnail
      ? <img src={thumbnail} alt="" loading="lazy" decoding="async" fetchPriority="low" onError={() => setFailed(thumbnail)}/>
      : <Camera size={24} aria-hidden="true"/>}</span>
    <span className="gallery-thumbnail-caption">{date ? <><time dateTime={date.toISOString()}>{date.toLocaleDateString("cs-CZ")}</time><small>{date.toLocaleTimeString("cs-CZ",{hour:"2-digit",minute:"2-digit"})}</small></> : "Bez data"}</span>
  </button>;
}
