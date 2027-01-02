"use client";

import { useEffect, useLayoutEffect } from "react";
import { useRouter } from "next/navigation";
import { legacyEntryDestination } from "../lib/entryNavigation";
import { hasNativeGps } from "../lib/nativeGps";
import { applyAppearance } from "../lib/useThemeLoader";
import { DEFAULT_APPEARANCE } from "../lib/appearance";

/** Compatibility for older homescreen shortcuts, Android WebViews and previously
 * delivered activity links rooted at /#run-… . The public browser still sees /.
 */
export default function LegacyEntryBridge(){
  const router = useRouter();
  // Reset only the current document, never the saved member preference. The
  // member shell restores that preference when entering the application.
  useLayoutEffect(()=>{applyAppearance(DEFAULT_APPEARANCE,false);},[]);
  useEffect(()=>{
    const redirect = () => {
      const installed=hasNativeGps() || window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & {standalone?:boolean}).standalone===true;
      const destination=legacyEntryDestination(window.location.search,window.location.hash,installed);
      if(destination)router.replace(destination);
    };
    redirect();
    window.addEventListener("hashchange",redirect);
    // A native bridge may become available just after the document is initialized.
    const timer=window.setTimeout(redirect,250);
    return ()=>{window.clearTimeout(timer);window.removeEventListener("hashchange",redirect);};
  },[router]);
  return null;
}
