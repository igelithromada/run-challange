"use client";

import { useEffect, useState } from "react";
import { Download } from "lucide-react";
import { ActivityTypeIcon } from "./ActivityTypeSelector";
import {hasNativeGps} from "../lib/nativeGps";
import type { ActivityType } from "../types";

type BeforeInstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome:"accepted"|"dismissed" }>;
};

type InstallWindow=Window & {__lhotaInstallPrompt?:BeforeInstallPromptEvent|null};

export default function InstallPwaPrompt({compact=false, type="běh"}:{compact?:boolean; type?:ActivityType}) {
  const [event,setEvent]=useState<BeforeInstallPromptEvent|null>(null);
  const [installed,setInstalled]=useState(false);
  useEffect(()=>{
    const standalone=window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & {standalone?:boolean}).standalone===true;
    const installWindow=window as InstallWindow;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- The installed app and native bridge are browser capabilities unavailable during SSR.
    if(standalone||hasNativeGps()){setInstalled(true);return;}
    setInstalled(false);
    setEvent(installWindow.__lhotaInstallPrompt||null);
    const onBefore=(e:Event)=>{
      e.preventDefault();
      installWindow.__lhotaInstallPrompt=e as BeforeInstallPromptEvent;
      setEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled=()=>{installWindow.__lhotaInstallPrompt=null;setInstalled(true);setEvent(null);};
    window.addEventListener("beforeinstallprompt",onBefore);
    window.addEventListener("appinstalled",onInstalled);
    return()=>{window.removeEventListener("beforeinstallprompt",onBefore);window.removeEventListener("appinstalled",onInstalled);};
  },[]);
  if(installed || !event) return null;
  const install=async()=>{
    (window as InstallWindow).__lhotaInstallPrompt=null;
    setEvent(null);
    try{await event.prompt();const choice=await event.userChoice;if(choice.outcome==="accepted")setInstalled(true);}catch{/* Browser may invalidate an older installation offer. */}
  };
  return <div className={`pwa-install-prompt ${compact?"pwa-install-prompt-compact":""}`}>
    <div className="pwa-install-copy"><ActivityTypeIcon type={type} size={24}/><div><strong>Přidej aplikaci na plochu</strong><span>Aplikaci pak otevřeš přímo z plochy. Při měření GPS nech displej zapnutý.</span></div></div>
    <button type="button" className="run-secondary-button" onClick={install}><Download size={17}/> Přidat na plochu</button>
  </div>;
}

