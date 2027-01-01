import {requireAdmin,authErrorResponse} from "../../../lib/apiAuth";
import {listApplicationAssets,listLegacyApplicationAssets,deleteCloudinaryImages,verifyLegacyApplicationAsset,deleteLegacyApplicationAsset} from "../../../lib/cloudinaryAdmin";
import {createHash,randomUUID} from "node:crypto";
import {FieldValue,Timestamp,type Firestore} from "firebase-admin/firestore";
import {photoSizeStatus,type PhotoKind} from "../../../lib/photoLimits";
import {buildMediaReferences,classifyMedia} from "../../../lib/mediaAuditReferences";
import {cleanTrackedMedia} from "../../../lib/mediaRetirement";
import {consumeRateLimit} from "../../../../lib/rateLimit";
export const runtime="nodejs";
const headers={"Cache-Control":"private, no-store"};
const legacyRootId=(id:string)=>/^[A-Za-z0-9_-]{1,255}$/.test(id);
const validAssetId=(id:unknown):id is string=>typeof id==="string"&&/^[a-f0-9]{32}$/i.test(id);
const validVersion=(version:unknown):version is number=>typeof version==="number"&&Number.isSafeInteger(version)&&version>0;
const legacyRegistryAllowsDeletion=(data:FirebaseFirestore.DocumentData|undefined,publicId:string,assetId:string|undefined)=>!data||(
 data.manualLegacyDelete===true&&data.publicId===publicId&&data.assetId===assetId&&data.lifecycleVersion===1&&data.state==="deleting"&&Array.isArray(data.references)&&data.references.length===0&&typeof data.leaseUntil==="number"&&data.leaseUntil<=Date.now()
);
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
   const blocked=asset.legacy?!legacyRegistryAllowsDeletion(data,asset.publicId,asset.assetId):!!data&&(data.state==="deleting"||data.state==="deleted"||(Array.isArray(data.references)&&data.references.length>0));
   const identityVerified=!asset.legacy||(validAssetId(asset.assetId)&&validVersion(asset.version));
   const scheduled=!asset.legacy&&data?.lifecycleVersion===2&&typeof data.cleanupAfter?.toDate==="function"&&Array.isArray(data.references)&&data.references.length===0&&["pending","detached","deleting"].includes(data.state);
   const cleanupAfter=scheduled?data.cleanupAfter.toDate().toISOString():null;
   return {...asset,...classification,status:asset.legacy&&blocked&&classification.status==="review"?"historical":classification.status,...photoSizeStatus(asset.bytes,kinds),cleanupAfter,managed:data?.lifecycleVersion===2,canDelete:classification.canDelete&&!blocked&&identityVerified,deleteReason:blocked?"Soubor má evidovanou vazbu nebo se maže.":!identityVerified?"Identita souboru nebyla ověřena.":asset.legacy&&classification.canDelete?null:classification.deleteReason,references:refs};
  });
  return Response.json({assets,nextCursor:inventory.nextCursor,readOnly:false,notice:"Inventura zahrnuje současnou složku aplikace i starou složku runs. Starší soubory bez chráněné vazby lze smazat ručně po novém ověření. Místní koncepty nejsou zahrnuty."},{headers});
 }catch(error){const auth=authErrorResponse(error);return Response.json({error:auth?.message||"Inventuru se nepodařilo dokončit."},{status:auth?.status??500,headers});}
}

async function findReferences(adminDb:Firestore,legacyIds:ReadonlySet<string>=new Set()){
 const collections=["users","publicProfiles","runs","teams","challenges","communityChat","photoCleanup","mediaRetirement","communityEvents","notifications","activityJobs","feedback","recommendedRoutes","appSettings","appConfig"];
 const snapshots=await Promise.all([...collections.map(name=>adminDb.collection(name).get()),...["comments","participants","members"].map(name=>adminDb.collectionGroup(name).get())]);
 return buildMediaReferences(snapshots.flatMap(snapshot=>snapshot.docs.map(doc=>({path:doc.ref.path,data:doc.data()}))),legacyIds);
}

