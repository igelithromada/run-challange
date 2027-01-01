import { doc, getDoc, setDoc, type SetOptions } from "firebase/firestore";
import { auth, db } from "../firebase";
import type { PublicProfileData } from "../../types";

const PROFILE_CACHE_TTL = 60_000;
const PROFILE_CACHE_LIMIT = 1024;
const profileCache = new Map<string, { data: PublicProfileData | null; expiresAt: number }>();
const profileRequests = new Map<string, Promise<PublicProfileData | null>>();

export function invalidatePublicProfileCache(uid: string): void {
  for(const key of profileCache.keys())if(key.endsWith(":"+uid))profileCache.delete(key);
}

async function loadPublicProfile(uid: string): Promise<PublicProfileData | null> {
  const snapshot = await getDoc(doc(db, "publicProfiles", uid));
  return snapshot.exists() ? ({ id: snapshot.id, ...snapshot.data() } as PublicProfileData) : null;
}

export async function getPublicProfile(uid: string): Promise<PublicProfileData | null> {
  const viewer=auth.currentUser?.uid;
  if (!uid || !viewer) return null;
  const key=viewer+":"+uid;

  const cached = profileCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  const pending = profileRequests.get(key);
  if (pending) return pending;

  const request = loadPublicProfile(uid)
    .then(data => {
      if(auth.currentUser?.uid!==viewer)return null;
      profileCache.delete(key);
      profileCache.set(key, { data, expiresAt: Date.now() + PROFILE_CACHE_TTL });
      while (profileCache.size > PROFILE_CACHE_LIMIT) {
        const oldest = profileCache.keys().next().value;
        if (oldest === undefined) break;
        profileCache.delete(oldest);
      }
      return data;
    })
    .finally(() => {
      profileRequests.delete(key);
    });

  profileRequests.set(key, request);
  return request;
}

export async function mergePublicProfile(
  uid: string,
  data: Partial<Omit<PublicProfileData, "id">>,
  options: SetOptions = { merge: true }
): Promise<void> {
  await setDoc(doc(db, "publicProfiles", uid), data, options);
  invalidatePublicProfileCache(uid);
}

export async function getPublicProfiles(uids: string[]): Promise<Record<string, PublicProfileData>> {
  const viewer=auth.currentUser?.uid;
  if(!viewer)return {};
  const uniqueIds = Array.from(new Set(uids.filter(Boolean)));
  const result: Record<string, PublicProfileData> = {};
  // Bound concurrent requests per bulk lookup while retaining per-UID deduplication.
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(20, uniqueIds.length) }, async () => {
    while (cursor < uniqueIds.length && auth.currentUser?.uid===viewer) {
      const uid = uniqueIds[cursor++];
      const profile = await getPublicProfile(uid).catch(() => null);
      if (profile) result[uid] = profile;
    }
  }));
  return auth.currentUser?.uid===viewer?result:{};
}
