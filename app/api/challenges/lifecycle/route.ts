import {checkUsageAlerts,checkPhotoSizeAlerts} from "../../../lib/usageAlerts";
import {reviewDueMedia,cleanTrackedMedia} from "../../../lib/mediaRetirement";
import { finishActivityJob, finishPhotoCleanup } from "../../../lib/activityMaintenance";
import { notifyChallengeState } from "../../../lib/notifications/community";
import { NextResponse } from "next/server";
import { getAdminServices } from "../../../lib/firebaseAdmin";
import { reconcileChallengeState } from "../../../lib/challenges/server";

export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function GET(request:Request){
  try{
    const secret=process.env.CRON_SECRET?.trim();
    const auth=request.headers.get("authorization")||"";
    if(!secret || auth!==`Bearer ${secret}`) return NextResponse.json({error:"Unauthorized"},{status:401});

    const {adminDb}=getAdminServices();
    const photoSizeAlert=await checkPhotoSizeAlerts(adminDb).catch(error=>{console.warn("Photo size alert failed",error);return null;});
    const usageAlert=await checkUsageAlerts(adminDb).catch(error=>{console.warn("Usage alert failed",error);return null;});
    const mediaCleanup=await cleanTrackedMedia(adminDb).catch(error=>{console.warn("Media cleanup deferred",error);return null;});
    for (const [collection, finish] of [["activityJobs", finishActivityJob], ["photoCleanup", finishPhotoCleanup]] as const) {
      const jobs = await adminDb.collection(collection).orderBy("queuedAt").limit(25).get();
      for (const job of jobs.docs) await finish(adminDb, job.id);
    }
    const snapshot=await adminDb.collection("challenges")
      .where("state","in",["planned","active"])
      .get();

    let processed=0;
    for(const doc of snapshot.docs){
      await reconcileChallengeState(adminDb,doc.id);
      processed++;
    }
    // Retry unfinished deliveries even when the challenge is already completed.
    const pending = await adminDb.collection("challenges").where("notificationPending", "==", true).get();
    for (const doc of pending.docs) await notifyChallengeState(adminDb, doc.id);
    const mediaReview=await reviewDueMedia(adminDb).catch(error=>{console.warn("Media review deferred",error);return null;});
    return NextResponse.json({ok:true,processed,mediaReview,mediaCleanup,usageAlert,photoSizeAlert});
  }catch(error){
    console.error("GET /api/challenges/lifecycle:",error);
    return NextResponse.json({error:"Životní cyklus výzev se nepodařilo zpracovat."},{status:500});
  }
}

