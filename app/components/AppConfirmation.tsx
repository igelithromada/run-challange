"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { AlertTriangle, Info } from "lucide-react";
import OverlayDialog from "./OverlayDialog";

type Request = { message: string; action: string; danger: boolean; cancelLabel?: string; title?: string; resolve: (value: boolean) => void };
const EVENT = "dolni-lhota:confirm";
export function requestConfirmation(message: string, action = "Potvrdit", danger = false, options?: { cancelLabel?: string; title?: string }): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if (typeof CustomEvent === "undefined") return Promise.resolve(window.confirm(message));
  return new Promise(resolve => {
    const event = new CustomEvent<Request>(EVENT, { cancelable: true, detail: { message, action, danger, ...options, resolve } });
    if (window.dispatchEvent(event)) resolve(window.confirm(message));
  });
}
export default function AppConfirmation() {
  const pathname = usePathname();
  const current = useRef<Request | null>(null);
  const [request, setRequest] = useState<Request | null>(null);
  const finish = (answer: boolean) => {
    const pending = current.current;
    current.current = null;
    setRequest(null);
    pending?.resolve(answer);
  };
  useEffect(() => {
    const receive = (event: Event) => {
      event.preventDefault();
      const next = (event as CustomEvent<Request>).detail;
      if (current.current) { next.resolve(false); return; }
      current.current = next;
      setRequest(next);
    };
    window.addEventListener(EVENT, receive);
    return () => {
      window.removeEventListener(EVENT, receive);
      const pending = current.current;
      current.current = null;
      pending?.resolve(false);
    };
  }, []);
  useEffect(() => {
    if (current.current) finish(false);
  }, [pathname]);
  if (!request) return null;
  const Icon = request.danger ? AlertTriangle : Info;
  return <OverlayDialog className="app-confirm-dialog" label={request.title || request.action} onDismiss={()=>finish(false)}>
    <h2><Icon size={24} aria-hidden="true"/>{request.title || request.action}</h2>
    <p>{request.message}</p>
    <div className="app-confirm-actions">
      <button type="button" className="run-secondary-button" autoFocus onClick={()=>finish(false)}>{request.cancelLabel || "Zrušit"}</button>
      <button type="button" className={request.danger?"run-danger-button":"run-primary-button"} onClick={()=>finish(true)}>{request.action}</button>
    </div>
  </OverlayDialog>;
}
