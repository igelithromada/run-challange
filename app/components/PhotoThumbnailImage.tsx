"use client";
import { useState, type ReactNode } from "react";
import { activityThumbnailUrl } from "../lib/imageUrl";

/** Only request a lightweight image; leave opening the original to the viewer. */
export default function PhotoThumbnailImage({ url, fallback }: { url: string; fallback: ReactNode }) {
  const [failedUrl, setFailedUrl] = useState("");
  const thumbnail = activityThumbnailUrl(url);
  return thumbnail && thumbnail !== failedUrl
    // eslint-disable-next-line @next/next/no-img-element -- Cloudinary c_limit preserves unknown intrinsic aspect ratio; no duplicate proxy.
    ? <img src={thumbnail} alt="" loading="lazy" decoding="async" fetchPriority="low" draggable={false} onError={() => setFailedUrl(thumbnail)}/>
    : <>{fallback}</>;
}

