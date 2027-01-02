import { auth } from "../firebase";

export async function readCommunity<T>(resource: string, id?: string, options?: { filters?: Record<string, string>; signal: AbortSignal }): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Nejsi přihlášen.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
  const response = await fetch("/api/community/read", {
    method: "POST",
    cache: "no-store",
    signal: options?.signal,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ resource, ...(id ? { id } : {}), filters: options?.filters }),
  });
  const result = await response.json().catch(() => ({}));
  if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
  if (!response.ok) throw new Error(result.error || "Data se nepodařilo načíst.");
  return result.data as T;
}
