import { NextResponse } from "next/server";
import { authErrorResponse, requireAdmin } from "../../../lib/apiAuth";
import { configuredRegistrationCode, registrationCode } from "../../../lib/registrationCode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const { adminDb } = await requireAdmin(request);
    return NextResponse.json({ code: await configuredRegistrationCode(adminDb) ?? "" });
  } catch (error) {
    const status = authErrorResponse(error)?.status ?? 500;
    return NextResponse.json({ error: status === 403 ? "Nemáš oprávnění správce." : "Registrační kód se nepodařilo načíst." }, { status });
  }
}

export async function POST(request: Request) {
  try {
    const { adminDb } = await requireAdmin(request);
    const body = await request.json().catch(() => ({}));
    const code = registrationCode(body?.code);
    if (!code) {
      return NextResponse.json({ error: "Registrační kód musí mít 4 až 128 znaků." }, { status: 400 });
    }

    await adminDb.collection("appConfig").doc("registration").set({
      code,
      updatedAt: new Date(),
      source: "admin",
    }, { merge: true });

    return NextResponse.json({ ok: true });
  } catch (error) {
    const status = authErrorResponse(error)?.status ?? 500;
    return NextResponse.json({ error: status === 403 ? "Nemáš oprávnění správce." : "Registrační kód se nepodařilo uložit." }, { status });
  }
}
