
const CLOUD_NAME = process.env.CLOUDINARY_CLOUD_NAME || "dvb4jm8cw";
const API_KEY = process.env.CLOUDINARY_API_KEY;
const API_SECRET = process.env.CLOUDINARY_API_SECRET;

function requireCloudinaryCredentials() {
  if (!API_KEY || !API_SECRET || !CLOUD_NAME) {
    throw new Error("Chybí CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY nebo CLOUDINARY_API_SECRET.");
  }
}

export function cloudinaryPublicIdFromUrl(url: string | undefined): string | null {
  if (!url || !url.includes("res.cloudinary.com/")) return null;

  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:" || parsed.hostname !== "res.cloudinary.com" || parsed.username || parsed.password || parsed.port || !parsed.pathname.startsWith(`/${CLOUD_NAME}/image/upload/`)) return null;
    const marker = "/image/upload/";
    const index = parsed.pathname.indexOf(marker);
    if (index < 0) return null;

    let value = parsed.pathname.slice(index + marker.length);
    const parts = value.split("/").filter(Boolean);
    if (!parts.length) return null;

    // Legacy avatars can contain crop/resize transformations before the version.
    // Only strip a version preceded by Cloudinary-style transformation segments;
    // ordinary folders/public IDs must never be treated as transformations.
    const versionIndex=parts.findIndex(part=>/^v\d+$/.test(part));
    const transformationSegment=(part:string)=>part.split(",").every(component=>/^[a-z][a-z0-9]*_[^/]+$/i.test(component));
    if(versionIndex>=0&&parts.slice(0,versionIndex).every(transformationSegment))parts.splice(0,versionIndex+1);
    if (!parts.length) return null;

    const last = parts[parts.length - 1];
    parts[parts.length - 1] = last.replace(/\.[a-z0-9]+$/i, "");
    const publicId = decodeURIComponent(parts.join("/")).trim();

    return publicId || null;
  } catch {
    return null;
  }
}

export function userCloudinaryPrefix(uid: string): string {
  return `dolni-lhota/users/${uid}/`;
}

export function isUserCloudinaryPublicId(publicId: string, uid: string): boolean {
  return publicId.length <= 255 && publicId.startsWith(userCloudinaryPrefix(uid));
}

export function collectCloudinaryPublicIds(urls: Array<string | undefined>, uid?: string): string[] {
  const ids = urls.map(cloudinaryPublicIdFromUrl).filter((id): id is string => Boolean(id));
  return [...new Set(uid ? ids.filter(id => isUserCloudinaryPublicId(id, uid)) : ids)];
}

export async function deleteCloudinaryImages(publicIds: string[]) {
  if (!publicIds.length) return { deleted: 0, failed: [] as string[] };
  requireCloudinaryCredentials();

  const uniqueIds = [...new Set(publicIds)];
  const failed: string[] = [];
  let deleted = 0;

  // Cloudinary Admin API accepts up to 100 public IDs per request.
  for (let i = 0; i < uniqueIds.length; i += 100) {
    const batch = uniqueIds.slice(i, i + 100);
    const body = new URLSearchParams();
    batch.forEach((publicId) => body.append("public_ids[]", publicId));
    body.set("invalidate", "true");

    const basic = Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64");
    const response = await fetch(
      `https://api.cloudinary.com/v1_1/${CLOUD_NAME}/resources/image/upload`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Basic ${basic}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
        cache: "no-store",
        signal: AbortSignal.timeout(15000),
      }
    );

    const result = await response.json().catch(() => ({}));
    if (!response.ok) {
      failed.push(...batch);
      console.error("Cloudinary delete failed:", response.status, result);
      continue;
    }

    const deletedMap = result?.deleted && typeof result.deleted === "object" ? result.deleted : {};
    for (const publicId of batch) {
      if (deletedMap[publicId] === "deleted" || deletedMap[publicId] === "not_found") {
        deleted++;
      } else {
        failed.push(publicId);
      }
    }
  }

  return { deleted, failed };
}

export async function getCloudinaryUsage(date?:string) {
  requireCloudinaryCredentials();
  const basic = Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64");
  const url = new URL(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/usage`);
  if(date)url.searchParams.set("date",date);
  const response = await fetch(url.toString(), {
    headers: { Authorization: `Basic ${basic}` },
    cache: "no-store",
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Cloudinary Usage HTTP ${response.status}`);
  return response.json();
}


export type PhotoInventoryAsset={publicId:string;createdAt:string;bytes:number;url?:string;assetId?:string;version?:number};

