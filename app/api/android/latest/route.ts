import { NextResponse } from "next/server";

const RELEASE = "https://github.com/igelithromada/run-challange/releases/download/android-test/";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const response = await fetch(RELEASE + "latest.json", { next: { revalidate: 60 }, signal: AbortSignal.timeout(6000) });
    if (!response.ok) throw new Error("Release manifest is unavailable");
    const data = await response.json();
    if (typeof data.version !== "string" || !/^\d+\.\d+\.\d+[-.a-zA-Z0-9]*$/.test(data.version) ||
      !Number.isInteger(data.versionCode) || data.versionCode <= 0 ||
      typeof data.file !== "string" || !/^Dolni-Lhota-v-pohybu-[a-zA-Z0-9.-]+\.apk$/.test(data.file) ||
      !Number.isInteger(data.bytes) || data.bytes <= 0 || data.bytes > 100_000_000 ||
      typeof data.sha256 !== "string" || !/^[a-f0-9]{64}$/.test(data.sha256)) {
      throw new Error("Invalid release manifest");
    }
    return NextResponse.json({version:data.version,versionCode:data.versionCode,bytes:data.bytes,sha256:data.sha256,stableSigning:data.stableSigning===true,url:RELEASE+data.file},{
      headers:{"Cache-Control":"public, max-age=60, stale-while-revalidate=300"}
    });
  } catch {
    return NextResponse.json({error:"Informace o verzi se nepodařilo načíst."},{status:503,headers:{"Cache-Control":"no-store"}});
  }
}
