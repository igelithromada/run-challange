import { ActivityRequestError } from "./activityRequestError";
import { auth } from "./firebase";
import { preparePhoto } from "./preparePhoto";

export type UploadedPhoto = { secureUrl: string; publicId: string };

export async function uploadPhoto(file: File, kind: "activity" | "cover" | "avatar" = "activity"): Promise<UploadedPhoto> {
  const user = auth.currentUser;
  if (!user) throw new Error("Nejsi přihlášen.");
  const form = new FormData();
  // All paths, including cropped avatars, enforce a final byte budget.
  form.append("file", await preparePhoto(file, kind));
  form.append("kind",kind);
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo. Vyber fotografii znovu.");
  const response = await fetch("/api/media/upload", {
    method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form, signal:AbortSignal.timeout(45000),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || typeof result.secureUrl !== "string" || typeof result.publicId !== "string") {
    throw new ActivityRequestError(result.error || "Fotografii se nepodařilo nahrát.",response.ok?502:response.status);
  }
  return { secureUrl: result.secureUrl, publicId: result.publicId };
}
