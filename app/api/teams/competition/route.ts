import {requireUser,authErrorResponse} from "../../../lib/apiAuth";
import {isActivityType,isValidDateOnly} from "../../../lib/validation";
import {teamDay,type TeamActivity,type TeamPeriodMember} from "../../../lib/teams/standings";
import {lockedRoster,competitionScore} from "../../../lib/teams/competition";
import {Timestamp} from "firebase-admin/firestore";
import {parseActivityDate} from "../../../lib/runData";
import type {ActivityType} from "../../../types";
import type {Firestore} from "firebase-admin/firestore";
export const runtime="nodejs";
const reply=(data:unknown,status=200)=>Response.json(data,{status,headers:{"Cache-Control":"private, no-store"}});
async function rosterFor(db:Firestore,id:string,start:number){
 const ref=db.collection("teams").doc(id);const [team,history]=await Promise.all([ref.get(),ref.collection("membershipHistory").select("userId","joinedAt","leaveAt","leftAt","active").get()]);
 if(!team.exists||team.data()?.deleting)return null;
 return {id,name:String(team.data()?.name||"Tým"),managerId:String(team.data()?.managerId||""),roster:lockedRoster(history.docs.map(d=>d.data() as TeamPeriodMember),start)};
}
export async function GET(request:Request){
 try{const {adminDb}=await requireUser(request);const snapshot=await adminDb.collection("teamCompetitions").orderBy("from","desc").limit(30).get();const now=new Date(),today=teamDay(now);const items=[];
 for(const doc of snapshot.docs){const c=doc.data();const teams=Array.isArray(c.teams)?c.teams as {id:string;name:string;roster:string[]}[]:[];const results=[];
 if(today>=c.from){
 const end=Math.min(+now,Date.parse(c.to+"T23:59:59Z")+86400000);
 const snapshot=await adminDb.collection("runs").where("timestamp",">=",Timestamp.fromMillis(Number(c.startedAt))).where("timestamp","<=",Timestamp.fromMillis(end)).select("uid","type","activityType","km","repetitions","timestamp","deleting").get();
 const rows=snapshot.docs.flatMap(d=>{const run=d.data();const date=parseActivityDate(run.timestamp);return run.deleting||!date||+date<Number(c.startedAt)?[]:[{...run,userId:String(run.uid)} as TeamActivity];});
 for(const team of teams)results.push({id:team.id,name:team.name,...competitionScore(rows,team.roster,c.type as ActivityType,c.from,c.to,now)});
 }
 items.push({id:doc.id,name:c.name,type:c.type,from:c.from,to:c.to,teams:teams.map(t=>({id:t.id,name:t.name,count:t.roster.length})),results,state:today<c.from?"planned":today>c.to?"completed":"active"});}
 return reply({items});}catch(e){const a=authErrorResponse(e);return reply({error:a?.message||"Soutěže nejsou dostupné."},a?.status||500);}
}
export async function POST(request:Request){
 try{const {adminDb,decoded}=await requireUser(request);const b=await request.json();const name=typeof b.name==="string"?b.name.trim().slice(0,80):"",from=b.from,to=b.to,type=b.type;const today=teamDay(new Date());
 if(!name||!isActivityType(type)||!isValidDateOnly(from)||!isValidDateOnly(to)||from!==today||to<from)return reply({error:"Soutěž musí začít dnes a mít platný konec."},400);
 const ids=Array.isArray(b.teamIds)?[...new Set<string>(b.teamIds.filter((x:unknown):x is string=>typeof x==="string"&&/^[A-Za-z0-9_-]{1,128}$/.test(x)))]:[];
 if(ids.length<2||ids.length>10)return reply({error:"Vyber 2 až 10 týmů."},400);
 // Freeze at creation, not retroactively at midnight; earlier activity is excluded below by the timestamp.
 const start=Date.now();const teams=await Promise.all(ids.map(id=>rosterFor(adminDb,id,start)));
 if(teams.some(t=>!t||t.roster.length<3))return reply({error:"Každý tým musí mít nejméně tři členy s doloženým členstvím."},400);
 if(teams.some(t=>t?.managerId!==decoded.uid)&&decoded.admin!==true){const profile=await adminDb.collection("users").doc(decoded.uid).get();if(profile.data()?.role!=="admin")return reply({error:"Soutěž mezi různými správci může založit administrátor."},403);}
 const valid=teams.filter((t):t is NonNullable<typeof t>=>!!t);const seen=new Set<string>();
 for(const t of valid)for(const uid of t.roster){if(seen.has(uid))return reply({error:"Týmy mají společného člena. V jedné soutěži může reprezentovat pouze jeden tým."},409);seen.add(uid);}
 const ref=await adminDb.collection("teamCompetitions").add({name,type,from,to,startedAt:start,createdBy:decoded.uid,teams:valid.map(({id,name,roster})=>({id,name,roster}))});
 return reply({id:ref.id});}catch(e){const a=authErrorResponse(e);return reply({error:a?.message||"Soutěž se nepodařilo založit."},a?.status||500);}
}
