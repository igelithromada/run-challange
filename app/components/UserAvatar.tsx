"use client";
import Image from "next/image";

import { useState } from "react";
import dynamic from "next/dynamic";
const PhotoViewer = dynamic(() => import("./PhotoViewer"), { ssr: false });
import { UserRound } from "lucide-react";
import { cloudinaryImageUrl } from "../lib/imageUrl";

export default function UserAvatar({ name, url, className = "", onClick, expandable = false }: {
  name: string;
  url?: string;
  className?: string;
  onClick?: () => void;
  expandable?: boolean;
}) {
  const [failedUrl, setFailedUrl] = useState("");
  const [opened, setOpened] = useState("");
  const src = cloudinaryImageUrl(url, 128);
  const hasPhoto = Boolean(src && src !== failedUrl);
  const status = hasPhoto ? "Profilová fotografie" : "Bez profilové fotografie";
  const content = hasPhoto
    ? <Image unoptimized width={128} height={128} src={src} alt="" loading="lazy" decoding="async" onError={() => setFailedUrl(src || "")}/>
    : <UserRound size="55%" aria-hidden="true"/>;
  const classes = `activity-avatar user-avatar ${className}`.trim();

  if (expandable && hasPhoto && url) return <>
    <button type="button" className={classes} aria-label={`Zvětšit profilovou fotografii · ${name}`} onClick={() => setOpened(url)}>{content}</button>
    {opened === url && <PhotoViewer url={url} alt={`Profilová fotografie · ${name}`} onClose={() => setOpened("")}/>}
  </>;
  return onClick
    ? <button type="button" className={classes} onClick={onClick} aria-label={`Profil uživatele ${name}. ${status}`} title={status}>{content}</button>
    : <span className={classes} role="img" aria-label={status} title={status}>{content}</span>;
}

