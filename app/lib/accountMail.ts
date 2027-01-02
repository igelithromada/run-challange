import {after} from "next/server";
import {createHash,randomUUID} from "node:crypto";
import type {Firestore} from "firebase-admin/firestore";
import {consumeRateLimit} from "../../lib/rateLimit";
import {sendBrandedAccountEmail,type AccountMailKind} from "./passwordResetMail";

// Keep the existing, already verified production key. No extra credentials or
// provider are needed. Cap the combined account mail and password reset traffic.
const DAY=24*60*60*1000;
export const TRANSACTIONAL_MAIL_DAILY_LIMIT=95;

export function accountEmailAddress(value:unknown):value is string {
 return typeof value==="string"&&value.length<=254&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

/** Only call after a successful server-authoritative account mutation.
 * Email delivery is best-effort and must never turn a completed mutation into a failure.
 * No delivery in emulator tests; no address, payload or provider error in logs. */
export function scheduleAccountEmail(db:Firestore,request:Request,kind:AccountMailKind,email:unknown,eventId?:string){
 if(process.env.NEXT_PUBLIC_FIREBASE_E2E==="1"||!accountEmailAddress(email))return;
 const key=process.env.PASSWORD_RESET_RESEND_API_KEY?.trim();
 if(!key){console.warn("Account email: delivery is not configured");return;}
 const id=createHash("sha256").update(kind+":"+(eventId??randomUUID())).digest("hex");
 try{
  after(async()=>{
   try{
    // Welcome mail may not consume the entire daily budget before a reset.
    if(kind==="welcome"){
     const welcome=await consumeRateLimit(db,request,"welcome-mail-send-budget",65,{identity:"all",windowMs:DAY});
     if(!welcome.allowed){console.warn("Account email: welcome sending budget reached");return;}
    }
    const daily=await consumeRateLimit(db,request,"transactional-mail-send-budget",TRANSACTIONAL_MAIL_DAILY_LIMIT,{identity:"all",windowMs:DAY});
    if(!daily.allowed){console.warn("Account email: daily sending budget reached");return;}
    await sendBrandedAccountEmail(key,email,kind,id);
   }catch{console.error("Account email: delivery could not be completed");}
  });
 }catch{console.error("Account email: delivery could not be scheduled");}
}
