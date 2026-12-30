"use client";

import {createContext, useContext, useEffect, useState, type ReactNode} from "react";
import Link from "next/link";
import {ArrowRight} from "lucide-react";
import {onAuthStateChanged} from "firebase/auth";
import {auth} from "../lib/firebase";
import {landingEntryAction, type LandingAuthState} from "../lib/entryNavigation";

const LandingSession = createContext<LandingAuthState>("checking");

// The public page remains public: observe only Firebase Auth, not user profiles,
// Firestore, themes or member effects. One listener serves all entry actions.
export function LandingSessionProvider({children}:{children:ReactNode}){
  const [state,setState]=useState<LandingAuthState>("checking");
  useEffect(()=>onAuthStateChanged(auth,user=>{
    setState(user?"signed-in":"signed-out");
  }),[]);
  return <LandingSession.Provider value={state}>{children}</LandingSession.Provider>;
}

export function LandingEntryLink({variant}:{variant:"header"|"primary"}){
  const state=useContext(LandingSession);
  const action=landingEntryAction(state,variant);
  return <Link href={action.href} className={variant==="header"?"landing-button landing-button-outline":"landing-button landing-button-primary"}>
    {action.label}{variant==="primary"&&<ArrowRight size={19} aria-hidden="true"/>}
  </Link>;
}

export function LandingRegistrationHint(){
  const state=useContext(LandingSession);
  return state==="signed-out"?<p className="landing-registration-help">Při registraci tě čeká krátká otázka o naší obci.</p>:null;
}
