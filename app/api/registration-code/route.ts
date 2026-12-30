import { getAdminServices } from "../../lib/firebaseAdmin";
import { configuredRegistrationQuestion, matchesRegistrationAnswer, registrationAnswer, REGISTRATION_ATTEMPT_LIMIT, REGISTRATION_ATTEMPT_SCOPE } from "../../lib/registrationCode";
import { consumeRateLimit } from "../../../lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const noStore = { "Cache-Control": "no-store" };

export async function GET() {
  try {
    const { adminDb } = getAdminServices();
    const config = await configuredRegistrationQuestion(adminDb);
    if (!config) return Response.json({ error: "Registrační otázka teď není dostupná." }, { status: 503, headers: noStore });
    return Response.json({ question: config.question }, { headers: noStore });
  } catch {
    return Response.json({ error: "Otázku se nepodařilo načíst. Zkus to znovu." }, { status: 500, headers: noStore });
  }
}

export async function POST(request: Request) {
  try {
    const { adminDb } = getAdminServices();
    const rate = await consumeRateLimit(adminDb, request, REGISTRATION_ATTEMPT_SCOPE, REGISTRATION_ATTEMPT_LIMIT);
    if (!rate.allowed) {
      return Response.json({ error: "Příliš mnoho pokusů. Zkus to později." }, {
        status: 429, headers: { ...noStore, "Retry-After": String(rate.retryAfterSeconds) },
      });
    }
    const body = await request.json().catch(() => null);
    const answer = registrationAnswer(body?.answer);
    // Previous cached clients cannot use the old code parameter.
    if (!answer) return Response.json({ valid: false }, { status: 400, headers: noStore });
    const config = await configuredRegistrationQuestion(adminDb);
    if (!config) {
      return Response.json({ error: "Registrační otázka teď není dostupná." }, { status: 503, headers: noStore });
    }
    const valid = matchesRegistrationAnswer(answer, config.answer);
    return Response.json({ valid, question: config.question }, { status: valid ? 200 : 403, headers: noStore });
  } catch {
    console.error("POST /api/registration-code: ověření odpovědi se nezdařilo.");
    return Response.json({ error: "Odpověď se nepodařilo ověřit." }, { status: 500, headers: noStore });
  }
}
