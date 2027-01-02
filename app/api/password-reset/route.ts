import {after} from "next/server";
import {getAdminServices} from "../../lib/firebaseAdmin";
import {consumeRateLimit} from "../../../lib/rateLimit";
import {brandedResetLink,sendBrandedResetEmail} from "../../lib/passwordResetMail";
import {TRANSACTIONAL_MAIL_DAILY_LIMIT} from "../../lib/accountMail";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=30;

const accepted=()=>Response.json({ok:true,delivery:"resend"},{headers:{"Cache-Control":"no-store"}});
const limited=(seconds:number)=>Response.json({error:"Příliš mnoho pokusů. Zkus to později."},{status:429,headers:{"Cache-Control":"no-store","Retry-After":String(seconds)}});
function code(error:unknown){return error&&typeof error==="object"&&"code" in error?error.code:undefined;}

export async function POST(request:Request){
 // Reject cross-site form submits and oversized payloads. The client sends JSON.
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin)return Response.json({error:"Neplatný požadavek."},{status:403});
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")||Number(request.headers.get("content-length")||0)>2048)return Response.json({error:"Neplatný požadavek."},{status:400});
 const raw=await request.text().catch(()=>"");
 if(raw.length>2048)return Response.json({error:"Neplatný požadavek."},{status:400});
 let body:unknown;
 try{body=JSON.parse(raw);}catch{return Response.json({error:"Neplatný požadavek."},{status:400});}
 const input=body&&typeof body==="object"&&"email" in body?body.email:null;
 const email=typeof input==="string"?input.trim().toLowerCase():"";
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))return Response.json({error:"E-mail nemá platný formát."},{status:400});

 // Resend is the sole delivery provider; Firebase only issues the action code.
 const key=process.env.PASSWORD_RESET_RESEND_API_KEY?.trim();
 if(!key){
  console.error("Password reset: delivery is not configured");
  return Response.json({error:"Obnovení hesla je dočasně nedostupné."},{status:503,headers:{"Cache-Control":"no-store"}});
 }
 try{
  const {adminAuth,adminDb}=getAdminServices();
  const ip=await consumeRateLimit(adminDb,request,"password-reset-ip",6);
  if(!ip.allowed)return limited(ip.retryAfterSeconds);
  const recipient=await consumeRateLimit(adminDb,request,"password-reset-recipient",3,{identity:email});
  if(!recipient.allowed)return limited(recipient.retryAfterSeconds);

  // The HTTP response is independent of account existence and provider delivery.
  // Never log recipient addresses, generated links, codes, credentials or body.
  after(async()=>{
   try{
    const generated=await adminAuth.generatePasswordResetLink(email);
    const link=brandedResetLink(generated);
    const daily=await consumeRateLimit(adminDb,request,"password-reset-send-budget",75,{identity:"all",windowMs:24*60*60*1000});
    if(!daily.allowed){console.warn("Password reset: daily sending budget reached");return;}
    const total=await consumeRateLimit(adminDb,request,"transactional-mail-send-budget",TRANSACTIONAL_MAIL_DAILY_LIMIT,{identity:"all",windowMs:24*60*60*1000});
    if(!total.allowed){console.warn("Password reset: combined daily sending budget reached");return;}
    await sendBrandedResetEmail(key,email,link);
   }catch(error){
    if(code(error)==="auth/user-not-found"||code(error)==="auth/user-disabled")return;
    console.error("Password reset: delivery could not be completed");
   }
  });
  return accepted();
 }catch{
  console.error("Password reset: request could not be accepted");
  return Response.json({error:"Žádost se nepodařilo přijmout. Zkus to později."},{status:503,headers:{"Cache-Control":"no-store"}});
 }
}
