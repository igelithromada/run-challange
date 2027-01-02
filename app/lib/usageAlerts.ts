import webpush from "web-push";
import {chatPushReady} from "./chatPush";
import {isValidPushSubscription} from "./validation";
import {createHash,randomUUID} from "node:crypto";
import {PRIVACY_CONTACT_EMAIL} from "./privacyContact";
import {brandedEmail} from "./passwordResetMail";
import type {Firestore} from "firebase-admin/firestore";
import {PHOTO_LIMITS,photoKind} from "./photoLimits";
import {collectServiceUsage} from "./serviceUsageServer";
import {FIRESTORE_LIMITS,type ServiceUsage} from "./serviceUsage";

function usageMailConfig(){
 // Reuse the production Resend key and verified account-mail sender; no
 // duplicated credentials or different provider are necessary.
 const key=process.env.RESEND_API_KEY?.trim()||process.env.PASSWORD_RESET_RESEND_API_KEY?.trim();
 const from=process.env.USAGE_ALERT_FROM?.trim()||"Dolní Lhota v pohybu <"+PRIVACY_CONTACT_EMAIL+">";
 const to=process.env.USAGE_ALERT_TO?.trim();
 if(process.env.NEXT_PUBLIC_FIREBASE_E2E==="1"||!key||!to||to.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to))return null;
 return {key,from,to};
}

export function usageEmailConfigured(){return usageMailConfig()!==null;}
export function usageEmailRecipient(){return usageMailConfig()?.to??null;}

const usageAdminUrl="https://dolnilhotavpohybu.cz/admin";
async function sendUsageEmail(subject:string,heading:string,body:string,footer:string,idempotencyKey:string){
 const config=usageMailConfig();
 if(!config)throw new Error("E-mailová upozornění nejsou nastavena.");
 const content=brandedEmail({heading,body,button:"Otevřít administraci",link:usageAdminUrl,footer});
 const response=await fetch("https://api.resend.com/emails",{
  method:"POST",headers:{Authorization:"Bearer "+config.key,"Content-Type":"application/json","Idempotency-Key":idempotencyKey},
  body:JSON.stringify({from:config.from,to:[config.to],subject,reply_to:PRIVACY_CONTACT_EMAIL,...content}),
  signal:AbortSignal.timeout(8000)
 });
 if(!response.ok)throw new Error("Odeslání upozornění na spotřebu selhalo: "+response.status);
}

export async function sendUsageTestEmail(){
 await sendUsageEmail("Dolní Lhota v pohybu – test upozornění na limity","Zkušební upozornění",
  "Toto je zkušební e-mail z administrace. Nejde o skutečné překročení limitu.",
  "Automatická kontrola Firestore a Cloudinary probíhá jednou denně. Upozornění dostaneš při dosažení 70, 85 nebo 95 % limitu nebo při nedostupnosti metrik.",
  "usage-test-"+randomUUID());
}
export function usageWarnings(data:ServiceUsage){
 const entries=[{name:"Firestore – čtení",used:data.firestore?.reads,limit:FIRESTORE_LIMITS.reads},{name:"Firestore – zápisy",used:data.firestore?.writes,limit:FIRESTORE_LIMITS.writes},{name:"Firestore – mazání",used:data.firestore?.deletes,limit:FIRESTORE_LIMITS.deletes},{name:"Cloudinary – kredity",used:data.cloudinary?.credits,limit:data.cloudinary?.limit}];
 return entries.flatMap(e=>{
  if(typeof e.used!=="number"||typeof e.limit!=="number"||e.limit<=0)return [];
  const percent=e.used/e.limit*100;
  const level=percent>=95?95:percent>=85?85:percent>=70?70:0;
  return level?[{name:e.name,percent,level}]:[];
 });
}
export async function checkUsageAlerts(db:Firestore){
 const data=await collectServiceUsage(new Date());
 const warnings=usageWarnings(data);
 const missing=Boolean(data.firestoreIssue||!data.firestore||!data.cloudinary||data.cloudinary.credits===null||[data.firestore?.reads,data.firestore?.writes,data.firestore?.deletes].some(v=>typeof v!=="number"));
 const configured=usageEmailConfigured();
 const day=data.checkedAt.slice(0,10);
 const ref=db.collection("appSettings").doc("usageAlertStatus");
 const previous=(await ref.get()).data();
 const signature=JSON.stringify({warnings:warnings.map(w=>[w.name,w.level]),missing});
 const shouldSend=configured&&(warnings.length>0||missing)&&(previous?.sentDay!==day||previous?.sentSignature!==signature);
 let sent=false;
 let pushSent=0;
 let pushFailed=0;
 const alertNeeded=warnings.length>0||missing;
 if(alertNeeded&&chatPushReady()&&(previous?.pushDay!==day||previous?.pushSignature!==signature)){
  const admins=await db.collection("users").where("role","==","admin").get();
  for(const admin of admins.docs){
   if(admin.data().blocked||admin.data().deleting)continue;
   const devices=await db.collection("adminUsagePushDevices").where("uid","==",admin.id).limit(10).get();
   for(const device of devices.docs){
    const subscription=device.data().subscription;
    if(!isValidPushSubscription(subscription))continue;
    try{
     await webpush.sendNotification(subscription,JSON.stringify({title:"Spotřeba služeb – administrace",body:warnings.length?warnings.map(w=>w.name+" "+Math.round(w.percent)+" %").join(" · "):"Některé metriky nejsou dostupné.",tag:"admin-usage",url:"/admin"}),{vapidDetails:{subject:process.env.VAPID_SUBJECT!.trim(),publicKey:process.env.VAPID_PUBLIC_KEY!.trim(),privateKey:process.env.VAPID_PRIVATE_KEY!.trim()},TTL:86400,timeout:4000,topic:"admin-usage"});
     pushSent++;
    }catch(error){
     if(error instanceof webpush.WebPushError&&(error.statusCode===404||error.statusCode===410))await device.ref.delete({lastUpdateTime:device.updateTime}).catch(()=>{});
     else pushFailed++;
    }
   }
  }
  if(pushSent&&!pushFailed)await ref.set({pushDay:day,pushSignature:signature,lastPushAt:data.checkedAt},{merge:true});
 }
 if(shouldSend){
  const key=createHash("sha256").update(day+signature).digest("hex");
  const lines=warnings.map(w=>w.name+": "+w.percent.toFixed(1)+" %");
  if(missing)lines.push("Některé metriky nejsou dostupné. Zkontroluj administraci; nejde o potvrzení nízké spotřeby.");
  try{
   await sendUsageEmail("Dolní Lhota v pohybu – upozornění na spotřebu",
    warnings.length?"Upozornění na spotřebu":"Nedostupné údaje o spotřebě",
    lines.join("\n"),"Podrobnosti a aktuální spotřebu najdeš v administraci v sekci Služby.",key);
   sent=true;
  }catch{console.warn("Usage alert: email delivery could not be completed");}

 }
 await ref.set({checkedAt:data.checkedAt,configured,missing,warnings,...(sent?{sentDay:day,sentSignature:signature,lastSentAt:data.checkedAt}:{})},{merge:true});
 return {configured,sent,pushSent,pushFailed,warnings:warnings.length,missing};
}


