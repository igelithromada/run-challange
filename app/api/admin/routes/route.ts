import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { requireAdmin, authErrorResponse } from "../../../lib/apiAuth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

import { analyzeGpx, formatGpxDistance, gpxWarnings, MAX_GPX_SIZE, type GpxAnalysis } from "../../../lib/gpx";
import {isRouteDifficulty} from "../../../lib/routeDifficulty";

type AdminRoute = { id: string; isStatic: false; deleted?: boolean; disabled?: boolean; [key: string]: unknown };

const MAX_GPXS = MAX_GPX_SIZE;
const CLOUDINARY_TIMEOUT_MS = 20_000;

function signUpload(params: Record<string, string>, secret: string) {
  const serialized = Object.entries(params)
    .filter(([, value]) => value !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");
  return crypto.createHash("sha1").update(serialized + secret).digest("hex");
}

function clean(value: unknown, max = 300) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}


async function deleteCloudinaryRaw(publicId: string) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret || !publicId.startsWith("dolni-lhota/routes/")) throw new Error("Soubor trasy nelze bezpečně odstranit.");
  const timestamp = Math.floor(Date.now() / 1000).toString();
  const signature = signUpload({ public_id: publicId, timestamp }, apiSecret);
  const form = new URLSearchParams({ public_id: publicId, timestamp, api_key: apiKey, signature });
  const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/raw/destroy`, { method: "POST", body: form, signal: AbortSignal.timeout(CLOUDINARY_TIMEOUT_MS) });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || !["ok", "not found"].includes(result.result)) throw new Error("Soubor trasy se nepodařilo odstranit.");
}

const invalidGpx = (analysis:GpxAnalysis|null) => !analysis?"Soubor neobsahuje platnou GPX trasu alespoň se dvěma body.":analysis.summary.invalidCoordinates?"GPX obsahuje neplatné souřadnice. Oprav soubor a nahraj jej znovu.":null;


async function uploadGpx(file: File, uid: string) {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();
  if (!cloudName || !apiKey || !apiSecret) throw new Error("Úložiště tras není nakonfigurované.");

  const timestamp = Math.floor(Date.now() / 1000).toString();
  const folder = "dolni-lhota/routes";
  const publicId = `${uid}-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
  const params = { folder, public_id: publicId, timestamp };
  const signature = signUpload(params, apiSecret);

  const form = new FormData();
  form.append("file", file);
  form.append("api_key", apiKey);
  form.append("timestamp", timestamp);
  form.append("folder", folder);
  form.append("public_id", publicId);
  form.append("signature", signature);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), CLOUDINARY_TIMEOUT_MS);
  try {
    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/raw/upload`, {
      method: "POST", body: form, cache: "no-store", signal: controller.signal,
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.secure_url !== "string") {
      console.error("Route GPX Cloudinary upload failed:", response.status, result);
      throw new Error("GPX se nepodařilo uložit.");
    }
    return { secureUrl: result.secure_url as string, publicId: typeof result.public_id === "string" ? result.public_id : publicId };
  } finally {
    clearTimeout(timeout);
  }
}

export async function GET(request: Request) {
  try {
    const { adminDb } = await requireAdmin(request);
    const snapshot = await adminDb.collection("recommendedRoutes").orderBy("createdAt", "desc").get();
    const dynamicRoutes = snapshot.docs
      .map(doc => ({ id: doc.id, isStatic: false, ...doc.data() }) as AdminRoute)
      ; // Keep pending deletions visible to administrators for retry.
    return NextResponse.json({ routes: dynamicRoutes });
  } catch (error) {
    const auth = authErrorResponse(error);
    if (auth) return NextResponse.json({ error: auth.message }, { status: auth.status });
    console.error("GET /api/admin/routes:", error);
    return NextResponse.json({ error: "Trasy se nepodařilo načíst." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const { decoded, adminDb } = await requireAdmin(request);
    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return NextResponse.json({ error: "Vyber GPX soubor." }, { status: 400 });
    if (file.size <= 0 || file.size > MAX_GPXS) return NextResponse.json({ error: "GPX může mít maximálně 15 MB." }, { status: 413 });
    const filename = file.name.toLowerCase();
    if (!filename.endsWith(".gpx")) return NextResponse.json({ error: "Nahraj soubor s příponou .gpx." }, { status: 400 });

    const name = clean(form.get("name"), 120);
    const description = clean(form.get("description"), 500);
    if (!name) return NextResponse.json({ error: "Chybí název trasy." }, { status: 400 });

    const choice=form.get("difficulty")??"auto";
    if(choice!=="auto"&&!isRouteDifficulty(choice))return NextResponse.json({error:"Neplatná obtížnost trasy."},{status:400});
    const analysis=analyzeGpx(await file.text());
    const problem=invalidGpx(analysis);
    if(problem||!analysis)return NextResponse.json({error:problem},{status:400});
    const distance=formatGpxDistance(analysis.summary.distanceKm);
    const uploaded = await uploadGpx(file, decoded.uid);
    const ref = adminDb.collection("recommendedRoutes").doc();
    try { await ref.set({
      name, activity: "běh i chůze", description, distance, difficulty:choice, gpxSummary:analysis.summary,
      gpxUrl: uploaded.secureUrl, gpxPublicId: uploaded.publicId,
      mapUrl: "https://mapy.com/fnc/v1/gpx?url=" + encodeURIComponent(uploaded.secureUrl),
      groupId: "vlastni-trasy", groupTitle: "Vlastní doporučené trasy", groupSubtitle: "",
      createdAt: new Date(), createdBy: decoded.uid,
    }); } catch(error) {
      // A transport failure may occur after a successful database commit.
      // Only remove the uploaded asset if the document is confirmed absent.
      const saved = await ref.get().catch(()=>null);
      if(saved && !saved.exists) await deleteCloudinaryRaw(uploaded.publicId).catch(cleanupError=>console.warn("GPX cleanup:",cleanupError));
      if(!saved?.exists || saved.data()?.gpxPublicId !== uploaded.publicId) throw error;
    }
    return NextResponse.json({ ok: true, id: ref.id, warnings:gpxWarnings(analysis.summary) });
  } catch (error) {
    const auth = authErrorResponse(error);
    if (auth) return NextResponse.json({ error: auth.message }, { status: auth.status });
    console.error("POST /api/admin/routes:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Trasu se nepodařilo uložit." }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const { decoded, adminDb } = await requireAdmin(request);
    const form = await request.formData();
    const id = clean(form.get("id"), 128);
    if (!id||id.includes("/")||id==="."||id==="..") return NextResponse.json({ error: "Neplatné ID trasy." }, { status: 400 });
    const name = clean(form.get("name"), 120);
    const description = clean(form.get("description"), 500);
    if (!name) return NextResponse.json({ error: "Chybí název trasy." }, { status: 400 });
    const ref = adminDb.collection("recommendedRoutes").doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) return NextResponse.json({ error: "Trasa neexistuje." }, { status: 404 });
    const current = snapshot.data() || {};
    if(current.deleted) return NextResponse.json({error:"Trasa čeká na dokončení odstranění."},{status:409});
    const file = form.get("file");
    const choice=form.get("difficulty");
    if(choice!==null&&choice!=="auto"&&!isRouteDifficulty(choice))return NextResponse.json({error:"Neplatná obtížnost trasy."},{status:400});
    let analysis:GpxAnalysis|null=null;
    let uploaded: { secureUrl: string; publicId: string } | null = null;
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_GPXS) return NextResponse.json({ error: "GPX může mít maximálně 15 MB." }, { status: 413 });
      if (!file.name.toLowerCase().endsWith(".gpx")) return NextResponse.json({ error: "Nahraj soubor s příponou .gpx." }, { status: 400 });
      analysis=analyzeGpx(await file.text());
      const problem=invalidGpx(analysis);
      if(problem||!analysis)return NextResponse.json({error:problem},{status:400});
      uploaded = await uploadGpx(file, decoded.uid);
    }
    const nextData: Record<string, unknown> = {
      name, activity: "běh i chůze", description,
      updatedAt: new Date(), updatedBy: decoded.uid,
    };
    if(choice!==null)nextData.difficulty=choice;
    if (uploaded&&analysis) {
      nextData.distance = formatGpxDistance(analysis.summary.distanceKm);
      nextData.gpxSummary = analysis.summary;
      nextData.gpxUrl = uploaded.secureUrl;
      nextData.gpxPublicId = uploaded.publicId;
      nextData.mapUrl = "https://mapy.com/fnc/v1/gpx?url=" + encodeURIComponent(uploaded.secureUrl);
    }
    try { await ref.update(nextData, {lastUpdateTime:snapshot.updateTime}); }
    catch(error) {
      const saved = await ref.get().catch(()=>null);
      if(uploaded && saved && saved.data()?.gpxPublicId !== uploaded.publicId) await deleteCloudinaryRaw(uploaded.publicId).catch(cleanupError=>console.warn("GPX cleanup:",cleanupError));
      if(!uploaded || saved?.data()?.gpxPublicId !== uploaded.publicId) throw error;
    }
    let cleanupWarning = false;
    if (uploaded && typeof current.gpxPublicId === "string" && current.gpxPublicId) await deleteCloudinaryRaw(current.gpxPublicId).catch(error=>{cleanupWarning=true;console.warn("GPX cleanup:",error);});
    return NextResponse.json({ ok: true, cleanupWarning, warnings:analysis?gpxWarnings(analysis.summary):[] });
  } catch (error) {
    const auth = authErrorResponse(error);
    if (auth) return NextResponse.json({ error: auth.message }, { status: auth.status });
    console.error("PUT /api/admin/routes:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : "Trasu se nepodařilo upravit." }, { status: 500 });
  }
}
export async function DELETE(request: Request) {
  try {
    const { decoded, adminDb } = await requireAdmin(request);
    const body = await request.json().catch(() => ({}));
    const id = clean(body?.id, 128);
    const action=body?.action;
    if(!["activate","deactivate","delete"].includes(action))return NextResponse.json({error:"Neplatná operace."},{status:400});

    if (!id||id.includes("/")||id==="."||id==="..") return NextResponse.json({ error: "Neplatné ID trasy." }, { status: 400 });

    const ref = adminDb.collection("recommendedRoutes").doc(id);
    const snapshot = await ref.get();
    if (!snapshot.exists) return NextResponse.json({ error: "Trasa neexistuje." }, { status: 404 });

    if (action === "delete") {
      const publicId = typeof snapshot.data()?.gpxPublicId === "string" ? snapshot.data()?.gpxPublicId : "";
      // Keep a retryable record until the external file is removed.
      await ref.update({deleted:true,disabled:true}, {lastUpdateTime:snapshot.updateTime});
      if (publicId) await deleteCloudinaryRaw(publicId);
      await ref.delete();
    } else {
      if(snapshot.data()?.deleted) return NextResponse.json({error:"Trasa čeká na dokončení odstranění."},{status:409});
      await ref.update({
        disabled: action === "deactivate",
        deleted: false,
        updatedAt: new Date(),
        updatedBy: decoded.uid,
      }, {lastUpdateTime:snapshot.updateTime});
    }

    return NextResponse.json({ ok: true, action });
  } catch (error) {
    const auth = authErrorResponse(error);
    if (auth) return NextResponse.json({ error: auth.message }, { status: auth.status });
    return NextResponse.json({ error: "Trasu se nepodařilo změnit." }, { status: 500 });
  }
}
