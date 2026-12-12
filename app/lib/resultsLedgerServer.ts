import type { Firestore, Transaction, DocumentSnapshot } from "firebase-admin/firestore";
import { buildUserResultLedger, selectLedgerSports, ledgerPeople, type SportTotals, type UserResultLedger } from "./resultsLedger";
import type { RunData } from "../types";

const VERSION=1;
// Normal API mutations invalidate immediately. A daily rebuild is a repair
// boundary for exceptional out-of-band administrative changes.
const MAX_AGE=24*60*60*1000;
const refFor=(db:Firestore,uid:string)=>db.collection("resultLedgers").doc(uid);

// Source mutation and invalidation are in the same transaction. An interrupted
// job cannot leave an older aggregate marked valid.
export function invalidateResultLedger(db:Firestore,tx:Transaction,uid:string){
  tx.set(refFor(db,uid),{valid:false},{merge:true});
}

function cachedSports(snap:DocumentSnapshot,from:string,to:string,now:number):SportTotals|null{
  const data=snap.data();
  if(!data||data.valid!==true||data.version!==VERSION||
     typeof data.builtAt!=="number"||now-data.builtAt>=MAX_AGE||
     typeof data.nextFutureAt!=="number"||data.nextFutureAt<=now)return null;
  try{
    if(!from&&!to){const totals=JSON.parse(data.totalsJson);return totals&&typeof totals==="object"&&!Array.isArray(totals)?totals as SportTotals:null;}
    const days=JSON.parse(data.daysJson);
    if(!Array.isArray(days))return null;
    return selectLedgerSports(days as UserResultLedger["days"],from,to);
  }catch{return null;}
}

async function rebuild(db:Firestore,uid:string,from:string,to:string):Promise<SportTotals>{
  return db.runTransaction(async tx=>{
    const ref=refFor(db,uid);
    const [account,cache]=await Promise.all([tx.get(db.collection("users").doc(uid)),tx.get(ref)]);
    if(!account.exists||account.data()?.deleting)return {};
    const now=Date.now();
    const available=cachedSports(cache,from,to,now);
    if(available!==null)return available;
    const runs=await tx.get(db.collection("runs").where("uid","==",uid).select("timestamp","type","activityType","km","repetitions","minuty","deleting","nickname","avatarUrl"));
    const ledger=buildUserResultLedger(runs.docs.map(d=>({...d.data(),id:d.id,uid}) as RunData),now);
    const totalsJson=JSON.stringify(ledger.totals),daysJson=JSON.stringify(ledger.days);
    // Keep well below Firestore's 1 MiB document limit. Huge histories
    // are still calculated correctly; they simply use the uncached path.
    if(Buffer.byteLength(totalsJson)+Buffer.byteLength(daysJson)<350_000){
      tx.set(ref,{valid:true,version:VERSION,builtAt:now,nextFutureAt:ledger.nextFutureAt,totalsJson,daysJson});
    }
    return !from&&!to?ledger.totals:selectLedgerSports(ledger.days,from,to);
  });
}

export async function readIndividualResults(db:Firestore,from:string,to:string){
  const accounts=await db.collection("users").select("deleting").get();
  const ids=accounts.docs.filter(d=>!d.data()?.deleting).map(d=>d.id);
  const entries:{uid:string;sports:SportTotals}[]=[];
  const now=Date.now();
  const fieldMask=["valid","version","builtAt","nextFutureAt",from||to?"daysJson":"totalsJson"];
  for(let offset=0;offset<ids.length;offset+=100){
    const chunk=ids.slice(offset,offset+100);
    const snapshots=await db.getAll(...chunk.map(uid=>refFor(db,uid)),{fieldMask});
    // Limit expensive cold-cache history reads to eight concurrent transactions.
    for(let i=0;i<snapshots.length;i+=8){
      const group=await Promise.all(snapshots.slice(i,i+8).map(async snap=>({uid:snap.id,sports:cachedSports(snap,from,to,now)??await rebuild(db,snap.id,from,to)})));
      entries.push(...group);
    }
  }
  return {bySport:ledgerPeople(entries)};
}
