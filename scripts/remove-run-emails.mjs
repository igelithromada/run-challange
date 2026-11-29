// Without --apply this only counts affected documents. Run with the project's
// Firebase Admin environment. No e-mail addresses are printed.
import { cert, initializeApp } from "firebase-admin/app";
import { FieldPath, FieldValue, getFirestore } from "firebase-admin/firestore";

const projectId = process.env.FIREBASE_PROJECT_ID;
if (!projectId || process.argv[2] !== projectId) throw new Error("Zadej ID cílového projektu jako první argument.");
const apply = process.argv[3] === "--apply";
const app = initializeApp({ projectId, credential: cert({
  projectId, clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
  privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n")
}) });
const db = getFirestore(app);
let cursor;
let count = 0;
for (;;) {
  let query = db.collection("runs").orderBy(FieldPath.documentId()).select("email").limit(250);
  if (cursor) query = query.startAfter(cursor);
  const page = await query.get();
  if (page.empty) break;
  const affected = page.docs.filter(doc => Object.hasOwn(doc.data(), "email"));
  if (apply && affected.length) {
    const batch = db.batch();
    for (const doc of affected) batch.update(doc.ref, { email: FieldValue.delete() }, { lastUpdateTime: doc.updateTime });
    await batch.commit();
  }
  count += affected.length;
  cursor = page.docs.at(-1).id;
}
console.log(projectId, apply ? "Očištěné záznamy:" : "Záznamy k očištění:", count);
await db.terminate();
