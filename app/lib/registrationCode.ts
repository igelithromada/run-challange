import { timingSafeEqual } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";

// Server-only default. Existing code-based installations switch over without
// a database migration; the initial answer comes from the private server
// environment. Neither the old code nor this answer
// is returned by the public question endpoint.
const DEFAULT_QUESTION = "Ve kterém roce získala obec svůj současný název?";
export const REGISTRATION_ATTEMPT_LIMIT = 20;
export const REGISTRATION_ATTEMPT_SCOPE = "registration-question";

export function registrationQuestion(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const question = value.trim();
  return question.length >= 8 && question.length <= 240 ? question : null;
}

function normalizeAnswer(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("cs-CZ").trim().replace(/\s+/g, " ");
}

export function registrationAnswer(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const answer = value.trim();
  return answer.length <= 128 && normalizeAnswer(answer) ? answer : null;
}

export async function configuredRegistrationQuestion(db: Firestore) {
  const snapshot = await db.collection("appConfig").doc("registration").get();
  const data = snapshot.data();
  // Only legacy/missing configurations use the selected default. A partially
  // written new configuration fails closed rather than silently reverting.
  if (!data || (!("question" in data) && !("answer" in data))) {
    const answer = registrationAnswer(process.env.REGISTRATION_QUESTION_ANSWER);
    return answer ? { question: DEFAULT_QUESTION, answer } : null;
  }
  const question = registrationQuestion(data.question);
  const answer = registrationAnswer(data.answer);
  return question && answer ? {question, answer} : null;
}

export function matchesRegistrationAnswer(submitted: string, configured: string) {
  const left = Buffer.from(normalizeAnswer(submitted), "utf8");
  const right = Buffer.from(normalizeAnswer(configured), "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}
