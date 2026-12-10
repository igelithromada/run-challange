import webpush from "web-push";
import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { requireUser, authErrorResponse } from "../../../lib/apiAuth";
import { chatPushReady } from "../../../lib/chatPush";
import { isValidPushSubscription } from "../../../lib/validation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { decoded, adminDb, profile } = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const adminChannel = body?.channel === "admin-usage";
    if(adminChannel && profile?.data()?.role !== "admin") return NextResponse.json({error:"Nemáš oprávnění správce."},{status:403});
    const collection = adminChannel ? "adminUsagePushDevices" : "chatPushDevices";
    if ((body?.channel === "chat" || adminChannel) && body?.action === "status") {
      const endpoint = typeof body.endpoint === "string" ? body.endpoint : "";
      const id = createHash("sha256").update(endpoint).digest("hex");
      const device = endpoint ? await adminDb.collection(collection).doc(id).get() : null;
      return NextResponse.json({ enabled: device?.data()?.uid === decoded.uid, ready: chatPushReady() },
        { headers: { "Cache-Control": "private, no-store" } });
    }
    if(adminChannel && body?.action === "test") {
      if(!chatPushReady())return NextResponse.json({error:"Push není nakonfigurován."},{status:503});
      const endpoint=typeof body.endpoint==="string"?body.endpoint:"";
      if(!endpoint||endpoint.length>4096)return NextResponse.json({error:"Zařízení není registrováno."},{status:400});
      const ref=adminDb.collection(collection).doc(createHash("sha256").update(endpoint).digest("hex"));
      const subscription=await adminDb.runTransaction(async tx=>{
        const device=await tx.get(ref);const data=device.data();
        if(data?.uid!==decoded.uid||!isValidPushSubscription(data.subscription))return null;
        if(Date.now()-Number(data.lastTestAt||0)<60000)return false;
        tx.update(ref,{lastTestAt:Date.now()});return data.subscription;
      });
      if(subscription===false)return NextResponse.json({error:"Test lze odeslat nejvýše jednou za minutu."},{status:429});
      if(!subscription)return NextResponse.json({error:"Nejdřív povol upozornění na tomto zařízení."},{status:404});
      await webpush.sendNotification(subscription,JSON.stringify({title:"Zkouška upozornění",body:"Dolní Lhota v pohybu – test upozornění na limity.",tag:"admin-usage-test",url:"/admin"}),{vapidDetails:{subject:process.env.VAPID_SUBJECT!.trim(),publicKey:process.env.VAPID_PUBLIC_KEY!.trim(),privateKey:process.env.VAPID_PRIVATE_KEY!.trim()},TTL:120,timeout:5000});
      return NextResponse.json({ok:true});
    }
    const subscription = body?.subscription;
    if (!isValidPushSubscription(subscription)) {
      return NextResponse.json({ error: "Neplatné předplatné notifikací." }, { status: 400 });
    }

    const id = createHash("sha256").update(String(subscription.endpoint)).digest("hex").slice(0, 64);
    if (body?.channel === "chat" || body?.channel === "admin-usage") {
      if (!chatPushReady()) return NextResponse.json({ error: "Systémová upozornění chatu zatím nejsou dostupná." }, { status: 503 });
      const ref = adminDb.collection(collection).doc(id);
      await ref.set({ uid: decoded.uid, subscription, updatedAt: new Date() });
      return NextResponse.json({ ok: true });
    }
    await adminDb.collection("users").doc(decoded.uid).collection("pushSubscriptions").doc(id).set({
      ...subscription,
      updatedAt: new Date(),
      userAgent: request.headers.get("user-agent") || "",
    }, { merge: true });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const authError = authErrorResponse(error);
    if (authError) return NextResponse.json({ error: authError.message }, { status: authError.status });
    console.error("POST /api/notifications/subscribe:", error);
    return NextResponse.json({ error: "Notifikace se nepodařilo zapnout." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { decoded, adminDb } = await requireUser(request);
    const body = await request.json().catch(() => ({}));
    const collection = body?.channel === "admin-usage" ? "adminUsagePushDevices" : "chatPushDevices";
    const endpoint = typeof body?.endpoint === "string" ? body.endpoint.trim() : "";
    if (!endpoint) return NextResponse.json({ error: "Chybí identifikátor notifikace." }, { status: 400 });

    const id = createHash("sha256").update(endpoint).digest("hex").slice(0, 64);
    if (body?.channel === "chat" || body?.channel === "admin-usage") {
      const ref = adminDb.collection(collection).doc(id);
      await adminDb.runTransaction(async tx => {
        const device = await tx.get(ref);
        if (device.data()?.uid === decoded.uid) tx.delete(ref);
      });
      return NextResponse.json({ ok: true });
    }
    await adminDb.collection("users").doc(decoded.uid).collection("pushSubscriptions").doc(id).delete();

    return NextResponse.json({ ok: true });
  } catch (error) {
    const authError = authErrorResponse(error);
    if (authError) return NextResponse.json({ error: authError.message }, { status: authError.status });
    console.error("DELETE /api/notifications/subscribe:", error);
    return NextResponse.json({ error: "Notifikaci se nepodařilo vypnout." }, { status: 500 });
  }
}
