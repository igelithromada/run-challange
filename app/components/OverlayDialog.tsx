"use client";
import { useEffect, useRef, type ReactNode } from "react";

let openOverlays=0;
let originalOverflow="";

export default function OverlayDialog({ label, className, children, onDismiss }: {
  label: string; className: string; children: ReactNode; onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    const viewport = window.visualViewport;
    const resize = () => {
      dialog.style.setProperty("--overlay-height", `${viewport?.height ?? window.innerHeight}px`);
      dialog.style.setProperty("--overlay-top", `${viewport?.offsetTop ?? 0}px`);
    };
    resize();
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    if(openOverlays++===0)originalOverflow=document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    return () => {
      dialog.close();
      if(--openOverlays===0)document.body.style.overflow=originalOverflow;
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
    };
  }, []);
  return <dialog ref={ref} className={className} aria-label={label}
    onCancel={event => { event.preventDefault(); onDismiss(); }}
    onClick={event => { if (event.target === event.currentTarget) {const r=event.currentTarget.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)onDismiss();} }}>
    {children}
  </dialog>;
}
