"use client";
import { lockOverlayScroll } from "../lib/overlayScrollLock";
import { useEffect, useRef, type ReactNode } from "react";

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
    dialog.showModal();
    const unlock = lockOverlayScroll();
    return () => {
      dialog.close();
      unlock();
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
