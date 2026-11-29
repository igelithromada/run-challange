import { getAdminServices } from "../../lib/firebaseAdmin";
import { configuredRegistrationCode, matchesRegistrationCode, registrationCode } from "../../lib/registrationCode";
import { consumeRateLimit } from "../../../lib/rateLimit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { adminDb } = getAdminServices();
    const rate = await consumeRateLimit(adminDb, request, "registration-code", 60);
    if (!rate.allowed) {
      return Response.json({ error: "Příliš mnoho pokusů. Zkus to později." }, {
        status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) },
      });
    }

    const body = await request.json().catch(() => null);
    const submittedCode = registrationCode(body?.code);
    if (!submittedCode) return Response.json({ valid: false }, { status: 400 });
    const configuredCode = await configuredRegistrationCode(adminDb);
    if (!configuredCode) {
      return Response.json({ error: "Registrace není na serveru nakonfigurována." }, { status: 503 });
    }

    const valid = matchesRegistrationCode(submittedCode, configuredCode);
    return Response.json({ valid }, { status: valid ? 200 : 403 });
  } catch (error) {
    console.error("POST /api/registration-code:", error);
    return Response.json({ error: "Registrační kód se nepodařilo ověřit." }, { status: 500 });
  }
}
