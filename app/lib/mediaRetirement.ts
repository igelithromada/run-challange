import {createHash} from "node:crypto";
import {FieldValue,Timestamp,type Firestore,type Transaction} from "firebase-admin/firestore";
import {collectCloudinaryPublicIds,cloudinaryPublicIdFromUrl,deleteCloudinaryImages,isUserCloudinaryPublicId} from "./cloudinaryAdmin";

export function retireMedia(db:Firestore,tx:Transaction,uid:string,previous:unknown[],next:unknown[]){
 const urls=(values:unknown[])=>values.filter((value):value is string=>typeof value==="string");
 const retained=new Set(collectCloudinaryPublicIds(urls(next),uid));
 for(const publicId of collectCloudinaryPublicIds(urls(previous),uid)){
  if(retained.has(publicId))continue;
  const id=createHash("sha256").update(publicId).digest("hex");
  tx.set(db.collection("mediaRetirement").doc(id),{publicId,uid,queuedAt:Timestamp.now(),reviewAfter:Timestamp.fromMillis(Date.now()+30*86400000)});
 }
}


/** Bounded, read-only candidate review. Never infer absence from a truncated scan. */
export async function reviewDueMedia(db:Firestore){
 const now=Timestamp.now();
 const queues=await Promise.all(["mediaRetirement","mediaUploads"].map(name=>db.collection(name).where("reviewAfter","<=",now).orderBy("reviewAfter").limit(10).get()));
 const due=queues.flatMap(snapshot=>snapshot.docs);
 if(!due.length)return {reviewed:0,reads:2,complete:true};
 const references=new Set<string>();
 const collect=(value:unknown):void=>{
  if(typeof value==="string"){
   const id=cloudinaryPublicIdFromUrl(value);
   if(id)references.add(id);
   if(value.startsWith("dolni-lhota/users/"))references.add(value);
  }else if(Array.isArray(value))value.forEach(collect);
  else if(value&&typeof value==="object"&&Object.getPrototypeOf(value)===Object.prototype)Object.values(value).forEach(collect);
 };
 // Cap all document reads across the entire review. Never scan an unlimited history.
 const budget=400;
 let reads=0,complete=true;
 const sources=["users","publicProfiles","runs","teams","challenges","communityChat","communityEvents","notifications"];
 for(const name of sources){
  if(reads>=budget){complete=false;break;}
  const limit=budget-reads;
  const snapshot=await db.collection(name).limit(limit).get();
  reads+=Math.max(1,snapshot.size);
  snapshot.docs.forEach(doc=>collect(doc.data()));
  if(snapshot.size===limit){complete=false;break;}
 }
 const batch=db.batch();
 for(const doc of due){
  const found=references.has(doc.data().publicId);
  // The legacy inventory must never postpone a managed deletion retry.
  if(doc.data().lifecycleVersion===2)continue;
  batch.update(doc.ref,{lastReviewedAt:now,reviewStatus:found?"referenced":complete?"review":"incomplete",reviewAfter:Timestamp.fromMillis(Date.now()+(found?30:7)*86400000)},{lastUpdateTime:doc.updateTime});
 }
 await batch.commit();
 return {reviewed:due.length,reads:reads+Math.max(1,queues[0].size)+Math.max(1,queues[1].size),complete};
}


/** New uploads have an explicit lifecycle. Existing untracked images remain
 * eligible only for conservative manual review. Read all lifecycle documents
 * before writing anything so concurrent attachment/retirement conflicts retry. */
export async function attachTrackedMedia(db:Firestore,tx:Transaction,uid:string,urls:unknown[],reference:string,previous:unknown[]=[]){
 const parse=(values:unknown[])=>collectCloudinaryPublicIds(values.filter((v):v is string=>typeof v==="string"));
 const next=new Set(parse(urls));
 const ids=[...new Set([...parse(previous),...next])];
 const refs=ids.map(id=>db.collection("mediaUploads").doc(createHash("sha256").update(id).digest("hex")));
 const snapshots=await Promise.all(refs.map(ref=>tx.get(ref)));
 const changes=snapshots.flatMap((snap,index)=>{
  if(!snap.exists){if(next.has(ids[index])&&/\/m2-[0-9a-f-]{36}$/.test(ids[index]))throw new Error("MEDIA_UNAVAILABLE");return [];}
  const data=snap.data()!;
  const adding=next.has(ids[index]);
  if(adding&&(data.uid!==uid||data.state==="deleting"||data.state==="deleted"))throw new Error("MEDIA_UNAVAILABLE");
  if(!adding&&(data.state==="deleting"||data.state==="deleted"))return [];
  const owners=new Set<string>(Array.isArray(data.references)?data.references.filter((v:unknown)=>typeof v==="string"):[]);
  if(adding&&owners.has(reference)&&data.state==="attached")return [];
  if(!adding&&!owners.has(reference))return [];
  if(adding)owners.add(reference);else owners.delete(reference);
  const references=[...owners];
  return [{ref:snap.ref,references,state:references.length?"attached":"detached",managed:data.lifecycleVersion===2}];
 });
 return ()=>{
  for(const change of changes){
   tx.update(change.ref,{references:change.references,state:change.state,updatedAt:Timestamp.now(),...(change.managed?{cleanupAfter:change.references.length?FieldValue.delete():Timestamp.fromMillis(Date.now()+86400000),reviewAfter:FieldValue.delete()}:{reviewAfter:Timestamp.fromMillis(Date.now()+(change.references.length?30:1)*86400000)})});
  }
 };
}


/** Only assets uploaded under the enforced lifecycle may be deleted automatically.
 * Legacy and unverified uploads are excluded from automatic cleanup. A tombstone
 * prevents delayed clients from reattaching a destroyed asset. */
export async function cleanTrackedMedia(db:Firestore, destroy=deleteCloudinaryImages){
 const due=await db.collection("mediaUploads").where("cleanupAfter","<=",Timestamp.now()).orderBy("cleanupAfter").limit(20).get();
 const reserved: {ref:FirebaseFirestore.DocumentReference;publicId:string}[]=[];
 for(const item of due.docs){
  const publicId=await db.runTransaction(async tx=>{
   const snap=await tx.get(item.ref),d=snap.data();
   if(!d||d.lifecycleVersion!==2||!Array.isArray(d.references)||d.references.length||!["pending","detached","deleting"].includes(d.state)||typeof d.uid!=="string"||typeof d.publicId!=="string"||!isUserCloudinaryPublicId(d.publicId,d.uid)||!d.cleanupAfter||d.cleanupAfter.toMillis()>Date.now())return null;
   // A concurrent save must read this same document, so one transaction wins.
   tx.update(item.ref,{state:"deleting",cleanupAfter:Timestamp.fromMillis(Date.now()+3600000)});
   return d.publicId as string;
  });
  if(publicId)reserved.push({ref:item.ref,publicId});
 }
 if(!reserved.length)return {deleted:0,pending:0};
 const result=await destroy(reserved.map(x=>x.publicId));
 for(const item of reserved){
  await db.runTransaction(async tx=>{
   const snap=await tx.get(item.ref);
   if(snap.data()?.state!=="deleting")return;
   if(result.failed.includes(item.publicId))tx.update(item.ref,{cleanupAfter:Timestamp.fromMillis(Date.now()+86400000)});
   else tx.update(item.ref,{state:"deleted",deletedAt:Timestamp.now(),cleanupAfter:FieldValue.delete()});
  });
 }
 return {deleted:result.deleted,pending:result.failed.length};
}

