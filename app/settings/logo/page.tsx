import { redirect } from "next/navigation";

// Preserve existing bookmarks, while the actual page checks admin access.
export default function LegacyLogoPage() {
  redirect("/admin/logo");
}
