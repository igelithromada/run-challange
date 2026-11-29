import { timingSafeEqual } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { isValidRegistrationCode } from "./validation";

export function registrationCode(value: unknown) {
  return isValidRegistrationCode(value) ? value.trim() : null;
}

export async function configuredRegistrationCode(db: Firestore) {
  const snapshot = await db.collection("appConfig").doc("registration").get();
  return registrationCode(snapshot.data()?.code) ?? registrationCode(process.env.REGISTRATION_CODE);
}

export function matchesRegistrationCode(submitted: string, configured: string) {
  const left = Buffer.from(submitted, "utf8");
  const right = Buffer.from(configured, "utf8");
  return left.length === right.length && timingSafeEqual(left, right);
}
