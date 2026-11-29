import { getAdminServices } from "../../lib/firebaseAdmin";
import { configuredRegistrationCode, matchesRegistrationCode, registrationCode } from "../../lib/registrationCode";
import { consumeRateLimit } from "../../../lib/rateLimit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { adminAuth, adminDb } = getAdminServices();
    const rate = await consumeRateLimit(adminDb, request, "register", 30);
    if (!rate.allowed) {
      return Response.json({ error: "Příliš mnoho pokusů. Zkus to později." }, {
        status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) },
      });
    }

    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const code = registrationCode(body?.code);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) || password.length < 6 || password.length > 128 || !code) {
      return Response.json({ error: "Zkontroluj e-mail, heslo a registrační kód." }, { status: 400 });
    }

    const configuredCode = await configuredRegistrationCode(adminDb);
    if (!configuredCode) {
      return Response.json({ error: "Registrace není na serveru nakonfigurována." }, { status: 503 });
    }
    if (!matchesRegistrationCode(code, configuredCode)) {
      return Response.json({ error: "Registrační kód už není platný. Zadej aktuální kód." }, { status: 403 });
    }

    const user = await adminAuth.createUser({ email, password });
    if (body.signIn === "password") return Response.json({ ok: true });

    // Older tabs still expect a custom token after creating the account.
    try {
      const customToken = await adminAuth.createCustomToken(user.uid);
      return Response.json({ ok: true, customToken });
    } catch (error) {
      console.error("Nepodařilo se vytvořit přihlašovací token po registraci:", error);
      return Response.json({ ok: true });
    }
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? error.code : null;
    if (code === "auth/email-already-exists") {
      return Response.json({ error: "Pokud už máš účet, přihlas se nebo použij obnovení hesla." }, { status: 409 });
    }
    if (code === "auth/invalid-email" || code === "auth/invalid-password") {
      return Response.json({ error: "Zkontroluj formát e-mailu a hesla." }, { status: 400 });
    }
    console.error("POST /api/register:", error);
    return Response.json({ error: "Registrace se nepodařila. Zkus to prosím znovu." }, { status: 500 });
  }
}
