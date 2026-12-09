import {requireUser,authErrorResponse} from "../../../lib/apiAuth";
import {teamSummary,type Period,type TeamActivity,type TeamPeriodMember} from "../../../lib/teams/standings";
import type {Firestore} from "firebase-admin/firestore";
export const runtime="nodejs";
export const dynamic="force-dynamic";
async function summarize(db:Firestore,id:string,period:Period,now:Date,detail=false){
 const ref=db.collection("teams").doc(id);
 const [team,members,rows]=await Promise.all([ref.get(),ref.collection("members").where("active","==",true).select("userId","active").get(),ref.collection("activityContributions").select("userId","type","km","repetitions","minutes","timestamp","createdAt").get()]);
 if(!team.exists||team.data()?.deleting)return null;
 const contributions=rows.docs.map(d=>({id:d.id,...d.data()}) as TeamActivity & {id:string});
 // Recover exact dates and times from existing runs without changing stored history.
 const missing=contributions.filter(r=>!r.timestamp);
 for(let i=0;i<missing.length;i+=100){const group=missing.slice(i,i+100);const snapshots=await db.getAll(...group.map(r=>db.collection("runs").doc(r.id)),{fieldMask:["timestamp","minuty","deleting"]});for(const [index,snapshot] of snapshots.entries()){const run=snapshot.data();if(run&&!run.deleting){group[index].timestamp=run.timestamp;group[index].minutes=run.minuty;}}}
 const summary=teamSummary(contributions,members.docs.map(d=>({...d.data(),userId:d.id}) as TeamPeriodMember),period,now);
 const events=detail?await db.collection("communityEvents").where("startsAt",">=",now.getTime()).orderBy("startsAt").limit(30).select("name","startsAt","place","type","members").get():null;
 const memberIds=new Set(members.docs.map(d=>d.id));
 const nextEvent=events?.docs.map(d=>{const e=d.data();return {id:d.id,name:String(e.name||"Společná aktivita"),startsAt:Number(e.startsAt),place:String(e.place||""),type:String(e.type||""),joined:Object.keys(e.members||{}).filter(uid=>memberIds.has(uid)).length};}).find(e=>e.joined>0)||null;
 return {id,name:String(team.data()?.name||"Tým"),monthlyGoals:team.data()?.monthlyGoals||{},nextEvent,...summary};
}
export async function GET(request:Request){
 try{
 const {adminDb}=await requireUser(request);
 const params=new URL(request.url).searchParams,id=params.get("id"),period=params.get("period")||"month";
 if(!["week","month","all"].includes(period)||id&&(id.includes("/")||id==="."||id===".."))return Response.json({error:"Neplatný výběr."},{status:400});
 const now=new Date();
 if(id)return Response.json({data:await summarize(adminDb,id,period as Period,now,true)},{headers:{"Cache-Control":"private, no-store"}});
 const teams=await adminDb.collection("teams").select("deleting").get();
 const data=[];
 for(const team of teams.docs.filter(t=>!t.data().deleting)){const summary=await summarize(adminDb,team.id,period as Period,now);if(summary){const {people: _people,...publicSummary}=summary;void _people;data.push(publicSummary);}}
 return Response.json({data},{headers:{"Cache-Control":"private, no-store"}});
 }catch(error){const a=authErrorResponse(error);return Response.json({error:a?.message||"Týmové výsledky se nepodařilo načíst."},{status:a?.status||500});}
}
