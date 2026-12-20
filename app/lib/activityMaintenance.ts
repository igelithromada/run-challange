import { FieldValue, Timestamp, type Firestore } from "firebase-admin/firestore";
import { reconcileChallengesForUser } from "./challenges/server";
import { deleteCloudinaryImages } from "./cloudinaryAdmin";
import { syncRunTeamContributions } from "./teams/contributions";

export function activityJob(uid: string) {
  return { uid, queuedAt: Timestamp.now() };
}

/** The run mutation and job are committed together. A concurrent edit keeps its own job. */
export async function finishActivityJob(db: Firestore, id: string) {
  const ref = db.collection("activityJobs").doc(id);
  const snapshot = await ref.get();
  const job = snapshot.data();
  if (!job) return true;
  try {
    await syncRunTeamContributions(db, id);
    await reconcileChallengesForUser(db, job.uid, true);
    await ref.delete({ lastUpdateTime: snapshot.updateTime! });
    return true;
  } catch (error) {
    console.error("Přepočet aktivity čeká na opakování.", id, error);
    // Move failing jobs behind the rest of the queue without overwriting a newer edit.
    await ref.update({ queuedAt: FieldValue.serverTimestamp() }, { lastUpdateTime: snapshot.updateTime! }).catch(() => {});
    return false;
  }
}

export async function finishPhotoCleanup(db: Firestore, id: string) {
  const ref = db.collection("photoCleanup").doc(id);
  const snapshot = await ref.get();
  if (!snapshot.exists) return;
  try {
    const { failed } = await deleteCloudinaryImages(snapshot.get("publicIds"));
    if (failed.length) await ref.update({ publicIds: failed, queuedAt: FieldValue.serverTimestamp() }, { lastUpdateTime: snapshot.updateTime! });
    else await ref.delete({ lastUpdateTime: snapshot.updateTime! });
  } catch (error) {
    console.error("Odstranění fotek čeká na opakování.", id, error);
    await ref.update({ queuedAt: FieldValue.serverTimestamp() }, { lastUpdateTime: snapshot.updateTime! }).catch(() => {});
  }
}
