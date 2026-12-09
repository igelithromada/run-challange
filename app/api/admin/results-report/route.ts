import {requireAdmin,authErrorResponse} from "../../../lib/apiAuth";
import {resultsReport,validReportDate,reportRuns} from "../../../lib/resultsReport";
import type {RunData,PublicProfileData} from "../../../types";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff"};
export async function GET(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const url=new URL(request.url),from=url.searchParams.get("from")||"",to=url.searchParams.get("to")||"";
  if(!validReportDate(from)||!validReportDate(to)||from&&to&&from>to)return Response.json({error:"Neplatné období."},{status:400,headers});
  // Project only report fields; no emails, private profile data or photos.
  const snapshot=await adminDb.collection("runs").select("uid","nickname","type","activityType","timestamp","km","minuty","repetitions","deleting").get();
  const now=new Date(),runs=reportRuns(snapshot.docs.map(d=>({...d.data(),id:d.id}) as RunData),from,to,now);
  const ids=[...new Set(runs.map(r=>r.uid))].filter(id=>id&&!id.includes("/"));
  const profiles:Record<string,PublicProfileData>=Object.create(null);
  for(let i=0;i<ids.length;i+=100){
   const docs=await adminDb.getAll(...ids.slice(i,i+100).map(id=>adminDb.collection("publicProfiles").doc(id)),{fieldMask:["nickname"]});
   for(const doc of docs)if(doc.exists)profiles[doc.id]={id:doc.id,nickname:doc.data()?.nickname};
  }
  return new Response(resultsReport(runs,profiles,from,to,now),{headers:{...headers,"Content-Type":"text/html; charset=utf-8","Content-Security-Policy":"default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; base-uri 'none'; form-action 'none'"}});
 }catch(error){const authError=authErrorResponse(error);return Response.json({error:authError?.message||"Přehled se nepodařilo vytvořit."},{status:authError?.status??500,headers});}
}
