"use client";

import { useEffect, useState } from "react";
import { CheckCircle2, AlertCircle, Info, X } from "lucide-react";

export type AppToastType = "success" | "error" | "info";
export const APP_TOAST_EVENT = "dolni-lhota:toast";

export function showAppToast(message: string, type: AppToastType = "success") {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(APP_TOAST_EVENT, { detail: { message, type } }));
}

export default function AppToast() {
  const [toast, setToast] = useState<{message:string;type:AppToastType}|null>(null);

  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);

  useEffect(() => {
    const handle = (event: Event) => {
      const detail = (event as CustomEvent).detail;
      if (!detail?.message) return;
      setToast({ message: String(detail.message), type: detail.type === "error" || detail.type === "info" ? detail.type : "success" });
    };
    window.addEventListener(APP_TOAST_EVENT, handle);
    return () => {
      window.removeEventListener(APP_TOAST_EVENT, handle);
    };
  }, []);

  useEffect(() => {
    if (!toast || hovered || focused) return;
    const timer = window.setTimeout(() => setToast(null), toast.type === "error" ? 10000 : 4500);
    return () => window.clearTimeout(timer);
  }, [toast, hovered, focused]);

  if (!toast) return null;
  const Icon = toast.type === "error" ? AlertCircle : toast.type === "info" ? Info : CheckCircle2;
  return <div className={`app-toast app-toast-${toast.type}`} onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onFocusCapture={()=>setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false);}}>
    <div className="app-toast-content" role={toast.type === "error" ? "alert" : "status"}><Icon size={22} aria-hidden="true"/><span>{toast.message}</span></div>
    <button type="button" className="app-toast-close" aria-label="Zavřít oznámení" onClick={()=>{setToast(null);setHovered(false);setFocused(false);}}><X size={20} aria-hidden="true"/></button>
  </div>;
}
