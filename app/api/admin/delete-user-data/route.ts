import { invalidatePointLedger } from "../../../lib/pointLedgerServer";
import { syncRunTeamContributions } from "../../../lib/teams/contributions";
import { NextResponse } from "next/server";
import { type DocumentReference } from "firebase-admin/firestore";
import { requireAdmin, authErrorResponse } from "../../../lib/apiAuth";
import { collectCloudinaryPublicIds, deleteCloudinaryImages, isUserCloudinaryPublicId } from "../../../lib/cloudinaryAdmin";
import { reconcileChallengesForUser } from "../../../lib/challenges/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function deleteRunComments(runRef: DocumentReference) {
  const collections = await runRef.listCollections();
  for (const subcollection of collections) {
    const snapshot = await subcollection.get();
    for (let i = 0; i < snapshot.docs.length; i += 450) {
      const batch = runRef.firestore.batch();
      snapshot.docs.slice(i, i + 450).forEach(doc => batch.delete(doc.ref));
      await batch.commit();
    }
  }
}

export async function POST(request: Request) {
  try {
    const { decoded: admin, adminDb } = await requireAdmin(request);

    const body = await request.json().catch(() => ({}));
    const uid = typeof body.uid === "string" ? body.uid.trim() : "";
    if (!uid) {
      return NextResponse.json({ error: "Chybí ID uživatele." }, { status: 400 });
    }
    if (uid === admin.uid) {
      return NextResponse.json({ error: "Vlastní účet zde nemaž." }, { status: 400 });
    }

    const userRef = adminDb.collection("users").doc(uid);
    const exists = await adminDb.runTransaction(async tx => {
      const target = await tx.get(userRef);
      if (!target.exists) return false;
      tx.update(userRef, { blocked: true });
      return true;
    });
    if (!exists) return NextResponse.json({ error: "Uživatel neexistuje." }, { status: 404 });
    const runsSnapshot = await adminDb.collection("runs").where("uid", "==", uid).get();

    const imageUrls: string[] = [];
    const publicIds: string[] = [];
    for (const run of runsSnapshot.docs) {
      const data = run.data();
      if (Array.isArray(data.imageUrls)) {
        imageUrls.push(...data.imageUrls.filter((value: unknown): value is string => typeof value === "string"));
      }
      if (typeof data.imageUrl === "string") imageUrls.push(data.imageUrl);
      if (Array.isArray(data.imagePublicIds)) {
        publicIds.push(...data.imagePublicIds.filter((value: unknown): value is string => typeof value === "string" && isUserCloudinaryPublicId(value, uid)));
      }
    }

    publicIds.push(...collectCloudinaryPublicIds(imageUrls, uid));
    let cloudinaryResult = { deleted: 0, failed: [] as string[] };
    try {
      cloudinaryResult = await deleteCloudinaryImages(publicIds);
    } catch (error) {
      console.error("Cloudinary cleanup failed during admin data reset:", error);
      cloudinaryResult = { deleted: 0, failed: publicIds };
    }

    const refs = runsSnapshot.docs.map((item) => item.ref);
    // Block writes before cleanup and use the same idempotent bookkeeping
    // as individual activity deletion. No collection-group index is needed.
    for(const ref of refs){
      await ref.update({deleting:true});
      await syncRunTeamContributions(adminDb,ref.id);
    }
    // Runs must be gone before reconciliation; otherwise challenge results
    // would still include activities that this cleanup is about to delete.
    for (const ref of refs) await deleteRunComments(ref);
    for (let i = 0; i < refs.length; i += 450) {
      const batch = adminDb.batch();
      refs.slice(i, i + 450).forEach((ref) => batch.delete(ref));
      await batch.commit();
    }
    const ledgerBatch = adminDb.batch();
    invalidatePointLedger(adminDb, ledgerBatch, uid);
    await ledgerBatch.commit();
    await reconcileChallengesForUser(adminDb, uid);

    await adminDb.collection("users").doc(uid).set(
      {
        deletedDataAt: new Date().toISOString(),
        blocked: true,
      },
      { merge: true }
    );

    return NextResponse.json({
      ok: true,
      deletedRuns: refs.length,
      deletedImages: cloudinaryResult.deleted,
      cleanupWarnings: cloudinaryResult.failed.length
        ? ["Některé fotografie se nepodařilo automaticky odstranit z Cloudinary."]
        : [],
    });
  } catch (error) {
    const authError = authErrorResponse(error);
    if (authError) return NextResponse.json({ error: authError.message }, { status: authError.status });

    console.error("Admin delete activity data failed:", error);
    return NextResponse.json(
      { error: "Data aktivit se nepodařilo kompletně smazat." },
      { status: 500 }
    );
  }
}
