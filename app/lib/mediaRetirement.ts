import {createHash} from "node:crypto";
import {Timestamp,type Firestore,type Transaction} from "firebase-admin/firestore";
import {collectCloudinaryPublicIds} from "./cloudinaryAdmin";

export function retireMedia(db:Firestore,tx:Transaction,uid:string,previous:unknown[],next:unknown[]){
 const urls=(values:unknown[])=>values.filter((value):value is string=>typeof value==="string");
 const retained=new Set(collectCloudinaryPublicIds(urls(next),uid));
 for(const publicId of collectCloudinaryPublicIds(urls(previous),uid)){
  if(retained.has(publicId))continue;
  const id=createHash("sha256").update(publicId).digest("hex");
  tx.set(db.collection("mediaRetirement").doc(id),{publicId,uid,queuedAt:Timestamp.now(),reviewAfter:Timestamp.fromMillis(Date.now()+30*86400000)});
 }
}
