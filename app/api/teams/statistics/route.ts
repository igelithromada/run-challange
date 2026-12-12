import {requireUser,authErrorResponse} from "../../../lib/apiAuth";
import {periodStart,teamSummary,type Period,type TeamActivity,type TeamPeriodMember} from "../../../lib/teams/standings";
import type {ChallengeData} from "../../../types";
import type {Firestore} from "firebase-admin/firestore";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function summarize(db:Firestore,id:string,period:Period,now:Date){
 const ref=db.collection("teams").doc(id);
 const [team, members, rows, challengeDocs] = await Promise.all([
   ref.get(),
   ref.collection("members").where("active", "==", true).select("userId", "active").get(),
   ref.collection("activityContributions").select("userId", "type", "km", "repetitions", "minutes", "timestamp", "createdAt").get(),
   db.collection("challenges").where("teamIds", "array-contains", id)
     .select("deleting", "scope", "name", "kind", "state", "startDate", "endDate", "teamStandings").get(),
 ]);
 if(!team.exists||team.data()?.deleting)return null;
 const contributions=rows.docs.map(d=>({id:d.id,...d.data()}) as TeamActivity & {id:string});
 // Recover exact dates and times from existing runs without changing stored history.
 const missing=contributions.filter(r=>!r.timestamp);
 for(let i=0;i<missing.length;i+=100){const group=missing.slice(i,i+100);const snapshots=await db.getAll(...group.map(r=>db.collection("runs").doc(r.id)),{fieldMask:["timestamp","minuty","deleting"]});for(const [index,snapshot] of snapshots.entries()){const run=snapshot.data();if(run&&!run.deleting){group[index].timestamp=run.timestamp;group[index].minutes=run.minuty;}}}
 const summary=teamSummary(contributions,members.docs.map(d=>({...d.data(),userId:d.id}) as TeamPeriodMember),period,now);
 const start = periodStart(period, now);
 const challenges = challengeDocs.docs.flatMap(doc => {
   const challenge = doc.data() as ChallengeData;
   const standings = challenge.teamStandings || [];
   const entry = standings.find(team => team.id === id);
   if (challenge.scope !== "teams" || challenge.deleting || !entry || challenge.endDate < start) return [];
   return [{
     id: doc.id, name: challenge.name, kind: challenge.kind, state: challenge.state,
     startDate: challenge.startDate, result: entry.result, rank: entry.rank,
     teamCount: standings.length,
   }];
 }).sort((a, b) => b.startDate.localeCompare(a.startDate) || a.name.localeCompare(b.name, "cs"));
 return {id,name:String(team.data()?.name||"Tým"),...summary,challenges};
}
export async function GET(request:Request){
 try{
 const {adminDb}=await requireUser(request);
 const params=new URL(request.url).searchParams,id=params.get("id"),period=params.get("period")||"month";
 if(!["week","month","all"].includes(period)||!id||id.includes("/")||id==="."||id==="..")return Response.json({error:"Neplatný výběr."},{status:400});
 const now=new Date();
 return Response.json({data:await summarize(adminDb,id,period as Period,now)},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){const a=authErrorResponse(error);return Response.json({error:a?.message||"Týmové výsledky se nepodařilo načíst."},{status:a?.status||500});}
}
