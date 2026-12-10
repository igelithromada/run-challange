import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

export function getAdminServices() {
  if(process.env.NEXT_PUBLIC_FIREBASE_E2E==="1"){
    if(process.env.VERCEL||process.env.FIREBASE_AUTH_EMULATOR_HOST!=="127.0.0.1:9099"||process.env.FIRESTORE_EMULATOR_HOST!=="127.0.0.1:8080")throw new Error("Neplatné izolované testovací prostředí.");
    const app=getApps()[0]??initializeApp({projectId:"demo-run-challenge"});
    return {adminAuth:getAuth(app),adminDb:getFirestore(app)};
  }
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");

  if (!projectId || !clientEmail || !privateKey) {
    throw new Error(
      "Chybí FIREBASE_PROJECT_ID, FIREBASE_CLIENT_EMAIL nebo FIREBASE_PRIVATE_KEY pro Firebase Admin SDK."
    );
  }

  const adminApp =
    getApps()[0] ??
    initializeApp({
      credential: cert({
        projectId,
        clientEmail,
        privateKey,
      }),
    });

  return {
    adminAuth: getAuth(adminApp),
    adminDb: getFirestore(adminApp),
  };
}
