import { initializeApp } from "firebase/app";
import { getAuth, connectAuthEmulator } from "firebase/auth";
import { getFirestore, enableIndexedDbPersistence, connectFirestoreEmulator } from "firebase/firestore";

const firebaseConfig = {
  apiKey: "AIzaSyDN2XshsRKpD54i2Q98xwCzcHiQUs3gvSU",
  authDomain: "dolni-lhota-run.firebaseapp.com",
  projectId: "dolni-lhota-run",
  messagingSenderId: "549134031482",
  appId: "1:549134031482:web:41205785ed5b4e275a79c3",
  measurementId: "G-E7N1HJ4BEZ"
};

const emulator = process.env.NEXT_PUBLIC_FIREBASE_E2E === "1";
const app = initializeApp(emulator ? {apiKey:"demo-key",authDomain:"localhost",projectId:"demo-run-challenge",appId:"demo-app"} : firebaseConfig);
export const auth = getAuth(app);
export const db = getFirestore(app);
if (typeof window !== "undefined" && emulator) {
  if (!["localhost","127.0.0.1"].includes(window.location.hostname)) throw new Error("Testovací Firebase je povolen pouze lokálně.");
  connectAuthEmulator(auth,"http://127.0.0.1:9099",{disableWarnings:true});
  connectFirestoreEmulator(db,"127.0.0.1",8080);
}
if (typeof window !== "undefined" && !emulator) {
  enableIndexedDbPersistence(db).catch((error) => {
    if (error.code !== "failed-precondition" && error.code !== "unimplemented") {
      console.warn("Lokální cache Firestore není dostupná:", error);
    }
  });
}
