import type { RouteGroup, RouteItem } from "./routes";
import {isRouteDifficulty} from "./routeDifficulty";
import type { GpxSummary } from "./gpx";

export async function getRecommendedRouteGroups(signal?: AbortSignal): Promise<RouteGroup[]> {
  try {
    const response = await fetch("/api/routes/recommended", { cache: "no-store", signal });
    if (!response.ok) throw new Error("Trasy se nepodařilo načíst.");
    const data = await response.json();
    const items = Array.isArray(data.routes) ? data.routes : [];
    const groups = new Map<string, RouteGroup>();

    for (const item of items) {
      if (!item || typeof item !== "object" || typeof item.name !== "string" || !item.gpxUrl) continue;
      const groupId = typeof item.groupId === "string" && item.groupId ? item.groupId : "moje-trasy";
      const group = groups.get(groupId) ?? {
        id: groupId,
        title: typeof item.groupTitle === "string" && item.groupTitle ? item.groupTitle : "Moje doporučené trasy",
        subtitle: typeof item.groupSubtitle === "string" ? item.groupSubtitle : "",
        sourceUrl: typeof item.sourceUrl === "string" ? item.sourceUrl : "",
        routes: [] as RouteItem[],
      };
      const route: RouteItem = {
        id: item.id,
        name: item.name,
        distance: typeof item.distance === "string" && item.distance && item.distance !== "GPX" ? item.distance : "—",
        activity: "běh i chůze",
        description: typeof item.description === "string" ? item.description : "",
        mapUrl: typeof item.mapUrl === "string" ? item.mapUrl : `https://mapy.com/fnc/v1/gpx?url=${encodeURIComponent(item.gpxUrl)}`,
        gpxUrl: item.gpxUrl,
        difficulty:isRouteDifficulty(item.difficulty)?item.difficulty:undefined,
        gpxSummary:item.gpxSummary&&typeof item.gpxSummary.distanceKm==="number"&&Number.isFinite(item.gpxSummary.distanceKm)?item.gpxSummary as GpxSummary:undefined,
        laps: typeof item.laps==="number"&&Number.isInteger(item.laps)&&item.laps>0?item.laps:undefined,
      };
      group.routes.push(route);
      groups.set(groupId, group);
    }
    return Array.from(groups.values());
  } catch(error) {
    throw error instanceof Error ? error : new Error("Trasy se nepodařilo načíst.");
  }
}
