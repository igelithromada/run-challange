import { createHash, randomUUID } from "node:crypto";
import type { Firestore, Transaction, WriteBatch } from "firebase-admin/firestore";
import { calculatePointLedger, scorePointLedger, type PointRun, type RecordPoints } from "./activityPoints";
import { RUN_POINTS, parseRunningPointsConfig } from "./runningPointsConfig";
import { parseActivityDate } from "./runData";

// Server-only cache. The source activities remain authoritative.
const refFor = (db: Firestore, uid: string) => db.collection("pointLedgers").doc(uid);
export function invalidatePointLedger(db: Firestore, writer: Transaction | WriteBatch, uid: string) {
  const ref = refFor(db, uid);
  const data = { revision: randomUUID(), valid: false };
  if ("get" in writer) (writer as Transaction).set(ref, data, { merge: true });
  else (writer as WriteBatch).set(ref, data, { merge: true });
}
const bucket = (id: string) => createHash("sha256").update(id).digest("hex").slice(0, 2);
const ruleKey = (rules: typeof RUN_POINTS) => createHash("sha256").update("v2:" + JSON.stringify(rules)).digest("hex");
export const pointBucketHash = (points: Record<string,RecordPoints>) => createHash("sha256").update(JSON.stringify(Object.keys(points).sort().map(id=>[id,points[id].distancePoints,points[id].consistencyPoints]))).digest("hex");
export async function readPointScore(db: Firestore, uid: string, ids: string[]) {
  const ref = refFor(db, uid);
  return db.runTransaction(async tx => {
    const [account, settings, cached] = await Promise.all([
      tx.get(db.collection("users").doc(uid)), tx.get(db.doc("appSettings/runningPoints")), tx.get(ref)
    ]);
    if (!account.exists || account.data()?.deleting) return null;
    const rules = settings.exists ? parseRunningPointsConfig(settings.data()) : RUN_POINTS;
    if (!rules) throw new Error("Neplatná pravidla bodování.");
    const key = ruleKey(rules), now = Date.now(), previous = cached.data();
    const requested = [...new Set(ids)];
    const repairBuckets = new Set<string>();
    if (previous?.valid === true && previous.key === key && previous.nextFutureAt > now && previous.bucketHashes && typeof previous.bucketHashes === "object") {
      const records = new Map<string, RecordPoints>();
      const buckets = [...new Set(requested.map(bucket))].filter(b=>typeof previous.bucketHashes[b] === "string");
      const docs = await Promise.all(buckets.map(b => tx.get(ref.collection("records").doc(b))));
      for (const doc of docs) {
        const data = doc.data();
        if (!data || data.generation !== previous.bucketHashes[doc.id]) { repairBuckets.add(doc.id); continue; }
        for (const id of requested) {
          if (bucket(id) !== doc.id) continue;
          const points = data?.points?.[id];
          if (points) records.set(id, points);
        }
      }
      if (!repairBuckets.size) return scorePointLedger({distancePoints: previous.distancePoints, consistencyPoints: previous.consistencyPoints, balance: previous.balance, lastDay: previous.lastDay, records}, now, rules);
    }
    const runs = await tx.get(db.collection("runs").where("uid","==",uid).select("timestamp","type","activityType","km","repetitions","deleting"));
    const data = runs.docs.map(d => ({...d.data(), id:d.id}) as PointRun);
    const ledger = calculatePointLedger(data, now, rules);
    let nextFutureAt = Number.MAX_SAFE_INTEGER;
    for (const run of data) {
      const time = parseActivityDate(run.timestamp)?.getTime();
      if (time !== undefined && time > now) nextFutureAt = Math.min(nextFutureAt,time);
    }
    const groups = new Map<string, Record<string,RecordPoints>>();
    for (const [id,points] of ledger.records) {
      const b = bucket(id);
      if (!groups.has(b)) groups.set(b,Object.create(null));
      groups.get(b)![id]=points;
    }
    // A very large history must not exceed the Firestore document size limit.
    // In that exceptional case, return the correct result without caching.
    if ([...groups.values()].every(group => JSON.stringify(group).length < 250000)) {
      const bucketHashes: Record<string,string> = {};
      for (const [b,points] of groups) {
        const hash=pointBucketHash(points);
        bucketHashes[b]=hash;
        if(previous?.key!==key || previous?.bucketHashes?.[b]!==hash || repairBuckets.has(b)) tx.set(ref.collection("records").doc(b),{generation:hash,points});
      }
      tx.set(ref,{valid:true,key,bucketHashes,nextFutureAt,distancePoints:ledger.distancePoints,consistencyPoints:ledger.consistencyPoints,balance:ledger.balance,lastDay:ledger.lastDay});
    }
    const records = new Map(requested.flatMap(id => ledger.records.has(id) ? [[id,ledger.records.get(id)!] as const] : []));
    return scorePointLedger({...ledger,records},now,rules);
  });
}
