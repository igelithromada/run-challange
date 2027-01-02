import { reconcileTeamChallenge } from "./teams";
import { activityAmount, recordActivityType } from "../activity";
import { isActivityType } from "../validation";
import { parseActivityDate } from "../runData";
import { notifyChallengeState } from "../notifications/community";
import { Timestamp, type Firestore, type QueryDocumentSnapshot } from "firebase-admin/firestore";

const pragueFormatter = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Prague",year:"numeric",month:"2-digit",day:"2-digit"});
function pragueDate(value: unknown): string {
  const date = value instanceof Date ? value : value instanceof Timestamp ? value.toDate() : new Date(value as any);
  const parts = pragueFormatter.formatToParts(date);
  const get=(type:string)=>parts.find(p=>p.type===type)?.value||"";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

function inPeriod(date:string,start:string,end:string){return date>=start&&date<=end;}

async function calculateParticipantResult(adminDb:Firestore, challenge:any, participant:any, transaction?:any) {
  const userId=String(participant.userId||"");
  if(!userId)return {result:0,targetReachedAt:null};
  // Keep legacy string timestamps eligible; project only fields needed for scoring.
  const runsQuery=adminDb.collection("runs").where("uid","==",userId).select("timestamp","type","activityType","km","repetitions","deleting");
  const read = <T>(ref: { get(): Promise<T> }): Promise<T> => transaction ? transaction.get(ref) : ref.get();
  const runsSnap = await read(runsQuery);
  const joinedMillis=parseActivityDate(participant.joinedAt)?.getTime() ?? 0;
  const now=Date.now();
  const values=runsSnap.docs.flatMap((d:any)=>{
    const data=d.data(), timestamp=data.timestamp;
    if(data.deleting || recordActivityType(data)!==challenge.activityType)return [];
    const date=parseActivityDate(timestamp);
    if(!date)return [];
    const millis=date.getTime();
    if(millis>now||millis<joinedMillis)return [];
    const day=pragueDate(date);
    if(!inPeriod(day,challenge.startDate,challenge.endDate))return [];
    return [{id:d.id,data,millis,day,amount:activityAmount(data)}];
  }).sort((a:any,b:any)=>a.millis-b.millis);
  let result=0,targetReachedAt:any=null;
  const goal=Number(challenge.goal||0);
  if(challenge.kind==="distance"||challenge.kind==="sharedDistance"||challenge.kind==="repetitions"||challenge.kind==="sharedRepetitions"){
    result=values.reduce((sum:number,item:any)=>sum+item.amount,0);
    if((challenge.kind==="distance"||challenge.kind==="repetitions")&&result>=goal){
      let sum=0;
      for(const item of values){sum+=item.amount;if(sum>=goal){targetReachedAt=item.data.timestamp;break;}}
    }
  } else if(challenge.kind==="activities"){
    result=values.length;
    if(result>=goal)targetReachedAt=values[goal-1]?.data.timestamp||null;
  } else if(challenge.kind==="activeDays"){
    const days=[...new Set(values.map((item:any)=>item.day))];
    result=days.length;
    if(result>=goal){
      const targetDay=days[goal-1];
      targetReachedAt=values.find((item:any)=>item.day===targetDay)?.data.timestamp||null;
    }
  }
  return {result,targetReachedAt};
}

export async function reconcileChallengesForUser(adminDb:any, userId:string, activityOnly=false) {
  const today=pragueDate(new Date());
  const lifecycle=await adminDb.collection("challenges").where("state","in",["planned","active"]).get();
  for(const challengeDoc of lifecycle.docs){
    const data=challengeDoc.data()||{};
    if (!data.deleting && ((data.state==="planned" && String(data.startDate||"")<=today) || String(data.endDate||"")<today)) {
      await reconcileChallengeState(adminDb,challengeDoc.id);
    }
  }
  // Reuse the lifecycle snapshot. The per-participant transaction rechecks the current state.
  for(const challengeDoc of lifecycle.docs){
    const challenge=challengeDoc.data()||{};
    if(challenge.deleting || String(challenge.startDate||"") > today || String(challenge.endDate||"") < today)continue;
    if(!isActivityType(challenge.activityType))continue;
    if (challenge.scope === "teams") {
      if(challenge.state==="planned")continue; // Already reconciled above when due.
      await reconcileTeamChallenge(adminDb, challengeDoc.ref);
      continue;
    }
    const recalculate = async (memberId:string) => {
      const memberRef=challengeDoc.ref.collection("participants").doc(memberId);
      return await adminDb.runTransaction(async (tx:any) => {
        const [currentChallenge, member]=await Promise.all([tx.get(challengeDoc.ref),tx.get(memberRef)]);
        const current=currentChallenge.data();
        if(!current || current.deleting || current.state!=="active" || member.data()?.active!==true)return false;
        // Reading runs inside the transaction prevents an older calculation
        // overwriting a result after an activity or membership changes.
        const calculated=await calculateParticipantResult(adminDb,current,{...member.data(),userId:memberId},tx);
        const previous=member.data();
        const millis=(value:unknown)=>parseActivityDate(value)?.getTime() ?? null;
        if(Number(previous?.result||0)!==calculated.result || millis(previous?.targetReachedAt)!==millis(calculated.targetReachedAt)) tx.set(memberRef,calculated,{merge:true});
        return true;
      });
    };
    if(challenge.kind==="sharedDistance"||challenge.kind==="sharedRepetitions"){
      if(activityOnly) {
        if(!await recalculate(userId))continue;
      } else {
        const members=await challengeDoc.ref.collection("participants").where("active","==",true).get();
        for(const member of members.docs)await recalculate(member.id);
      }
      await adminDb.runTransaction(async (tx:any) => {
        const [currentChallenge,members]=await Promise.all([
          tx.get(challengeDoc.ref),
          tx.get(challengeDoc.ref.collection("participants").where("active","==",true)),
        ]);
        const current=currentChallenge.data();
        if(!current || current.deleting || current.state!=="active")return;
        const shared=members.docs.reduce((sum:number,p:any)=>sum+Number(p.data().result||0),0);
        if(Number(current.sharedProgress||0)!==shared || current.participantCount!==members.size) tx.update(challengeDoc.ref,{sharedProgress:shared,participantCount:members.size});
      });
    }else{
      await recalculate(userId);
    }
  }
}

/** Complete ordinary community challenges atomically, including all source
 * activity reads. Concurrent finalizers can no longer overwrite a completed
 * challenge or publish ranks calculated against different activity revisions.
 * Large legacy events keep the existing paged finalization path. */
async function finalizeCommunityChallenge(db:Firestore,challengeId:string,today:string) {
  const ref=db.collection("challenges").doc(challengeId);
  return db.runTransaction(async tx=>{
    const current=await tx.get(ref),challenge=current.data();
    if(!challenge||challenge.deleting||challenge.state==="completed"||challenge.scope==="teams"||challenge.endDate>=today)return "done";
    if(challenge.state!=="planned"&&challenge.state!=="active")return "done";
    const participants=await tx.get(ref.collection("participants").where("active","==",true));
    if(participants.size>450)return "large";
    const finalized:{doc:QueryDocumentSnapshot;result:number;targetReachedAt:unknown}[]=[];
    for(let offset=0;offset<participants.docs.length;offset+=12){
      const group=await Promise.all(participants.docs.slice(offset,offset+12).map(async doc=>{
        const measured=await calculateParticipantResult(db,challenge,{...doc.data(),userId:doc.id},tx);
        return {doc,result:measured.result,targetReachedAt:measured.targetReachedAt};
      }));
      finalized.push(...group);
    }
    const now=Timestamp.now(),goal=Number(challenge.goal||0);
    if(challenge.kind==="sharedDistance"||challenge.kind==="sharedRepetitions"){
      const shared=finalized.reduce((sum,p)=>sum+p.result,0);
      for(const p of finalized)tx.set(p.doc.ref,{result:p.result,targetReachedAt:p.targetReachedAt||null,finalResult:p.result,finalizedAt:now},{merge:true});
      tx.update(ref,{state:"completed",notificationPending:true,completedAt:now,sharedProgress:shared,goalReached:shared>=goal});
    }else{
      finalized.sort((a,b)=>b.result-a.result||
        (parseActivityDate(a.targetReachedAt)?.getTime()??Number.MAX_SAFE_INTEGER)-(parseActivityDate(b.targetReachedAt)?.getTime()??Number.MAX_SAFE_INTEGER)||
        a.doc.id.localeCompare(b.doc.id));
      for(const [index,p] of finalized.entries())tx.set(p.doc.ref,{result:p.result,targetReachedAt:p.targetReachedAt||null,finalResult:p.result,finalRank:index+1,finalizedAt:now},{merge:true});
      tx.update(ref,{state:"completed",notificationPending:true,completedAt:now,winnerId:finalized[0]?.doc.id??null,goalReached:finalized.some(p=>p.result>=goal)});
    }
    return "done";
  });
}

export async function reconcileChallengeState(adminDb:any, challengeId:string) {
  const ref=adminDb.collection("challenges").doc(challengeId);
  const snap=await ref.get();
  if(!snap.exists)return;
  const challenge=snap.data()||{};
  if(challenge.deleting)return;
  if (challenge.scope === "teams") {
    await reconcileTeamChallenge(adminDb, ref);
    return;
  }
  const today=pragueDate(new Date());

  if((challenge.state==="planned" || challenge.state==="active") && challenge.startDate<=today && challenge.endDate>=today) {
    if(challenge.state==="planned")await adminDb.runTransaction(async (tx:any)=>{
      const latest=await tx.get(ref),data=latest.data();
      if(data?.state==="planned"&&!data.deleting&&data.startDate<=today&&data.endDate>=today)tx.update(ref,{state:"active",notificationPending:true});
    });
  }

  if((challenge.state==="planned" || challenge.state==="active") && challenge.endDate<today) {
    if(await finalizeCommunityChallenge(adminDb,challengeId,today)!=="large"){
      await notifyChallengeState(adminDb,challengeId);
      return;
    }
    const participants=await ref.collection("participants").where("active","==",true).get();
    // Bound concurrent historical queries without truncating participant results.
    const finalized=[];
    for(let offset=0;offset<participants.docs.length;offset+=20){
      const group=await Promise.all(participants.docs.slice(offset,offset+20).map(async (d: QueryDocumentSnapshot)=>{
        const data=d.data()||{};
        const calculated=await calculateParticipantResult(adminDb,challenge,{...data,userId:d.id});
        return {doc:d,data:{...data,...calculated}};
      }));
      finalized.push(...group);
    }
    if(challenge.kind==="sharedDistance"||challenge.kind==="sharedRepetitions") {
      const shared=finalized.reduce((sum:number,p:any)=>sum+Number(p.data.result||0),0);
      for(let start=0;start<finalized.length;start+=450){
        const batch=adminDb.batch();
        for(const p of finalized.slice(start,start+450)){
          batch.set(p.doc.ref,{result:Number(p.data.result||0),targetReachedAt:p.data.targetReachedAt||null,finalResult:Number(p.data.result||0),finalizedAt:Timestamp.now()},{merge:true});
        }
        if(start + 450 >= finalized.length) batch.update(ref,{state:"completed",notificationPending:true,completedAt:Timestamp.now(),sharedProgress:shared,goalReached:shared>=Number(challenge.goal||0)});
        await batch.commit();
      }
      if(finalized.length===0) await ref.update({state:"completed",notificationPending:true,completedAt:Timestamp.now(),sharedProgress:0,goalReached:false});
    } else {
      const target=Number(challenge.goal||0);
      const all=finalized.map((p:any)=>({id:p.doc.id,...p.data})).sort((a:any,b:any)=>{
        const diff=Number(b.result||0)-Number(a.result||0);
        if(diff!==0)return diff;
        const ta=parseActivityDate(a.targetReachedAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        const tb=parseActivityDate(b.targetReachedAt)?.getTime() ?? Number.MAX_SAFE_INTEGER;
        if(ta!==tb)return ta-tb;
        return String(a.id).localeCompare(String(b.id));
      });
      const reached=all.filter((p:any)=>Number(p.result||0)>=target);
      const winner=(reached[0]||all[0])?.id||null;
      const participantsById = new Map<string, QueryDocumentSnapshot>(participants.docs.map((d: QueryDocumentSnapshot) => [d.id,d]));
      const finalRanks = new Map<string, number>();
      all.forEach((item:any,index:number)=>finalRanks.set(String(item.id), index + 1));
      for(let start=0;start<all.length;start+=450){
        const batch=adminDb.batch();
        for(const p of all.slice(start,start+450)){
          const original=participantsById.get(p.id);
          if(!original)continue;
          const rank = finalRanks.get(String(p.id)) || 0;
          batch.set(original.ref,{result:Number(p.result||0),targetReachedAt:p.targetReachedAt||null,finalResult:Number(p.result||0),finalRank:rank,finalizedAt:Timestamp.now()},{merge:true});
        }
        if(start + 450 >= all.length) batch.update(ref,{state:"completed",notificationPending:true,completedAt:Timestamp.now(),winnerId:winner,goalReached:reached.length>0});
        await batch.commit();
      }
      if(all.length===0) await ref.update({state:"completed",notificationPending:true,completedAt:Timestamp.now(),winnerId:null,goalReached:false});
    }
  }
  await notifyChallengeState(adminDb, challengeId);
}
