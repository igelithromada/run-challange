import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { requireUser, authErrorResponse } from "../../../lib/apiAuth";
import { readTrack, hasTrack } from "../../../lib/activityTrack";

export const runtime="nodejs";
export const dynamic="force-dynamic";
const reply=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{"Cache-Control":"private, no-store"}});
function runId(request:Request){
 const id=new URL(request.url).searchParams.get("runId")??"";
 return /^[a-zA-Z0-9_-]{1,128}$/.test(id)?id:null;
}
export async function GET(request:Request){
 try{
   const {adminDb}=await requireUser(request);
   const id=runId(request);if(!id)return reply({error:"Chybí ID záznamu."},400);
   const ref=adminDb.collection("runs").doc(id);
   // Read a consistent snapshot so a concurrently removed attachment is not returned.
   const points=await adminDb.runTransaction(async tx=>{
     const run=await tx.get(ref);
     if(!run.exists||run.data()?.deleting||!run.data()?.routePreview)return null;
     const track=await tx.get(ref.collection("track").doc("gps"));
     if(!track.exists||typeof track.data()?.points!=="string")return null;
     const decoded=readTrack(JSON.parse(track.data()!.points));
     return decoded&&hasTrack(decoded)?decoded:null;
   },{readOnly:true});
   return points?reply({points}):reply({error:"Trasa už není dostupná."},404);
 }catch(error){
   const auth=authErrorResponse(error);
   if(auth)return reply({error:auth.message},auth.status);
   console.error("GET /api/runs/track",error);return reply({error:"Trasu se nepodařilo načíst."},500);
 }
}
export async function DELETE(request:Request){
 try{
   const {adminDb,decoded,profile}=await requireUser(request);
   const id=runId(request);if(!id)return reply({error:"Chybí ID záznamu."},400);
   const ref=adminDb.collection("runs").doc(id);
   const result=await adminDb.runTransaction(async tx=>{
     const run=await tx.get(ref);
     if(!run.exists||run.data()?.deleting)return 404;
     if(run.data()?.uid!==decoded.uid&&decoded.admin!==true&&profile?.data()?.role!=="admin")return 403;
     tx.delete(ref.collection("track").doc("gps"));
     tx.update(ref,{routePreview:FieldValue.delete(),routeOverview:FieldValue.delete()});
     return 200;
   });
   return result===200?reply({ok:true}):reply({error:result===404?"Záznam neexistuje.":"Trasu nemůžeš odstranit."},result);
 }catch(error){
   const auth=authErrorResponse(error);
   if(auth)return reply({error:auth.message},auth.status);
   console.error("DELETE /api/runs/track",error);return reply({error:"Trasu se nepodařilo odstranit."},500);
 }
}
