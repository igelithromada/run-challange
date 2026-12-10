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
    if (body?.channel === "chat") {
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
