import { NextResponse } from "next/server";
import { authErrorResponse, requireAdmin } from "../../../lib/apiAuth";
import { collectServiceUsage, pacificMidnight } from "../../../lib/serviceUsageServer";
import type { ServiceUsage } from "../../../lib/serviceUsage";
import { usageEmailConfigured } from "../../../lib/usageAlerts";
export const runtime = "nodejs";
const headers = { "Cache-Control": "private, no-store" };

let cache: { expires: number; data: Promise<ServiceUsage> } | undefined;

export async function GET(request: Request) {
  try {
    const {adminDb,decoded}=await requireAdmin(request);
    const now = new Date();
    const timestamp = now.getTime();
    // Do not serve yesterday's Firestore counters after the Pacific reset.
    const nextReset = pacificMidnight(new Date(timestamp + 5 * 60_000)).getTime();
    if (!cache || cache.expires <= timestamp) {
      cache = {
        expires: nextReset > timestamp ? Math.min(nextReset,timestamp+5*60_000) : timestamp + 5 * 60_000,
        data: collectServiceUsage(now),
      };
    }
    const [status,devices]=await Promise.all([adminDb.collection("appSettings").doc("usageAlertStatus").get(),adminDb.collection("adminUsagePushDevices").where("uid","==",decoded.uid).limit(1).get()]);
    return NextResponse.json({...await cache.data,emailConfigured:usageEmailConfigured(),pushRegistered:!devices.empty,lastScheduledCheck:status.data()?.checkedAt||null,lastPushAt:status.data()?.lastPushAt||null,lastEmailAt:status.data()?.lastSentAt||null}, { headers });
  } catch (error) {
    const authError = authErrorResponse(error);
    return NextResponse.json({ error: authError?.message || "Spotřebu se nepodařilo načíst." }, { status: authError?.status ?? 500, headers });
  }
}
