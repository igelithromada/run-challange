import type { RouteDifficulty } from "./routeDifficulty";
import type { GpxSummary } from "./gpx";

export type RouteItem = {
  id?: string;
  name: string;
  distance: string;
  activity: "běh" | "chůze" | "běh i chůze";
  description: string;
  mapUrl: string;
  gpxUrl?: string;
  laps?: number;
  difficulty?: RouteDifficulty;
  gpxSummary?: GpxSummary;
};

export type RouteGroup = {
  id: string;
  title: string;
  subtitle: string;
  sourceUrl: string;
  routes: RouteItem[];
};

// Trasy nejsou součástí zdrojového kódu. Všechny doporučené trasy
// se nahrávají výhradně přes administraci do Firestore.

/** Distances from GPX are displayed in metres or kilometres; unknown values sort last. */
export function parseDistanceKm(value:string):number|null {
 const match=value.trim().replace(",",".").match(/^~?\s*(\d+(?:\.\d+)?)\s*(km|m)$/i);
 if(!match)return null;
 const amount=Number(match[1]);return Number.isFinite(amount)?(match[2].toLowerCase()==="m"?amount/1000:amount):null;
}
