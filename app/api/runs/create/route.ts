import { readTrack, hasTrack, trackPreview } from "../../../lib/activityTrack";
import {encodeTrackOverview} from "../../../lib/activityTrackOverview";
import { invalidateResultLedger } from "../../../lib/resultsLedgerServer";
import {attachTrackedMedia} from "../../../lib/mediaRetirement";
import { invalidatePointLedger } from "../../../lib/pointLedgerServer";
import { RUN_POINTS, parseRunningPointsConfig } from "../../../lib/runningPointsConfig";
import { createHash } from "node:crypto";
import { parseActivityDate } from "../../../lib/runData";
import { activityJob, finishActivityJob } from "../../../lib/activityMaintenance";

import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { requireUser, authErrorResponse } from "../../../lib/apiAuth";
import { validateActivityValues } from "../../../lib/activity";
import { isActivityType, normalizeActivityType } from "../../../lib/validation";
import { cloudinaryPublicIdFromUrl, isUserCloudinaryPublicId } from "../../../lib/cloudinaryAdmin";


import { getActiveTeamMemberships } from "../../../lib/teams/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { decoded, adminDb, profile } = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const run = body?.run;
    if (!run || typeof run !== "object") {
      return NextResponse.json({ error: "Neplatná data aktivity." }, { status: 400 });
    }

    const data = run as Record<string, unknown>;
    if (data.uid !== decoded.uid) {
      return NextResponse.json({ error: "Aktivitu můžeš uložit pouze ke svému účtu." }, { status: 403 });
    }

    const type = isActivityType(data.type) ? normalizeActivityType(data.type) : "";
    const values = type ? validateActivityValues(type, data) : null;
    if (!values) return NextResponse.json({ error: "Aktivita obsahuje neplatné údaje." }, { status: 400 });
    // Team contributions are reconciled using membership at the activity date.
    const recordedTrack = data.recordedTrack == null ? null : readTrack(data.recordedTrack);
    if(data.recordedTrack != null && (!recordedTrack || !hasTrack(recordedTrack) || (type !== "běh" && type !== "chůze"))) {
      return NextResponse.json({error:"Příloha trasy obsahuje neplatná data."},{status:400});
    }
    const routePreview=recordedTrack?trackPreview(recordedTrack):"";
    const routeOverview=recordedTrack?encodeTrackOverview(recordedTrack):"";
    const activityDate = parseActivityDate(data.timestamp);
    if (!activityDate) return NextResponse.json({ error: "Datum aktivity není platné." }, { status: 400 });
    if (activityDate.getTime() > Date.now()) return NextResponse.json({ error: "Aktivita nemůže být v budoucnosti." }, { status: 400 });
    const submissionId = typeof body.submissionId === "string" ? body.submissionId : "";
    if (submissionId && !/^[a-zA-Z0-9_-]{8,128}$/.test(submissionId)) return NextResponse.json({ error: "Neplatné ID požadavku." }, { status: 400 });

    const profileData = profile?.data() || {};
    const canonicalNickname = typeof profileData.nickname === "string" ? profileData.nickname.trim().slice(0, 80) : "";

    const safeData = {
      uid: decoded.uid,
      nickname: canonicalNickname,
      ...values, type,
      description: typeof data.description === "string" ? data.description.trim().slice(0, 500) : "",
      timestamp: activityDate,
      imageUrls: Array.isArray(data.imageUrls)
        ? data.imageUrls
            .filter((x): x is string => typeof x === "string")
            .filter(url => {
              const publicId = cloudinaryPublicIdFromUrl(url);
              return !!publicId && isUserCloudinaryPublicId(publicId, decoded.uid);
            })
            .slice(0, 3)
        : [],
      // Legacy field kept only so old UI/data remains readable. It is not used
      // for team membership logic anymore.
      teamId: null,
      activityType: type, likedBy: [], likeCount: 0, commentCount: 0,
    };

    const ref = submissionId
      ? adminDb.collection("runs").doc(createHash("sha256").update(`${decoded.uid}:${submissionId}`).digest("hex"))
      : adminDb.collection("runs").doc();
    const result = await adminDb.runTransaction(async tx => {
      const existing = await tx.get(ref);
      if (existing.exists) return existing.data()?.deleting ? "deleting" : "existing";
      if ((Array.isArray(data.imageUrls) && data.imageUrls.length > 3) || (Array.isArray(data.imagePublicIds) && data.imagePublicIds.length > 3)) return "tooManyPhotos";
      const settings = await tx.get(adminDb.doc("appSettings/runningPoints"));
      const rules = settings.exists ? parseRunningPointsConfig(settings.data()) : RUN_POINTS;
      if (!rules) throw new Error("Neplatné nastavení aktivit.");
      if (!type || !rules.activeTypes.includes(type)) return "disabled";
      // Membership is only needed for a new submission, not for idempotent retries.
      const memberTeamIds = await getActiveTeamMemberships(adminDb, decoded.uid, undefined, tx);
      const attach=await attachTrackedMedia(adminDb,tx,decoded.uid,safeData.imageUrls,ref.path);
      attach();
      tx.set(adminDb.collection("activityJobs").doc(ref.id), activityJob(decoded.uid));
      invalidatePointLedger(adminDb, tx, decoded.uid);
      invalidateResultLedger(adminDb,tx,decoded.uid);
      // JSON prevents Firestore's nested-array restriction and keeps the feed small.
      if(recordedTrack && routePreview) tx.create(ref.collection("track").doc("gps"),{version:1,points:JSON.stringify(recordedTrack)});
      tx.create(ref, { ...safeData, ...(routePreview?{routePreview,routeOverview}:{}), teamIds: memberTeamIds, imagePublicIds: safeData.imageUrls.map(url=>cloudinaryPublicIdFromUrl(url)!).filter(Boolean), createdAt: Timestamp.now() });
      return "created";
    });
    if (result === "tooManyPhotos") return NextResponse.json({ error: "K záznamu lze přidat nejvýše tři fotografie." }, { status: 400 });
    if (result === "disabled") return NextResponse.json({ error: "Tato aktivita je nyní vypnutá." }, { status: 409 });
    if (result === "deleting") return NextResponse.json({ error: "Aktivita se právě maže." }, { status: 409 });
    const recalculated=await finishActivityJob(adminDb, ref.id).catch(error=>{console.error("Přepočet čeká na opakování.",error);return false;});
    return NextResponse.json({ ok: true, id: ref.id, recalculationPending: !recalculated });
  } catch (error) {
    const authError = authErrorResponse(error);
    if (authError) return NextResponse.json({ error: authError.message }, { status: authError.status });
    console.error("POST /api/runs/create:", error);
    return NextResponse.json({ error: "Aktivitu se nepodařilo uložit." }, { status: 500 });
  }
}

