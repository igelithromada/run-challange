import {createHash} from "node:crypto";
import {Timestamp,type Firestore,type Transaction} from "firebase-admin/firestore";
import {collectCloudinaryPublicIds,cloudinaryPublicIdFromUrl} from "./cloudinaryAdmin";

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
  if(!snap.exists)return [];
  const data=snap.data()!;
  const adding=next.has(ids[index]);
  if(adding&&(data.uid!==uid||data.state==="deleting"||data.state==="deleted"))throw new Error("MEDIA_UNAVAILABLE");
  if(!adding&&(data.state==="deleting"||data.state==="deleted"))return [];
  const owners=new Set<string>(Array.isArray(data.references)?data.references.filter((v:unknown)=>typeof v==="string"):[]);
  if(adding)owners.add(reference);else owners.delete(reference);
  const references=[...owners];
  return [{ref:snap.ref,references,state:references.length?"attached":"detached"}];
 });
 return ()=>{
  for(const change of changes){
   tx.update(change.ref,{references:change.references,state:change.state,updatedAt:Timestamp.now(),reviewAfter:Timestamp.fromMillis(Date.now()+(change.references.length?30:1)*86400000)});
  }
 };
}
