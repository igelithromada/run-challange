"use client";
import type { ReactNode } from "react";
import OverlayDialog from "./OverlayDialog";
import CloseButton from "./CloseButton";

/** One detail layout for saved activities and recommended routes. */
export default function RouteDetailDialog({title,onDismiss,children}:{title:string;onDismiss:()=>void;children:ReactNode}){
  return <OverlayDialog className="route-detail-modal" label={title} onDismiss={onDismiss}>
    <div className="route-detail-header">
      <h2>{title}</h2>
      <CloseButton autoFocus onClick={onDismiss} label="Zavřít podrobnosti"/>
    </div>
    {children}
  </OverlayDialog>;
}