/** Read-only inventory, bounded to a single provider page per admin request. */
export async function listApplicationAssets(cursor?: string):Promise<{assets:PhotoInventoryAsset[];nextCursor:string|null}> {
  requireCloudinaryCredentials();
  const url = new URL(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/resources/image/upload`);
  url.searchParams.set("prefix","dolni-lhota/users/");
  url.searchParams.set("max_results","100");
  if(cursor)url.searchParams.set("next_cursor",cursor);
  const basic = Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64");
  const response=await fetch(url,{headers:{Authorization:`Basic ${basic}`},cache:"no-store",signal:AbortSignal.timeout(10000)});
  if(!response.ok)throw new Error("Inventuru obrázků se nepodařilo načíst.");
  const data=await response.json();
  if(!Array.isArray(data.resources))throw new Error("Neplatná odpověď úložiště.");
  return {
    assets:data.resources.filter((asset:{public_id?:unknown})=>typeof asset.public_id==="string"&&asset.public_id.startsWith("dolni-lhota/users/")).map((asset:{public_id:string;created_at?:string;bytes?:number;secure_url?:string})=>({publicId:asset.public_id,createdAt:asset.created_at||"",bytes:Number.isFinite(asset.bytes)?asset.bytes:0,url:cloudinaryPublicIdFromUrl(asset.secure_url)===asset.public_id?asset.secure_url:""})),
    nextCursor:typeof data.next_cursor==="string"?data.next_cursor:null
  };
}


// The first versions of this app uploaded to Cloudinary's dynamic asset
// folder "runs", while their public IDs were at the root. Search by actual
// asset folder, not public-ID prefix. Do not include sample or raw assets.
export async function listLegacyApplicationAssets(cursor?:string):Promise<{assets:(PhotoInventoryAsset&{legacy:true})[];nextCursor:string|null}> {
  requireCloudinaryCredentials();
  const response=await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/resources/search`,{
    method:"POST",
    headers:{Authorization:`Basic ${Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64")}`,"Content-Type":"application/json"},
    body:JSON.stringify({expression:'resource_type:image AND type:upload AND asset_folder="runs"',max_results:100,...(cursor?{next_cursor:cursor}:{})}),
    cache:"no-store",signal:AbortSignal.timeout(10000)
  });
  if(!response.ok)throw new Error("Starší fotografie se nepodařilo načíst.");
  const data=await response.json();
  if(!Array.isArray(data.resources))throw new Error("Neplatná odpověď úložiště.");
  return {
    assets:data.resources.filter((a:{asset_folder?:unknown;resource_type?:unknown;type?:unknown;public_id?:unknown})=>a.asset_folder==="runs"&&a.resource_type==="image"&&a.type==="upload"&&typeof a.public_id==="string"&&/^[A-Za-z0-9_-]{1,255}$/.test(a.public_id)).map((a:{public_id:string;created_at?:string;bytes?:number;secure_url?:string;asset_id?:string;version?:number})=>({publicId:a.public_id,createdAt:typeof a.created_at==="string"?a.created_at:"",bytes:Number.isFinite(a.bytes)?a.bytes as number:0,url:cloudinaryPublicIdFromUrl(a.secure_url)===a.public_id?a.secure_url:"",assetId:typeof a.asset_id==="string"&&/^[a-f0-9]{32}$/i.test(a.asset_id)?a.asset_id:undefined,version:typeof a.version==="number"&&Number.isSafeInteger(a.version)&&a.version>0?a.version:undefined,legacy:true as const})),
    nextCursor:typeof data.next_cursor==="string"?data.next_cursor:null
  };
}

// Re-read the immutable asset directly, rather than trusting a possibly stale
// inventory row or a client-supplied public ID. No foreign folder is eligible.
export async function verifyLegacyApplicationAsset(publicId:string,assetId:string,version:number):Promise<{createdAt:string}|null>{
  if(!/^[A-Za-z0-9_-]{1,255}$/.test(publicId)||!/^[a-f0-9]{32}$/i.test(assetId)||!Number.isSafeInteger(version)||version<=0)return null;
  requireCloudinaryCredentials();
  const response=await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/resources/${encodeURIComponent(assetId)}`,{
    headers:{Authorization:`Basic ${Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64")}`},cache:"no-store",signal:AbortSignal.timeout(10000)
  });
  if(response.status===404)return null;
  if(!response.ok)throw new Error("Cloudinary neumožnil ověřit fotografii.");
  const a=await response.json();
  if(a.asset_id!==assetId||a.public_id!==publicId||a.asset_folder!=="runs"||a.resource_type!=="image"||a.type!=="upload"||a.version!==version||typeof a.created_at!=="string"||!Number.isFinite(Date.parse(a.created_at)))return null;
  return {createdAt:a.created_at};
}

// The verified immutable ID prevents deleting a replacement with the same
// public ID. Do not send a prefix, a folder or other assets to this endpoint.
export async function deleteLegacyApplicationAsset(publicId:string,assetId:string):Promise<boolean>{
  if(!/^[A-Za-z0-9_-]{1,255}$/.test(publicId)||!/^[a-f0-9]{32}$/i.test(assetId))return false;
  requireCloudinaryCredentials();
  const body=new URLSearchParams({"asset_ids[]":assetId,invalidate:"true"});
  const response=await fetch(`https://api.cloudinary.com/v1_1/${encodeURIComponent(CLOUD_NAME)}/resources`,{
    method:"DELETE",headers:{Authorization:`Basic ${Buffer.from(`${API_KEY}:${API_SECRET}`).toString("base64")}`,"Content-Type":"application/x-www-form-urlencoded"},body,cache:"no-store",signal:AbortSignal.timeout(15000)
  });
  const result=await response.json().catch(()=>null);
  if(!response.ok||result?.partial===true||!result?.deleted)return false;
  const status=result.deleted[assetId]??result.deleted[publicId];
  return status==="deleted"||status==="not_found";
}
