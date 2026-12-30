import { getAdminServices } from "../../lib/firebaseAdmin";
import { configuredRegistrationQuestion, matchesRegistrationAnswer, registrationAnswer, REGISTRATION_ATTEMPT_LIMIT, REGISTRATION_ATTEMPT_SCOPE } from "../../lib/registrationCode";
import { consumeRateLimit } from "../../../lib/rateLimit";
import {TERMS_VERSION,PRIVACY_VERSION,validLegalAcceptance} from "../../lib/legalVersions";

import {scheduleAccountEmail} from "../../lib/accountMail";

export const maxDuration=30;
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  try {
    const { adminAuth, adminDb } = getAdminServices();
    const rate = await consumeRateLimit(adminDb, request, REGISTRATION_ATTEMPT_SCOPE, REGISTRATION_ATTEMPT_LIMIT);
    if (!rate.allowed) {
      return Response.json({ error: "Příliš mnoho pokusů. Zkus to později." }, {
        status: 429, headers: { "Retry-After": String(rate.retryAfterSeconds) },
      });
    }

    const body = await request.json().catch(() => null);
    const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
    const password = typeof body?.password === "string" ? body.password : "";
    const answer = registrationAnswer(body?.answer);
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+$/.test(email) || password.length < 6 || password.length > 128 || !answer) {
      return Response.json({ error: "Zkontroluj e-mail, heslo a odpověď na otázku." }, { status: 400 });
    }

    const config = await configuredRegistrationQuestion(adminDb);
    if (!config) {
      return Response.json({ error: "Registrační otázka teď není dostupná." }, { status: 503 });
    }
    if (!matchesRegistrationAnswer(answer, config.answer)) {
      return Response.json({ error: "Otázka nebo odpověď se změnila. Odpověz prosím znovu." }, { status: 403 });
    }

    // Validate the actual document versions on the server, not just the checkbox UI.
    if(!validLegalAcceptance(body?.legalAcceptance)){
      return Response.json({error:"Přečti si aktuální podmínky a informace o ochraně osobních údajů a potvrď je."},{status:400});
    }
    const user = await adminAuth.createUser({ email, password });
    // Private server-only subcollection; removed by existing account deletion.
    // Do not write IP, email, password or an invented consent record.
    const acceptanceRef=adminDb.collection("users").doc(user.uid).collection("legal").doc("registration");
    try{
      await acceptanceRef.set({termsVersion:TERMS_VERSION,privacyVersion:PRIVACY_VERSION,termsAccepted:true,privacyAcknowledged:true,acceptedAt:Date.now()});
    }catch(error){
      // Do not report success for a registration without its acceptance evidence.
      try{await adminAuth.deleteUser(user.uid);await acceptanceRef.delete();}catch{console.error("Úklid nedokončené registrace selhal.");}
      throw error;
    }
    scheduleAccountEmail(adminDb,request,"welcome",email,user.uid);
    if (body.signIn === "password") return Response.json({ ok: true });

    // Older tabs still expect a custom token after creating the account.
    try {
      const customToken = await adminAuth.createCustomToken(user.uid);
      return Response.json({ ok: true, customToken });
    } catch (error) {
      console.error("Nepodařilo se vytvořit přihlašovací token po registraci.");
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
    console.error("POST /api/register: registrace se nepodařila.");
    return Response.json({ error: "Registrace se nepodařila. Zkus to prosím znovu." }, { status: 500 });
  }
}
