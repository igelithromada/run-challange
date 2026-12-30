import { NextResponse } from "next/server";
import { authErrorResponse, requireAdmin } from "../../../lib/apiAuth";
import { configuredRegistrationQuestion, registrationAnswer, registrationQuestion } from "../../../lib/registrationCode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function GET(request: Request) {
  try {
    const { adminDb } = await requireAdmin(request);
    const config = await configuredRegistrationQuestion(adminDb);
    // Allow an administrator to repair an incomplete configuration.
    return NextResponse.json(config ?? {question: "", answer: ""}, { headers: noStore });
  } catch (error) {
    const status = authErrorResponse(error)?.status ?? 500;
    return NextResponse.json({ error: status === 403 ? "Nemáš oprávnění správce." : "Registrační otázku se nepodařilo načíst." }, { status, headers: noStore });
  }
}

export async function POST(request: Request) {
  try {
    const { adminDb } = await requireAdmin(request);
    const body = await request.json().catch(() => ({}));
    const question = registrationQuestion(body?.question);
    const answer = registrationAnswer(body?.answer);
    if (!question || !answer) {
      return NextResponse.json({ error: "Vyplň otázku (8 až 240 znaků) a správnou odpověď (1 až 128 znaků)." }, { status: 400, headers: noStore });
    }

    // Replace only the dedicated registration document, removing the obsolete code.
    await adminDb.collection("appConfig").doc("registration").set({
      question,
      answer,
      updatedAt: new Date(),
      source: "admin",
    });

    return NextResponse.json({ ok: true }, { headers: noStore });
  } catch (error) {
    const status = authErrorResponse(error)?.status ?? 500;
    return NextResponse.json({ error: status === 403 ? "Nemáš oprávnění správce." : "Registrační otázku se nepodařilo uložit." }, { status, headers: noStore });
  }
}
