import { NextResponse } from "next/server";
import { authErrorResponse, requireAdmin } from "../../../lib/apiAuth";
import { collectServiceUsage, pacificMidnight } from "../../../lib/serviceUsageServer";
import type { ServiceUsage } from "../../../lib/serviceUsage";
import { usageEmailConfigured, usageEmailRecipient, sendUsageTestEmail } from "../../../lib/usageAlerts";
import {consumeRateLimit} from "../../../../lib/rateLimit";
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
        data: collectServiceUsage(now,true),
      };
    }
    const [status,devices]=await Promise.all([adminDb.collection("appSettings").doc("usageAlertStatus").get(),adminDb.collection("adminUsagePushDevices").where("uid","==",decoded.uid).limit(1).get()]);
    return NextResponse.json({...await cache.data,emailConfigured:usageEmailConfigured(),emailRecipient:usageEmailRecipient(),pushRegistered:!devices.empty,lastScheduledCheck:status.data()?.checkedAt||null,lastPushAt:status.data()?.lastPushAt||null,lastEmailAt:status.data()?.lastSentAt||null}, { headers });
  } catch (error) {
    const authError = authErrorResponse(error);
    return NextResponse.json({ error: authError?.message || "Spotřebu se nepodařilo načíst." }, { status: authError?.status ?? 500, headers });
  }
}



// Only an authenticated administrator can trigger a test, and it always goes
// to the preconfigured recipient, never to an address from the request.
export async function POST(request:Request){
  try{
    const {adminDb}=await requireAdmin(request);
    if(!usageEmailConfigured())return NextResponse.json({error:"E-mailová upozornění nejsou nastavena."},{status:503,headers});
    // Reserve only a tiny portion of the daily Resend quota for tests.
    const limit=await consumeRateLimit(adminDb,request,"usage-email-test",2,{identity:"all",windowMs:24*60*60*1000});
    if(!limit.allowed)return NextResponse.json({error:"Denní limit zkušebních e-mailů byl dosažen."},{status:429,headers});
    await sendUsageTestEmail();
    return NextResponse.json({ok:true,emailConfigured:true,emailRecipient:usageEmailRecipient()},{headers});
  }catch(error){
    const authError=authErrorResponse(error);
    return NextResponse.json({error:authError?.message||"Zkušební e-mail se nepodařilo odeslat."},{status:authError?.status??502,headers});
  }
}
