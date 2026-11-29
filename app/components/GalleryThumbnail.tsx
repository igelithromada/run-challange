"use client";
import { useState } from "react";
import { Camera } from "lucide-react";
import { activityThumbnailUrl } from "../lib/imageUrl";

export default function GalleryThumbnail({url, date, onOpen}: {url:string; date:Date|null; onOpen:()=>void}) {
  const [failed, setFailed] = useState("");
  const thumbnail = activityThumbnailUrl(url);
  const caption = date?.toLocaleString("cs-CZ", {day:"numeric", month:"numeric", year:"numeric", hour:"2-digit", minute:"2-digit"}) || "Bez data";
  return <button type="button" className="admin-gallery-item" onClick={onOpen} aria-label={`Otevřít fotografii · ${caption}`}>
    {thumbnail && failed !== thumbnail
      ? <img src={thumbnail} alt="" loading="lazy" decoding="async" fetchPriority="low" onError={() => setFailed(thumbnail)}/>
      : <Camera size={24} aria-hidden="true"/>}
    <span>{caption}</span>
  </button>;
}
