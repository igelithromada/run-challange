export const APP_HOME = "/app";

const PUBLIC_PATHS = new Set(["/", "/login", "/android", "/privacy", "/terms", "/delete-account", "/obnoveni-hesla"]);
const PRIVATE_ROOTS = new Set(["app", "about", "admin", "challenges", "chat", "gallery", "myruns", "profile", "progress", "routes", "settings", "statistics", "teams", "trainer", "user", "weather"]);
const BASE = "https://lhota.invalid";

export function isPublicPath(pathname: string): boolean {
  return PUBLIC_PATHS.has(pathname.replace(/\/$/, "") || "/");
}

/** Accept only known, internal application destinations. Never pass untrusted
 * strings directly to the router (including protocol-relative URLs).
 */
export function safeAppDestination(value: string | null | undefined): string {
  if (!value || !value.startsWith("/") || value.startsWith("//") || /[\\\u0000-\u0020\u007f]/.test(value)) return APP_HOME;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return APP_HOME;
    if (url.pathname === "/" && url.hash.startsWith("#run-")) return APP_HOME + url.search + url.hash;
    if (!PRIVATE_ROOTS.has(url.pathname.split("/")[1])) return APP_HOME;
    return url.pathname + url.search + url.hash;
  } catch {
    return APP_HOME;
  }
}

export function loginHref(destination: string): string {
  const safe = safeAppDestination(destination);
  return safe === APP_HOME ? "/login" : "/login?" + new URLSearchParams({next: safe}).toString();
}

export function legacyEntryDestination(search: string, hash: string, installed: boolean): string | null {
  return installed || hash.startsWith("#run-") ? APP_HOME + search + hash : null;
}

export type LandingAuthState = "checking" | "signed-in" | "signed-out";

/** Do not advertise registration or a signed-in session before Auth restores
 * persistence. The neutral entry safely passes through the existing login gate. */
export function landingEntryAction(state:LandingAuthState,variant:"header"|"primary"){
  if(state==="signed-in")return {href:APP_HOME,label:"Do aplikace"};
  if(state==="checking")return {href:"/login",label:"Do aplikace"};
  return variant==="header"
    ? {href:"/login",label:"Přihlásit se"}
    : {href:"/login?register=1",label:"Přidat se k nám"};
}
