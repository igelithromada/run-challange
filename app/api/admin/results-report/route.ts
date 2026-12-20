import {requireAdmin,authErrorResponse} from "../../../lib/apiAuth";
import {resultsReport,validReportDate,reportRuns,overlapsPeriod,eventInReport,type ReportChallenge,type ReportEvent} from "../../../lib/resultsReport";
import type {EventRun} from "../../../lib/communityEventResults";
import type {RunData,PublicProfileData,ChallengeParticipant} from "../../../types";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const url=new URL(request.url),from=url.searchParams.get("from")||"",to=url.searchParams.get("to")||"";
  if(!validReportDate(from)||!validReportDate(to)||from&&to&&from>to)return Response.json({error:"Neplatné období."},{status:400,headers});
  // Project only report fields; no emails, private profile data or photos.
  const [snapshot,challengeSnapshot,eventSnapshot]=await Promise.all([
   adminDb.collection("runs").select("uid","nickname","type","activityType","timestamp","createdAt","km","minuty","repetitions","deleting").get(),
   adminDb.collection("challenges").select("name","kind","activityType","goal","startDate","endDate","state","sharedProgress","winnerId","deleting","scope","teamStandings").get(),
   adminDb.collection("communityEvents").select("name","place","type","startsAt","endsAt","members").get()
  ]);
  const allRuns=snapshot.docs.map(d=>({...d.data(),id:d.id}) as RunData & EventRun);
  const now=new Date(),runs=reportRuns(allRuns,from,to,now);
  const challenges:ReportChallenge[]=[];
  for(const doc of challengeSnapshot.docs){
   const challenge={...doc.data(),id:doc.id} as ReportChallenge;
   if(challenge.deleting||!challenge.startDate||!challenge.endDate||!validReportDate(challenge.startDate)||!validReportDate(challenge.endDate)||!overlapsPeriod(challenge.startDate,challenge.endDate,from,to))continue;
   if (challenge.scope === "teams") {
    challenges.push({...challenge, participants:[]});
    continue;
   }
   const roster=await doc.ref.collection("participants").where("active","==",true).select("nickname","userId","active","result","finalResult","finalRank").get();
   challenges.push({...challenge,participants:roster.docs.map(p=>({...p.data(),id:p.id}) as ChallengeParticipant)});
  }
  const events=eventSnapshot.docs.map(d=>({...d.data(),id:d.id}) as ReportEvent).filter(e=>eventInReport(e,from,to));
  const ids=[...new Set([...runs.map(r=>r.uid),...challenges.flatMap(c=>c.participants.map(p=>p.userId||p.id)),...events.flatMap(e=>Object.keys(e.members||{}))])].filter(id=>id&&!id.includes("/"));
  const profiles:Record<string,PublicProfileData>=Object.create(null);
  for(let i=0;i<ids.length;i+=100){
   const docs=await adminDb.getAll(...ids.slice(i,i+100).map(id=>adminDb.collection("publicProfiles").doc(id)),{fieldMask:["nickname"]});
   for(const doc of docs)if(doc.exists)profiles[doc.id]={id:doc.id,nickname:doc.data()?.nickname};
  }
  return new Response(resultsReport(runs,profiles,from,to,now,{challenges,events,eventRuns:allRuns}),{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"}});
 }catch(error){const authError=authErrorResponse(error);return Response.json({error:authError?.message||"Přehled se nepodařilo vytvořit."},{status:authError?.status??500,headers});}
}
