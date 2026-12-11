import {PHOTO_LIMITS,photoKind} from "../../../lib/photoLimits";
import { Timestamp } from "firebase-admin/firestore";
import { cloudinaryPublicIdFromUrl } from "../../../lib/cloudinaryAdmin";
import { NextResponse } from "next/server";
import crypto from "node:crypto";
import { requireUser, authErrorResponse } from "../../../lib/apiAuth";
import { isUserCloudinaryPublicId, userCloudinaryPrefix } from "../../../lib/cloudinaryAdmin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CLOUDINARY_TIMEOUT_MS = 15_000;
const ALLOWED_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

async function hasValidImageSignature(file: File): Promise<boolean> {
  const header = new Uint8Array(await file.slice(0, 12).arrayBuffer());
  const isJpeg = header.length >= 3 && header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff;
  const isPng = header.length >= 8 && header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47
    && header[4] === 0x0d && header[5] === 0x0a && header[6] === 0x1a && header[7] === 0x0a;
  const isWebp = header.length >= 12 && header[0] === 0x52 && header[1] === 0x49 && header[2] === 0x46 && header[3] === 0x46
    && header[8] === 0x57 && header[9] === 0x45 && header[10] === 0x42 && header[11] === 0x50;
  return isJpeg || isPng || isWebp;
}

function signUpload(params: Record<string, string>, secret: string) {
  const serialized = Object.entries(params)
    .filter(([, value]) => value !== "")
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, value]) => `${key}=${value}`)
    .join("&");

  return crypto.createHash("sha1").update(serialized + secret).digest("hex");
}

export async function POST(request: Request) {
  try {
    const { decoded, adminDb } = await requireUser(request);
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim();
    const apiKey = process.env.CLOUDINARY_API_KEY?.trim();
    const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim();

    if (!cloudName || !apiKey || !apiSecret) {
      return NextResponse.json({ error: "Úložiště obrázků není nakonfigurované." }, { status: 503 });
    }

    const form = await request.formData();
    const file = form.get("file");
    const kind = photoKind(form.get("kind"));
    const maxBytes = PHOTO_LIMITS[kind].bytes;

    if (!(file instanceof File)) {
      return NextResponse.json({ error: "Chybí obrázek." }, { status: 400 });
    }
    if (!ALLOWED_TYPES.has(file.type)) {
      return NextResponse.json({ error: "Povolené jsou pouze JPG, PNG a WebP." }, { status: 400 });
    }
    if (file.size <= 0 || file.size > maxBytes) {
      return NextResponse.json({ error: "Fotografie překračuje limit po komprimaci." }, { status: 413 });
    }
    if (!(await hasValidImageSignature(file))) {
      return NextResponse.json({ error: "Soubor neodpovídá povolenému typu obrázku." }, { status: 400 });
    }

    const timestamp = Math.floor(Date.now() / 1000).toString();
    const folder = `dolni-lhota/users/${decoded.uid}`;
    const assetName = `m2-${crypto.randomUUID()}`;
    const expectedId = `${folder}/${assetName}`;
    const inventoryId = crypto.createHash("sha256").update(expectedId).digest("hex");
    // Record the intended asset before any external write, even if upload times out.
    await adminDb.collection("mediaUploads").doc(inventoryId).create({publicId:expectedId,uid:decoded.uid,createdAt:Timestamp.now(),kind,lifecycleVersion:2,state:"pending",references:[],cleanupAfter:Timestamp.fromMillis(Date.now()+3*86400000)});
    const params = { folder, timestamp, public_id: assetName, overwrite: "false" };
    const signature = signUpload(params, apiSecret);

    const upload = new FormData();
    upload.append("file", file);
    upload.append("api_key", apiKey);
    upload.append("timestamp", timestamp);
    upload.append("folder", folder);
    upload.append("public_id", assetName);
    upload.append("overwrite", "false");
    upload.append("signature", signature);

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), CLOUDINARY_TIMEOUT_MS);

    let response: Response;
    try {
      response = await fetch(
        `https://api.cloudinary.com/v1_1/${cloudName}/image/upload`,
        { method: "POST", body: upload, cache: "no-store", signal: controller.signal }
      );
    } finally {
      clearTimeout(timeout);
    }

    const result = await response.json().catch(() => ({}));
    if (!response.ok || typeof result.secure_url !== "string") {
      console.error("Cloudinary upload failed:", response.status, result);
      return NextResponse.json({ error: "Obrázek se nepodařilo nahrát." }, { status: 502 });
    }

    const publicId = typeof result.public_id === "string" ? result.public_id : "";
    const secureUrl = result.secure_url;
    if (
      typeof secureUrl !== "string" ||
      publicId !== expectedId || cloudinaryPublicIdFromUrl(secureUrl) !== expectedId ||
      !isUserCloudinaryPublicId(publicId, decoded.uid) ||
      !publicId.startsWith(userCloudinaryPrefix(decoded.uid))
    ) {
      console.error("Cloudinary upload returned an unexpected asset:", {
        secureUrl: typeof secureUrl === "string" ? secureUrl.slice(0, 160) : "",
        publicId,
      });
      return NextResponse.json({ error: "Nahraný obrázek má neplatné údaje." }, { status: 502 });
    }

    await adminDb.collection("mediaUploads").doc(inventoryId).update({bytes:typeof result.bytes==="number"?result.bytes:file.size,uploadedAt:Timestamp.now()});
    return NextResponse.json({
      ok: true,
      secureUrl,
      publicId,
    });
  } catch (error) {
    const authResponse = authErrorResponse(error);
    if (authResponse) {
      return NextResponse.json({ error: authResponse.message }, { status: authResponse.status });
    }

    if (error instanceof Error && error.name === "AbortError") {
      return NextResponse.json({ error: "Nahrávání obrázku trvalo příliš dlouho." }, { status: 504 });
    }

    console.error("POST /api/media/upload:", error);
    return NextResponse.json({ error: "Obrázek se nepodařilo nahrát." }, { status: 500 });
  }
}
