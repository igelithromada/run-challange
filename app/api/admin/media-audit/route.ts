import {requireAdmin,authErrorResponse} from "../../../lib/apiAuth";
import {listApplicationAssets,listLegacyApplicationAssets,deleteCloudinaryImages} from "../../../lib/cloudinaryAdmin";
import {createHash} from "node:crypto";
import {FieldValue,Timestamp,type Firestore} from "firebase-admin/firestore";
import {photoSizeStatus,type PhotoKind} from "../../../lib/photoLimits";
import {buildMediaReferences,classifyMedia} from "../../../lib/mediaAuditReferences";
import {cleanTrackedMedia} from "../../../lib/mediaRetirement";
import {consumeRateLimit} from "../../../../lib/rateLimit";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
export async function GET(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const cursor=new URL(request.url).searchParams.get("cursor")||"";
  if(cursor.length>2048)return Response.json({error:"Neplatná stránka inventury."},{status:400,headers});
  // Current prefix and old dynamic asset folder are distinct scopes.
  const legacyOnly=cursor.startsWith("legacy:");
  const current=legacyOnly?null:await listApplicationAssets(cursor||undefined);
  const legacy=legacyOnly||!current?.nextCursor?await listLegacyApplicationAssets(legacyOnly?cursor.slice(7)||undefined:undefined):null;
  const inventory={assets:[...(current?.assets||[]).map(asset=>({...asset,legacy:false})),...(legacy?.assets||[])],nextCursor:current?.nextCursor||(legacy?.nextCursor?"legacy:"+legacy.nextCursor:null)};
  const legacyIds=new Set(inventory.assets.filter(asset=>asset.legacy).map(asset=>asset.publicId));
  const references=await findReferences(adminDb,legacyIds);
  const registry=await Promise.all(inventory.assets.map((asset:{publicId:string})=>adminDb.collection("mediaUploads").doc(createHash("sha256").update(asset.publicId).digest("hex")).get()));
  const assets=inventory.assets.map((asset,i:number)=>{
   const refs=references.get(asset.publicId)||[];
   const data=registry[i].data();
   const kinds:PhotoKind[]=refs.filter(r=>r.active).map(r=>r.kind==="Profilová fotografie"?"avatar":r.kind==="Avatar týmu"||r.kind==="Avatar výzvy"?"cover":"activity");
   if(data?.kind==="avatar"||data?.kind==="cover"||data?.kind==="activity")kinds.push(data.kind);
   const classification=classifyMedia(refs,asset.createdAt,registry[i].exists);
   const blocked=!!data&&(data.state==="deleting"||data.state==="deleted"||(Array.isArray(data.references)&&data.references.length>0));
   const scheduled=!asset.legacy&&data?.lifecycleVersion===2&&typeof data.cleanupAfter?.toDate==="function"&&Array.isArray(data.references)&&data.references.length===0&&["pending","detached","deleting"].includes(data.state);
   const cleanupAfter=scheduled?data.cleanupAfter.toDate().toISOString():null;
   return {...asset,...classification,status:asset.legacy&&blocked&&classification.status==="review"?"historical":classification.status,...photoSizeStatus(asset.bytes,kinds),cleanupAfter,managed:data?.lifecycleVersion===2,canDelete:classification.canDelete&&!blocked&&!asset.legacy,deleteReason:blocked?"Soubor má evidovanou vazbu nebo se maže.":asset.legacy&&classification.canDelete?"Stará složka · po ověření lze odstranit přímo v Cloudinary.":classification.deleteReason,references:refs};
  });
  return Response.json({assets,nextCursor:inventory.nextCursor,readOnly:false,notice:"Inventura zahrnuje současnou složku aplikace i starou složku runs. Starší soubory jsou pouze k prověření. Místní koncepty nejsou zahrnuty."},{headers});
 }catch(error){const auth=authErrorResponse(error);return Response.json({error:auth?.message||"Inventuru se nepodařilo dokončit."},{status:auth?.status??500,headers});}
}

