import { collection, doc, getDoc, getDocs, setDoc, updateDoc, serverTimestamp, type SetOptions } from "firebase/firestore";
import { auth, db } from "../firebase";
import type { UserData } from "../../types";

const USER_PROFILE_CACHE_TTL = 10_000;
const userProfileCache = new Map<string, { data: UserData | null; expiresAt: number }>();
const userProfileRequests = new Map<string, Promise<UserData | null>>();

export function invalidateUserProfileCache(uid: string): void {
  for (const key of userProfileCache.keys()) if (key.endsWith(":"+uid)) userProfileCache.delete(key);
}

export async function getAllUserProfiles(): Promise<UserData[]> {
  const snapshot = await getDocs(collection(db, "users"));
  return snapshot.docs.map(item => ({ id: item.id, ...item.data() } as UserData));
}

export async function getUserProfile(uid: string): Promise<UserData | null> {
  const viewer = auth.currentUser?.uid;
  if (!viewer) throw new Error("Nejsi přihlášen.");
  const key = viewer + ":" + uid;
  const cached = userProfileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const pending = userProfileRequests.get(key);
  if (pending) return pending;

  const request = getDoc(doc(db, "users", uid))
    .then(snapshot => {
      const data = snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as UserData) : null;
      if (auth.currentUser?.uid !== viewer) throw new Error("Přihlášení se změnilo.");
      userProfileCache.set(key, { data, expiresAt: Date.now() + USER_PROFILE_CACHE_TTL });
      while (userProfileCache.size > 128) userProfileCache.delete(userProfileCache.keys().next().value!);
      return data;
    })
    .finally(() => {
      userProfileRequests.delete(key);
    });

  userProfileRequests.set(key, request);
  return request;
}

export async function updateUserProfile(uid: string, data: Record<string, unknown>): Promise<void> {
  await updateDoc(doc(db, "users", uid), data);
  invalidateUserProfileCache(uid);
}

export async function saveUserSettings(
  uid: string,
  data: Record<string, unknown>,
  themeChanged = false
): Promise<void> {
  await setDoc(
    doc(db, "users", uid),
    {
      ...data,
      ...(themeChanged ? { themeUpdatedAt: serverTimestamp() } : {}),
    },
    { merge: true }
  );
  invalidateUserProfileCache(uid);
}

export async function mergeUserProfile(
  uid: string,
  data: Partial<Omit<UserData, "id">>,
  options: SetOptions = { merge: true }
): Promise<void> {
  await setDoc(doc(db, "users", uid), data, options);
  invalidateUserProfileCache(uid);
}
