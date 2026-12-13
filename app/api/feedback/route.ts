import { NextResponse } from "next/server";
import { requireUser, requireAdmin, authErrorResponse } from "../../lib/apiAuth";
import {isFeedbackKind,feedbackMessage} from "../../lib/feedbackKinds";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const fail=(error:unknown)=>{const a=authErrorResponse(error);return NextResponse.json({error:a?.message||"Operaci se nepodařilo dokončit."},{status:a?.status||500});};
export async function POST(request:Request){
 try{
 const {decoded,adminDb,profile}=await requireUser(request);
 if(!profile?.exists)return NextResponse.json({error:"Nejdříve dokonči registraci."},{status:403});
 const b=await request.json().catch(()=>null);
 const message=feedbackMessage(b?.message);
 if(!isFeedbackKind(b?.kind)||!message)return NextResponse.json({error:"Vyplň podnět do 500 znaků."},{status:400});
 const day=new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Prague",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
 const counter=adminDb.collection("feedbackLimits").doc(decoded.uid);
 const item=adminDb.collection("feedback").doc();
 const ok=await adminDb.runTransaction(async tx=>{
 const snap=await tx.get(counter);const count=snap.data()?.day===day?Number(snap.data()?.count||0):0;
 if(count>=3)return false;
 tx.set(counter,{day,count:count+1});
 tx.set(item,{uid:decoded.uid,nickname:String(profile.data()?.nickname||"").slice(0,100),kind:b.kind,message,status:"new",createdAt:Date.now(),page:b.kind==="bug"?String(b.page||"").slice(0,150):"",device:b.kind==="bug"?(request.headers.get("user-agent")||"").slice(0,300):""});
 return true;
 });
 return NextResponse.json(ok?{ok:true}:{error:"Dnes už byly odeslány tři podněty."},{status:ok?200:429});
 }catch(e){return fail(e);}
}
export async function GET(request:Request){
 try{const {adminDb}=await requireAdmin(request);const snap=await adminDb.collection("feedback").orderBy("createdAt","desc").limit(100).get();return NextResponse.json({items:snap.docs.map(d=>({id:d.id,...d.data()}))});}catch(e){return fail(e);}
}
export async function PATCH(request:Request){
 try{const {adminDb}=await requireAdmin(request);const b=await request.json().catch(()=>null);if(typeof b?.id!=="string"||! /^[A-Za-z0-9]{20}$/.test(b.id)||!["new","reviewed","resolved","rejected"].includes(b.status))return NextResponse.json({error:"Neplatný podnět."},{status:400});await adminDb.collection("feedback").doc(b.id).update({status:b.status});return NextResponse.json({ok:true});}catch(e){return fail(e);}
}