/** Inspect newly uploaded registry entries, not the entire Cloudinary inventory.
 * Cursor advances only after successful delivery (or a batch with no violations).
 * Older untyped uploads are inspected manually in the inventory. */
export async function checkPhotoSizeAlerts(db:Firestore){
 const ref=db.collection("appSettings").doc("photoSizeAlertStatus");
 const previous=(await ref.get()).data();
 const cutoff=previous?.cursorAt;
 let query=db.collection("mediaUploads").orderBy("uploadedAt").orderBy("__name__").limit(100);
 if(cutoff&&typeof previous?.cursorId==="string")query=query.startAfter(cutoff,previous.cursorId);
 const snapshot=await query.get();
 if(snapshot.empty)return {checked:0,oversized:0};
 const oversized=snapshot.docs.filter(doc=>{
  const d=doc.data();return typeof d.bytes==="number"&&d.bytes>PHOTO_LIMITS[photoKind(d.kind)].bytes&&d.state!=="deleted";
 });
 const last=snapshot.docs[snapshot.docs.length-1];
 let sent=0,failed=0;
 if(oversized.length){
  if(!chatPushReady())return {checked:snapshot.size,oversized:oversized.length,pending:true};
  const admins=await db.collection("users").where("role","==","admin").get();
  for(const admin of admins.docs){
   if(admin.data().blocked||admin.data().deleting)continue;
   const devices=await db.collection("adminUsagePushDevices").where("uid","==",admin.id).limit(10).get();
   for(const device of devices.docs){
    const subscription=device.data().subscription;if(!isValidPushSubscription(subscription))continue;
    try{
     await webpush.sendNotification(subscription,JSON.stringify({title:"Nadlimitní fotografie",body:oversized.length+" nových souborů překračuje limit komprese. Zkontroluj inventuru obrázků.",tag:"admin-photo-size",url:"/admin"}),{vapidDetails:{subject:process.env.VAPID_SUBJECT!.trim(),publicKey:process.env.VAPID_PUBLIC_KEY!.trim(),privateKey:process.env.VAPID_PRIVATE_KEY!.trim()},TTL:86400,timeout:4000,topic:"admin-photo-size"});
     sent++;
    }catch(error){
     if(error instanceof webpush.WebPushError&&(error.statusCode===404||error.statusCode===410))await device.ref.delete({lastUpdateTime:device.updateTime}).catch(()=>{});
     else failed++;
    }
   }
  }
  if(!sent||failed)return {checked:snapshot.size,oversized:oversized.length,pending:true};
 }
 await ref.set({cursorAt:last.data().uploadedAt,cursorId:last.id,checkedAt:new Date().toISOString(),...(sent?{lastPushAt:new Date().toISOString()}:{} )},{merge:true});
 return {checked:snapshot.size,oversized:oversized.length,sent};
}

