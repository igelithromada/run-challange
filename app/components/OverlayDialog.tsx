"use client";
import { lockOverlayScroll } from "../lib/overlayScrollLock";
import { useEffect, useRef, type ReactNode } from "react";

export default function OverlayDialog({ label, className, children, onDismiss, dismissOnBackdrop=true }: {
  label: string; className: string; children: ReactNode; onDismiss: () => void; dismissOnBackdrop?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const pointerStartedOutside = useRef(false);
  const isBackdrop = (dialog: HTMLDialogElement, target: EventTarget | null, x: number, y: number) => {
    if (target !== dialog) return false;
    if (dialog.classList.contains("social-modal-backdrop") || dialog.classList.contains("trainer-day-modal-overlay")) return true;
    const r = dialog.getBoundingClientRect();
    return x < r.left || x > r.right || y < r.top || y > r.bottom;
  };
  useEffect(() => {
    const dialog = ref.current!;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const viewport = window.visualViewport;
    const resize = () => {
      dialog.style.setProperty("--overlay-height", `${viewport?.height ?? window.innerHeight}px`);
      dialog.style.setProperty("--overlay-top", `${viewport?.offsetTop ?? 0}px`);
    };
    resize();
    window.addEventListener("resize", resize);
    viewport?.addEventListener("resize", resize);
    viewport?.addEventListener("scroll", resize);
    dialog.showModal();
    const unlock = lockOverlayScroll();
    return () => {
      dialog.close();
      unlock();
      window.removeEventListener("resize", resize);
      if (opener?.isConnected && document.activeElement === document.body && (!document.querySelector("dialog[open]") || opener.closest("dialog[open]"))) opener.focus({preventScroll:true});
      viewport?.removeEventListener("resize", resize);
      viewport?.removeEventListener("scroll", resize);
    };
  }, []);
  return <dialog ref={ref} className={className} aria-label={label}
    onCancel={event => { if(event.target!==event.currentTarget)return;event.preventDefault();event.stopPropagation();onDismiss(); }}
    onPointerDown={event => { pointerStartedOutside.current = isBackdrop(event.currentTarget,event.target,event.clientX,event.clientY); }}
    onPointerCancel={()=>{pointerStartedOutside.current=false;}}
    onClick={event => { const dismiss = pointerStartedOutside.current && isBackdrop(event.currentTarget,event.target,event.clientX,event.clientY); pointerStartedOutside.current=false; if(dismiss&&dismissOnBackdrop)onDismiss(); }}>
    {children}
  </dialog>;
}