async function findReferences(adminDb:Firestore,legacyIds:ReadonlySet<string>=new Set()){
 const collections=["users","publicProfiles","runs","teams","challenges","communityChat","photoCleanup","mediaRetirement","communityEvents","notifications","activityJobs","feedback","recommendedRoutes","appSettings","appConfig"];
 const snapshots=await Promise.all([...collections.map(name=>adminDb.collection(name).get()),...["comments","participants","members"].map(name=>adminDb.collectionGroup(name).get())]);
 return buildMediaReferences(snapshots.flatMap(snapshot=>snapshot.docs.map(doc=>({path:doc.ref.path,data:doc.data()}))),legacyIds);
}

// Confirmed single-file deletion, independent of automatic grace periods.
export async function DELETE(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const body=await request.json().catch(()=>null);
  const publicId=typeof body?.publicId==="string"?body.publicId:"";
  if(body?.confirmed!==true||!/^dolni-lhota\/users\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(publicId)||publicId.length>255)return Response.json({error:"Neplatná fotografie nebo chybějící potvrzení."},{status:400,headers});
  const registry=await adminDb.collection("mediaUploads").doc(createHash("sha256").update(publicId).digest("hex")).get();

  let cursor:string|undefined, found:{createdAt:string}|undefined;
  // Recheck existence and age independently of the client snapshot. Bound provider calls.
  for(let page=0;page<10;page++){
   const inventory=await listApplicationAssets(cursor);
   found=inventory.assets.find((a:{publicId:string;createdAt:string})=>a.publicId===publicId);
   if(found||!inventory.nextCursor)break;
   cursor=inventory.nextCursor;
  }
  if(!found||!Number.isFinite(Date.parse(found.createdAt)))return Response.json({error:"Soubor nebyl potvrzen v inventuře."},{status:409,headers});
  const refs=(await findReferences(adminDb)).get(publicId)||[];
  if(!classifyMedia(refs,found.createdAt,false).canDelete)return Response.json({error:"Fotografie má stále aktivní nebo chráněný historický odkaz."},{status:409,headers});
  // Reserve the registry before the remote operation to block concurrent server attachments.
  const reserved=await adminDb.runTransaction(async tx=>{
   const snap=await tx.get(registry.ref);const data=snap.data();
   if(data&&(data.state==="deleting"||data.state==="deleted"||(Array.isArray(data.references)&&data.references.length)||(!Array.isArray(data.references)&&data.lifecycleVersion===2)))return false;
   tx.set(registry.ref,{publicId,uid:publicId.split("/")[2],lifecycleVersion:2,references:[],state:"deleting",cleanupAfter:Timestamp.fromMillis(Date.now()+3600000)},{merge:true});return true;
  });
  if(!reserved)return Response.json({error:"Fotografie má evidovanou vazbu nebo se právě maže."},{status:409,headers});
  const result=await deleteCloudinaryImages([publicId]);
  if(result.failed.length)return Response.json({error:"Cloudinary odstranění nepotvrdil."},{status:502,headers});
  await registry.ref.update({state:"deleted",deletedAt:Timestamp.now(),cleanupAfter:FieldValue.delete(),reviewAfter:FieldValue.delete()});
  return Response.json({ok:true},{headers});
 }catch(error){const auth=authErrorResponse(error);return Response.json({error:auth?.message||"Fotografii se nepodařilo odstranit."},{status:auth?.status??500,headers});}
}



// Only process already-due files in the server-managed lifecycle. No request
// can specify an ID, bypass a grace period or delete a legacy asset.
export async function POST(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const limit=await consumeRateLimit(adminDb,request,"admin-media-cleanup",3,{identity:"all",windowMs:3600000});
  if(!limit.allowed)return Response.json({error:"Úklid byl spuštěný příliš často. Zkus to později."},{status:429,headers});
  const result=await cleanTrackedMedia(adminDb);
  return Response.json({ok:true,...result},{headers});
 }catch(error){const auth=authErrorResponse(error);return Response.json({error:auth?.message||"Bezpečný úklid se nepodařilo dokončit."},{status:auth?.status??500,headers});}
}
