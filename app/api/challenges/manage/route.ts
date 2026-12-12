import { retireMedia, attachTrackedMedia } from "../../../lib/mediaRetirement";
import { challengeToday, latestChallengeStart } from "../../../lib/challengeDates";
import { challengeKindFor, sharedChallenge } from "../../../lib/challengeMeasurement";
import { prepareCommunityNotification } from "../../../lib/notifications/community";
import { NextResponse } from "next/server";
import { FieldValue, Timestamp, type Firestore, type Transaction } from "firebase-admin/firestore";
import { requireUser, authErrorResponse } from "../../../lib/apiAuth";
import { normalizeName, normalizeDescription, isChallengeKind, isValidChallengeGoal, isValidDateOnly, normalizeActivityType, isActivityType } from "../../../lib/validation";
import { getActiveTeamMemberships } from "../../../lib/teams/server";
import { rankTeams } from "../../../lib/challenges/teams";
import { reconcileChallengesForUser } from "../../../lib/challenges/server";
import { cloudinaryPublicIdFromUrl, isUserCloudinaryPublicId } from "../../../lib/cloudinaryAdmin";

export const runtime="nodejs";
export const dynamic="force-dynamic";

const key=(name:string)=>{
  const value=name.trim().toLocaleLowerCase("cs-CZ").replace(/%/g,"%25").replace(/\//g,"%2F");
  return value==="." || value===".." ? value.replace(/\./g,"%2E") : value;
};
const startMonth=(date:string)=>date.slice(0,7);
async function requireChallengeTeam(db: Firestore, tx: Transaction, uid: string) {
  const teams = await getActiveTeamMemberships(db, uid, undefined, tx);
  if (teams.length > 1) throw new Error("CHALLENGE_MULTIPLE_TEAMS");
  if (!teams.length) throw new Error("CHALLENGE_TEAM_MEMBERSHIP");
  const team = await tx.get(db.collection("teams").doc(teams[0]));
  return { id: team.id, name: String(team.data()?.name || "Tým"), joinedAt: Timestamp.now(), result: 0, rank: 1 };
}

function challengeImage(body:any, uid:string) {
  const avatarUrl=typeof body?.avatarUrl==="string"?body.avatarUrl.trim():"";
  const avatarPublicId=typeof body?.avatarPublicId==="string"?body.avatarPublicId.trim():"";
  if (!avatarUrl && !avatarPublicId) return { avatarUrl:"", avatarPublicId:"" };
  const parsedId=cloudinaryPublicIdFromUrl(avatarUrl);
  if (!avatarUrl.startsWith("https://res.cloudinary.com/") || !avatarPublicId || !isUserCloudinaryPublicId(avatarPublicId,uid) || !parsedId || parsedId!==avatarPublicId) throw new Error("INVALID_CHALLENGE_IMAGE");
  return { avatarUrl, avatarPublicId };
}


export async function POST(request:Request){
  try{
    const {decoded,adminDb}=await requireUser(request);
    const body=await request.json().catch(()=>({}));
    const action=String(body?.action||"");
    const uid=decoded.uid;

    if(action==="refresh"){
      await reconcileChallengesForUser(adminDb,uid);
      return NextResponse.json({ok:true});
    }

    if(action==="create"){
      const name=normalizeName(body?.name), description=normalizeDescription(body?.description);
      const kind=body?.kind, activityType=normalizeActivityType(body?.activityType);
      const teamCompetition = body?.scope === "teams";
      const goal=teamCompetition ? 0 : Number(body?.goal), startDate=String(body?.startDate||""), endDate=String(body?.endDate||"");
      const image=challengeImage(body,uid);
      if(!name)return NextResponse.json({error:"Zadej název výzvy."},{status:400});
      if(!isActivityType(body?.activityType)||!isChallengeKind(kind)||challengeKindFor(activityType,kind)!==kind||(teamCompetition ? sharedChallenge(kind) : !isValidChallengeGoal(kind,goal)))return NextResponse.json({error:"Výzva má neplatný typ nebo cíl."},{status:400});
      if(!isValidDateOnly(startDate)||!isValidDateOnly(endDate)||endDate<startDate)return NextResponse.json({error:"Zadej platné datumy výzvy."},{status:400});
      const today=challengeToday();
      if(startDate<today)return NextResponse.json({error:"Výzvu nelze naplánovat do minulosti."},{status:400});
      const maxStart = latestChallengeStart(today);
      if(startDate>maxStart)return NextResponse.json({error:"Výzvu lze vytvořit nejvýše 90 dní dopředu."},{status:400});

      const userRef=adminDb.collection("users").doc(uid);
      const challenge=adminDb.collection("challenges").doc();
      const nameRef=adminDb.collection("challengeNames").doc(key(name));
      const team = await adminDb.runTransaction(async tx=>{
        // Read the creator document before updating the per-user creation state.
        const [,nameSnap]=await Promise.all([tx.get(userRef),tx.get(nameRef)]);
        if(nameSnap.exists)throw new Error("CHALLENGE_NAME_TAKEN");
        const existingSnap=await tx.get(adminDb.collection("challenges").where("createdBy","==",uid));
        const activeOrPlannedCount=existingSnap.docs.filter(d=>{
          const state=d.data()?.state;
          return !d.data()?.deleting && (state==="planned" || state==="active") && String(d.data()?.endDate || "") >= today;
        }).length;
        if(activeOrPlannedCount>=5)throw new Error("CHALLENGE_CREATE_LIMIT");
        const entry = teamCompetition ? await requireChallengeTeam(adminDb, tx, uid) : null;
        const team = entry ? { scope: "teams", teamIds: [entry.id], teamStandings: [entry] } : {};
        const attach=await attachTrackedMedia(adminDb,tx,uid,[image.avatarUrl],challenge.path);
        attach();
        tx.set(userRef,{challengeCreatedAt:Timestamp.now()},{merge:true});
        tx.create(nameRef,{challengeId:challenge.id,createdAt:Timestamp.now()});
        tx.create(challenge,{...team,name,nameKey:key(name),description,createdBy:uid,kind,activityType,goal,startDate,endDate,startMonth:startMonth(startDate),state:startDate===today?"active":"planned",participantCount:1,sharedProgress:0,avatarUrl:image.avatarUrl,avatarPublicId:image.avatarPublicId,createdAt:Timestamp.now()});
        if (!entry) tx.create(challenge.collection("participants").doc(uid),{userId:uid,joinedAt:Timestamp.now(),active:true});
        return team;
      });
      try { await reconcileChallengesForUser(adminDb, uid); }
      catch (error) { console.error("Challenge reconciliation after create failed:", error); }
      return NextResponse.json({
        ok:true,
        id:challenge.id,
        challenge:{
          id:challenge.id,...team,name,description,createdBy:uid,kind,activityType,goal,startDate,endDate,
          startMonth:startMonth(startDate),state:startDate===today?"active":"planned",
          participantCount:1,sharedProgress:0,avatarUrl:image.avatarUrl,avatarPublicId:image.avatarPublicId
        }
      });
    }

    if(action==="join" || action==="leave"){
      const challengeId=String(body?.challengeId||"");
      if(!challengeId)return NextResponse.json({error:"Chybí výzva."},{status:400});
      if(!challengeId || challengeId.includes("/"))return NextResponse.json({error:"Chybí platné ID výzvy."},{status:400});
      const ref=adminDb.collection("challenges").doc(challengeId);
      const member=ref.collection("participants").doc(uid);
      await adminDb.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(!snap.exists)throw new Error("CHALLENGE_NOT_FOUND");
        const data=snap.data()||{};
        const today=challengeToday();
        if(data.deleting || data.state==="completed" || String(data.endDate||"") < today)throw new Error("CHALLENGE_LOCKED");
        if (data.scope === "teams") {
          if (action !== "join") throw new Error("CHALLENGE_TEAM_LEAVE");
          const entry = await requireChallengeTeam(adminDb, tx, uid);
          const teamIds: string[] = data.teamIds || [];
          if (teamIds.includes(entry.id)) return;
          const standings = data.teamStandings || [];
          tx.update(ref, {
            teamIds: [...teamIds, entry.id],
            teamStandings: rankTeams([...standings, entry]),
            participantCount: teamIds.length + 1,
          });
          return;
        }
        if(action==="join"){
          const existing=await tx.get(member);
          if(existing.exists && existing.data()?.active===true)return;
          const notification = await prepareCommunityNotification(adminDb, tx, {
            recipientUid: String(data.createdBy || ""), actorUid: uid, category: "challenges", challengeId,
            title: "Nový účastník výzvy", body: `{actor} se přidal do výzvy „${data.name}“.`,
          });
          const joinedAt=Timestamp.now();
          if (notification) tx.create(adminDb.collection("notifications").doc(), notification);
          tx.set(member,{userId:uid,joinedAt,active:true,leftAt:null,result:0,targetReachedAt:null,stateNotified:{active:data.state==="active"}},{merge:true});
          tx.update(ref,{participantCount:FieldValue.increment(1)});
        }else{
          const existing=await tx.get(member);
          if(!existing.exists || existing.data()?.active!==true)return;
          const notification = await prepareCommunityNotification(adminDb, tx, {
            recipientUid: String(data.createdBy || ""), actorUid: uid, category: "challenges", challengeId,
            title: "Účastník opustil výzvu", body: `{actor} opustil výzvu „${data.name}“.`,
          });
          if (notification) tx.create(adminDb.collection("notifications").doc(), notification);
          tx.update(member,{active:false,leftAt:Timestamp.now(),result:0});
          tx.update(ref,{participantCount:FieldValue.increment(-1)});
        }
      });
      try { await reconcileChallengesForUser(adminDb,uid); }
      catch (error) { console.error("Challenge reconciliation after membership change failed:", error); }
      return NextResponse.json({ok:true});
    }

    if(action==="delete"){
      const challengeId=String(body?.challengeId||"");
      if(!challengeId || challengeId.includes("/"))return NextResponse.json({error:"Chybí platné ID výzvy."},{status:400});
      const ref=adminDb.collection("challenges").doc(challengeId);
      await adminDb.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(!snap.exists)throw new Error("CHALLENGE_NOT_FOUND");
        const data=snap.data()||{};
        if(data.createdBy!==uid)throw new Error("NOT_OWNER");
        if(data.state!=="planned" || String(data.startDate||"")<=challengeToday())throw new Error("CHALLENGE_LOCKED");
        const nameKey=String(data.nameKey||"");
        const nameRef=nameKey ? adminDb.collection("challengeNames").doc(nameKey) : null;
        const nameSnap=nameRef ? await tx.get(nameRef) : null;
        const detach=await attachTrackedMedia(adminDb,tx,uid,[],ref.path,[data.avatarUrl]);
        detach();
        retireMedia(adminDb,tx,uid,[data.avatarUrl],[]);
        tx.update(ref,{deleting:true});
        if(nameRef && nameSnap?.data()?.challengeId===challengeId) tx.delete(nameRef);
      });
      await adminDb.recursiveDelete(ref);
      return NextResponse.json({ok:true});
    }

    if(action==="edit"){
      const challengeId=String(body?.challengeId||"");
      if(!challengeId || challengeId.includes("/"))return NextResponse.json({error:"Chybí platné ID výzvy."},{status:400});
      const ref=adminDb.collection("challenges").doc(challengeId);
      const nextName=normalizeName(body?.name), nextDescription=normalizeDescription(body?.description);
      const nextKind=body?.kind, nextType=normalizeActivityType(body?.activityType);
      const nextGoal=Number(body?.goal ?? 0), nextStart=String(body?.startDate||""), nextEnd=String(body?.endDate||"");
      const image=challengeImage(body,uid);
      if(!nextName||!isActivityType(body?.activityType)||!isChallengeKind(nextKind)||challengeKindFor(nextType,nextKind)!==nextKind||!isValidDateOnly(nextStart)||!isValidDateOnly(nextEnd)||nextEnd<nextStart)return NextResponse.json({error:"Výzva má neplatné údaje."},{status:400});
      const today=challengeToday();
      if(nextStart<today)return NextResponse.json({error:"Výzvu nelze naplánovat do minulosti."},{status:400});
      const maxStart = latestChallengeStart(today);
      if(nextStart>maxStart)return NextResponse.json({error:"Výzvu lze vytvořit nejvýše 90 dní dopředu."},{status:400});
      await adminDb.runTransaction(async tx=>{
        const snap=await tx.get(ref);
        if(!snap.exists)throw new Error("CHALLENGE_NOT_FOUND");
        const data=snap.data()||{};
        if(data.createdBy!==uid)throw new Error("NOT_OWNER");
        if(data.deleting || data.state!=="planned" || String(data.startDate||"")<=challengeToday())throw new Error("CHALLENGE_LOCKED");
        const teamCompetition = data.scope === "teams";
        if (teamCompetition ? sharedChallenge(nextKind) : !isValidChallengeGoal(nextKind, nextGoal)) {
          throw new Error("CHALLENGE_INVALID_GOAL");
        }
        const attach=await attachTrackedMedia(adminDb,tx,uid,[image.avatarUrl],ref.path,[data.avatarUrl]);
        const newKey=key(nextName), oldKey=data.nameKey;
        if(newKey!==oldKey){
          const nameSnap=await tx.get(adminDb.collection("challengeNames").doc(newKey));
          if(nameSnap.exists)throw new Error("CHALLENGE_NAME_TAKEN");
          if(oldKey) tx.delete(adminDb.collection("challengeNames").doc(oldKey));
          tx.create(adminDb.collection("challengeNames").doc(newKey),{challengeId,createdAt:Timestamp.now()});
        }
        attach();
        retireMedia(adminDb,tx,uid,[data.avatarUrl],[image.avatarUrl]);
        tx.update(ref,{state:nextStart===today?"active":"planned",name:nextName,nameKey:newKey,description:nextDescription,kind:nextKind,activityType:nextType,goal:teamCompetition ? 0 : nextGoal,startDate:nextStart,endDate:nextEnd,startMonth:startMonth(nextStart),avatarUrl:image.avatarUrl,avatarPublicId:image.avatarPublicId});
      });
      try { await reconcileChallengesForUser(adminDb,uid); }
      catch(error) { console.error("Challenge reconciliation after edit failed:",error); }
      return NextResponse.json({ok:true});
    }

    return NextResponse.json({error:"Operace výzvy zatím není dostupná."},{status:400});
  }catch(error){
    const authError=authErrorResponse(error);
    if(authError)return NextResponse.json({error:authError.message},{status:authError.status});
    const m=error instanceof Error?error.message:"";
    const map:any={CHALLENGE_MULTIPLE_TEAMS:["Nejdřív si v sekci Týmy ponech jedno členství.",409],CHALLENGE_TEAM_MEMBERSHIP:["Pro přihlášení do týmové výzvy musíš být členem týmu.",403],CHALLENGE_TEAM_LEAVE:["Tým je přihlášený do konce výzvy.",409],CHALLENGE_INVALID_GOAL:["Výzva má neplatný typ nebo cíl.",400],UNAUTHORIZED:["Nejsi přihlášen.",401],CHALLENGE_NAME_TAKEN:["Výzva s tímto názvem už existuje.",409],CHALLENGE_CREATE_LIMIT:["Můžeš vytvořit nejvýše 5 aktivních nebo plánovaných výzev.",409],CHALLENGE_NOT_FOUND:["Výzva nebyla nalezena.",404],CHALLENGE_LOCKED:["Tato výzva je uzamčená.",409],INVALID_CHALLENGE_IMAGE:["Obrázek výzvy není platný.",400],NOT_OWNER:["Tuto výzvu může upravovat nebo mazat jen její autor.",403]};
    const [msg,status]=map[m]||["Operaci výzvy se nepodařilo dokončit.",500];
    console.error("POST /api/challenges/manage:",error);
    return NextResponse.json({error:msg},{status});
  }
}