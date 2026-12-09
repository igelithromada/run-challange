import { Timestamp } from "firebase-admin/firestore";
import { activityAmount, recordActivityType, ACTIVITY_TYPES, isStrengthActivity } from "../../lib/activity";
import { parseActivityDate } from "../../lib/runData";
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
    if(!doc.exists)return NextResponse.json({item:null});
    const item=doc.data()!;
    const results:Record<string,{amount:number;minutes:number;count:number}>=Object.create(null);
    if(typeof item.endsAt==="number"&&item.endsAt>item.startsAt&&Date.now()>=item.startsAt){
      const deadline=item.endsAt+48*3600000;
      const runs=await adminDb.collection("runs").where("timestamp",">=",Timestamp.fromMillis(item.startsAt)).where("timestamp","<=",Timestamp.fromMillis(item.endsAt)).get();
      for(const row of runs.docs){
        const run=row.data();
        if(run.deleting||!Object.prototype.hasOwnProperty.call(item.members||{},run.uid)||recordActivityType(run)!==item.type)continue;
        const created=parseActivityDate(run.createdAt);
        if(!created||+created>deadline)continue;
        const amount=activityAmount(run);if(!amount)continue;
        const result=results[run.uid]??={amount:0,minutes:0,count:0};
        result.amount+=amount;result.minutes+=Math.max(0,Number(run.minuty)||0);result.count++;
      }
    }
    return NextResponse.json({item:{...item,id:doc.id,results}});
  }
  const month=params.get("month");
  let source: FirebaseFirestore.Query=col;
  if(month){
    if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return fail("Neplatný měsíc.");
    const [y,m]=month.split("-").map(Number);
    const start=Date.UTC(y,m-1,1)-86400000,end=Date.UTC(y,m,1)+86400000;
    source=source.where("startsAt",">=",start).where("startsAt","<",end);
  }else source=source.where("startsAt",">=",Date.now()-24*3600000);
  const snapshot=await source.orderBy("startsAt").get();
  return NextResponse.json({items:snapshot.docs.map(d=>({...d.data(),id:d.id}))});
 } catch(e){const a=authErrorResponse(e);return fail(a?.message||"Akce se nepodařilo načíst.",a?.status||500);}
}
export async function POST(request:Request) {
 try {
  const {adminDb,decoded,profile}=await requireUser(request);
  const b=await request.json().catch(()=>null); const uid=decoded.uid;
  if(!b||typeof b!=="object"||Array.isArray(b))return fail("Neplatná data akce.");
  const nickname=clean(profile?.data()?.nickname,80)||"Sportovec";
  const col=adminDb.collection("communityEvents");
  if(b.action==="create"||b.action==="edit"){
   const name=clean(b.name,60),place=clean(b.place,120),description=clean(b.description,300),type=clean(b.type,20);
   const startsAt=Number(b.startsAt),endsAt=Number(b.endsAt),distance=clean(b.distance,20),pace=clean(b.pace,20),repetitions=clean(b.repetitions,20);
   if(!name||!place||!ACTIVITY_TYPES.some(activity=>activity===type)||!Number.isFinite(startsAt)||startsAt<=Date.now()||startsAt>Date.now()+90*86400000)return fail("Vyplň platný název, místo a budoucí termín (nejvýše 90 dní).");
   if(!Number.isFinite(endsAt)||endsAt<=startsAt||endsAt-startsAt>24*3600000)return fail("Konec musí být po začátku, nejvýše za 24 hodin.");
   if(repetitions&&(!/^\d+$/.test(repetitions)||Number(repetitions)<1||Number(repetitions)>100000))return fail("Neplatný počet opakování.");
   const strength=isStrengthActivity(type);
   const fields={name,place,description,type,startsAt,endsAt,distance:strength?"":distance,pace:strength?"":pace,repetitions:strength?repetitions:""};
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