// Older root IDs can only be deleted manually. Keep a distinct, non-managed
// lifecycle marker so background cleanup cannot destroy them. Reserve before
// the final database scan: server-side uploads cannot attach during deletion.
async function removeLegacyPhoto(adminDb:Firestore,request:Request,publicId:string,assetId:string,version:number){
 const limit=await consumeRateLimit(adminDb,request,"admin-legacy-photo-delete",50,{identity:"all",windowMs:3600000});
 if(!limit.allowed)return Response.json({error:"Příliš mnoho pokusů o mazání. Zkus to později."},{status:429,headers});
 const verified=await verifyLegacyApplicationAsset(publicId,assetId,version);
 if(!verified)return Response.json({error:"Fotografie neodpovídá ověřenému souboru ve staré složce. Obnov inventuru."},{status:409,headers});
 const registry=adminDb.collection("mediaUploads").doc(createHash("sha256").update(publicId).digest("hex"));
 const attempt=randomUUID();
 const reserved=await adminDb.runTransaction(async tx=>{
  const snap=await tx.get(registry);
  if(!legacyRegistryAllowsDeletion(snap.data(),publicId,assetId))return false;
  tx.set(registry,{publicId,assetId,uid:"legacy-manual",lifecycleVersion:1,references:[],state:"deleting",manualLegacyDelete:true,attempt,leaseUntil:Date.now()+120000});
  return true;
 });
 if(!reserved)return Response.json({error:"Fotografie má evidovanou vazbu nebo se právě maže."},{status:409,headers});
 // Release a reservation if no remote deletion was attempted. Any existing
 // protected reference keeps the original entirely intact.
 const release=()=>adminDb.runTransaction(async tx=>{
  const snap=await tx.get(registry);
  if(snap.data()?.attempt===attempt)tx.delete(registry);
 });
 try{
  const refs=(await findReferences(adminDb,new Set([publicId]))).get(publicId)||[];
  if(!classifyMedia(refs,verified.createdAt,false).canDelete){
   await release();
   return Response.json({error:"Fotografie má stále aktivní nebo chráněný historický odkaz. Nebyla smazána."},{status:409,headers});
  }
  // Recheck the exact folder and version again after the reference scan.
  if(!await verifyLegacyApplicationAsset(publicId,assetId,version)){
   await release();
   return Response.json({error:"Soubor se změnil. Obnov inventuru."},{status:409,headers});
  }
 }catch(error){await release();throw error;}
 const stillReserved=await adminDb.runTransaction(async tx=>{
  const snap=await tx.get(registry);
  const data=snap.data();
  if(!data||data.attempt!==attempt||data.state!=="deleting"||data.assetId!==assetId||data.lifecycleVersion!==1||!Array.isArray(data.references)||data.references.length!==0)return false;
  tx.update(registry,{leaseUntil:Date.now()+120000});
  return true;
 });
 if(!stillReserved)return Response.json({error:"Fotografii právě kontroluje jiný požadavek."},{status:409,headers});
 // On an uncertain provider response keep the short reservation so the
 // same administrator can retry explicitly; no cron will delete this file.
 try{
  if(!await deleteLegacyApplicationAsset(publicId,assetId))throw new Error("Cloudinary deletion was not confirmed");
 }catch{
  return Response.json({error:"Cloudinary odstranění nepotvrdil. Obnov inventuru a případně opakuj za 2 minuty."},{status:502,headers});
 }
 await adminDb.runTransaction(async tx=>{
  const snap=await tx.get(registry);
  if(snap.data()?.attempt===attempt)tx.update(registry,{state:"deleted",deletedAt:Timestamp.now(),leaseUntil:FieldValue.delete(),attempt:FieldValue.delete()});
 });
 return Response.json({ok:true},{headers});
}

// Confirmed single-file deletion, independent of automatic grace periods.
export async function DELETE(request:Request){
 try{
  const {adminDb}=await requireAdmin(request);
  const body=await request.json().catch(()=>null);
  const publicId=typeof body?.publicId==="string"?body.publicId:"";
  if(body?.confirmed!==true)return Response.json({error:"Chybí potvrzení odstranění."},{status:400,headers});
  if(legacyRootId(publicId)){
   if(!validAssetId(body.assetId)||!validVersion(body.version))return Response.json({error:"Obnov inventuru, identitu starší fotografie nelze ověřit."},{status:400,headers});
   return await removeLegacyPhoto(adminDb,request,publicId,body.assetId,body.version);
  }
  if(!/^dolni-lhota\/users\/[A-Za-z0-9_-]+\/[A-Za-z0-9_-]+$/.test(publicId)||publicId.length>255)return Response.json({error:"Neplatná fotografie."},{status:400,headers});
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
