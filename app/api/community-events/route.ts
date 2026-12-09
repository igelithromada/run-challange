import { NextResponse } from "next/server";
import { requireUser, authErrorResponse } from "../../lib/apiAuth";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const fail = (error:string,status=400) => NextResponse.json({error},{status});
const clean = (v:unknown,n:number) => typeof v==="string"?v.trim().slice(0,n):"";
export async function GET(request:Request) {
 try {
  const {adminDb}=await requireUser(request);
  const params=new URL(request.url).searchParams;
  const col=adminDb.collection("communityEvents");
  const id=params.get("id");
  if(id){
    if(!/^[A-Za-z0-9_-]{1,128}$/.test(id))return fail("Neplatná akce.");
    const doc=await col.doc(id).get();
    return NextResponse.json({item:doc.exists?{...doc.data(),id:doc.id}:null});
  }
  const month=params.get("month");
  let source: FirebaseFirestore.Query=col;
  if(month){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return fail("Neplatný měsíc.");
    const [y,m]=month.split("-").map(Number);
    const start=Date.UTC(y,m-1,1)-86400000,end=Date.UTC(y,m,1)+86400000;
    source=source.where("startsAt",">=",start).where("startsAt","<",end);
  }else source=source.where("startsAt",">=",Date.now());
  const snapshot=await source.orderBy("startsAt").get();
  return NextResponse.json({items:snapshot.docs.map(d=>({...d.data(),id:d.id}))});
 } catch(e){const a=authErrorResponse(e);return fail(a?.message||"Akce se nepodařilo načíst.",a?.status||500);}
}
export async function POST(request:Request) {
 try {
  const {adminDb,decoded,profile}=await requireUser(request);
  const b=await request.json(); const uid=decoded.uid;
  const nickname=clean(profile?.data()?.nickname,80)||"Sportovec";
  const col=adminDb.collection("communityEvents");
  if(b.action==="create"||b.action==="edit"){
   const name=clean(b.name,60),place=clean(b.place,120),description=clean(b.description,300),type=clean(b.type,20);
   const startsAt=Number(b.startsAt),distance=clean(b.distance,20),pace=clean(b.pace,20);
   if(!name||!place||!["běh","chůze","dřepy","kliky"].includes(type)||!Number.isFinite(startsAt)||startsAt<=Date.now()||startsAt>Date.now()+90*86400000)return fail("Vyplň platný název, místo a budoucí termín (nejvýše 90 dní).");
   const fields={name,place,description,type,startsAt,distance,pace};
   if(b.action==="create"){await col.add({...fields,owner:uid,author:nickname,members:{[uid]:nickname}});return NextResponse.json({ok:true});}
   if(typeof b.id!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(b.id))return fail("Neplatná akce.");
   const ref=col.doc(b.id);
   const ok=await adminDb.runTransaction(async tx=>{const s=await tx.get(ref);if(!s.exists||s.data()?.owner!==uid||s.data()?.startsAt<=Date.now())return false;tx.update(ref,fields);return true;});
   return ok?NextResponse.json({ok:true}):fail("Akci nelze upravit.",403);
  }
  if(typeof b.id!=="string"||! /^[A-Za-z0-9_-]{1,128}$/.test(b.id)||!["join","leave","cancel"].includes(b.action))return fail("Neplatná operace.");
  const ref=col.doc(b.id);
  const ok=await adminDb.runTransaction(async tx=>{
   const s=await tx.get(ref),d=s.data();if(!d||d.startsAt<=Date.now())return false;
   if(b.action==="cancel"){if(d.owner!==uid)return false;tx.delete(ref);return true;}
   const members={...(d.members||{})};
   if(b.action==="join"){if(Object.keys(members).length>=200&&!members[uid])return false;members[uid]=nickname;}
   else {if(d.owner===uid)return false;delete members[uid];}
   tx.update(ref,{members});return true;
  });
  return ok?NextResponse.json({ok:true}):fail("Operaci nelze provést.",409);
 } catch(e){const a=authErrorResponse(e);return fail(a?.message||"Akci se nepodařilo uložit.",a?.status||500);}
}
