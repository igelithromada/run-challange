"use client";
import CloseButton from "./CloseButton";
import OverlayDialog from "./OverlayDialog";
import {APP_TOAST_EVENT} from "./AppToast";
import {useEffect,useRef,useState,type ReactNode,type Ref} from "react";

export default function EntryFormPanel({ title, description, eyebrow, busy, onClose, panelRef, children, inline=false }: {
  title: string;
  description?: string;
  eyebrow?: string;
  busy?: boolean;
  onClose: () => void;
  panelRef?: Ref<HTMLElement>;
  children: ReactNode;
  /** Only the existing GPS/entry dialog and the silent landing preview embed the panel. */
  inline?: boolean;
}) {
  const localPanel=useRef<HTMLElement>(null);
  const [notice,setNotice]=useState("");
  useEffect(()=>{
    if(inline)return;
    const show=(event:Event)=>{
      const message=(event as CustomEvent<{message?:string;type?:string}>).detail;
      if(message?.type==="error"&&localPanel.current?.closest("dialog[open]"))setNotice(message.message||"Operaci se nepodařilo dokončit.");
    };
    window.addEventListener(APP_TOAST_EVENT,show);
    return ()=>window.removeEventListener(APP_TOAST_EVENT,show);
  },[inline]);
  const close=()=>{if(!busy)onClose();};
  const panel=<section ref={panelRef??localPanel} className="run-form-panel entry-form-panel" aria-label={title} aria-busy={!!busy}>
    <div className="run-form-heading">
      <div>
        {eyebrow && <span className="run-form-eyebrow">{eyebrow}</span>}
        <h3>{title}</h3>
        {description && <p>{description}</p>}
      </div>
      <CloseButton className="run-form-close" disabled={busy} onClick={close} label="Zavřít formulář"/>
    </div>
    {notice&&<div className="entry-form-notice" role="alert"><span>{notice}</span><CloseButton label="Skrýt upozornění" onClick={()=>setNotice("")}/></div>}
    <div className="professional-form entry-form-fields">{children}</div>
  </section>;
  return inline?panel:<OverlayDialog className="entry-form-dialog" label={title} onDismiss={close} dismissOnBackdrop={false}>{panel}</OverlayDialog>;
}
