import { normalizeGpxElevations, routeDistance, routeSamples, type RouteSample } from "./routeProfile";

export const MAX_GPX_SIZE = 15 * 1024 * 1024;
type Coordinate = [number, number];
export type GpxSegment = { coordinates: Coordinate[]; elevations: (number | null)[] };
export type GpxSummary = {
  distanceKm: number; elevationGain: number | null; minElevation: number | null; maxElevation: number | null;
  partialElevation: boolean; missingElevations: number; invalidCoordinates: number; pointCount: number; longestStepMeters: number;
};
export type GpxAnalysis = { segments: GpxSegment[]; summary: GpxSummary };

type Point = { coordinate: Coordinate | null; elevation: number | null; segment: GpxSegment; kind: "trk" | "rte" };
type Frame = { name: string; local: string; segment?: GpxSegment; point?: Point; textStart?: number };
const coordinateAttribute = (attributes: string, key: string) => {
  const match = new RegExp('(?:^|\\s)' + key + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\')').exec(attributes);
  const value = (match?.[1] ?? match?.[2])?.trim();
  return value ? Number(value) : NaN;
};

/** Read only GPX geometry, with matching XML tags and without external entities.
 * Works in the browser and on the server. Separate tracks/segments are never
 * joined across a GPS interruption. No XML is injected into the page. */
export function analyzeGpx(text: string): GpxAnalysis | null {
  const tracks: GpxSegment[] = [], routes: GpxSegment[] = [];
  const invalid = { trk: 0, rte: 0 };
  const makeSegment = (kind: "trk" | "rte") => {
    const segment: GpxSegment = { coordinates: [], elevations: [] };
    (kind === "trk" ? tracks : routes).push(segment);
    return segment;
  };
  const direct: Partial<Record<"trk" | "rte", GpxSegment>> = {};
  const stack: Frame[] = [];
  let root = false, previousEnd = 0;
  const tokens = /<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!\[CDATA\[[\s\S]*?\]\]>|<\/?[\w:.-]+(?:[^<>"']|"[^"]*"|'[^']*')*>/g;
  const closeFrame = (frame: Frame, end: number) => {
    const parent = stack.at(-1);
    if (frame.local === "ele" && parent?.point) {
      const raw = frame.textStart === undefined ? "" : text.slice(frame.textStart, end).trim();
      const value = raw ? Number(raw) : NaN;
      parent.point.elevation = Number.isFinite(value) && value >= -500 && value <= 10000 ? value : null;
    }
    if (frame.point) {
      const p = frame.point;
      if (p.coordinate) {
        p.segment.coordinates.push(p.coordinate);
        p.segment.elevations.push(p.elevation);
      } else invalid[p.kind]++;
    }
  };
  for (const match of text.matchAll(tokens)) {
    const index = match.index!, token = match[0], between = text.slice(previousEnd, index);
    if (between.includes("<") || (!stack.length && between.trim())) return null;
    previousEnd = index + token.length;
    if (token.startsWith("<!--") || token.startsWith("<?") || token.startsWith("<![CDATA[")) continue;
    if (token.startsWith("</")) {
      const name = /^<\/([\w:.-]+)\s*>$/.exec(token)?.[1];
      const frame = stack.pop();
      if (!frame || frame.name !== name) return null;
      closeFrame(frame,index);
      continue;
    }
    const start = /^<([\w:.-]+)/.exec(token);
    if (!start) return null;
    const name = start[1], local = name.split(":").at(-1)!, parent = stack.at(-1);
    if (!parent) {
      if (root || local !== "gpx") return null;
      root = true;
    }
    const frame: Frame = { name, local };
    if (local === "trkseg" || local === "rte") frame.segment = makeSegment(local === "trkseg" ? "trk" : "rte");
    if (local === "trkpt" || local === "rtept") {
      const kind = local === "trkpt" ? "trk" : "rte";
      const segment = parent?.segment ?? (direct[kind] ??= makeSegment(kind));
      const attributes = token.slice(start[0].length, -1);
      const lat = coordinateAttribute(attributes, "lat"), lon = coordinateAttribute(attributes, "lon");
      const coordinate: Coordinate | null = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat)<=90 && Math.abs(lon)<=180 ? [lon,lat] : null;
      frame.point = { coordinate, elevation: null, segment, kind };
    }
    if (local === "ele" && parent?.point) frame.textStart = previousEnd;
    if (/\/\s*>$/.test(token)) closeFrame(frame,index);
    else stack.push(frame);
  }
  if (!root || stack.length || text.slice(previousEnd).trim()) return null;

  const usable = (segments: GpxSegment[]) => segments.some(s=>s.coordinates.length>=2);
  const kind = usable(tracks) ? "trk" : "rte";
  const segments = (kind === "trk" ? tracks : routes).filter(s=>s.coordinates.length>=2);
  if (!segments.length) return null;
  let distanceKm=0,gain=0,min=Infinity,max=-Infinity,measured=0,pointCount=0,longestStepMeters=0;
  for (const segment of segments) {
    segment.elevations = normalizeGpxElevations(segment.coordinates,segment.elevations);
    for(let i=0;i<segment.coordinates.length;i++){
      const height=segment.elevations[i];
      pointCount++;
      if(height!==null){min=Math.min(min,height);max=Math.max(max,height);measured++;}
      if(i){
        const step=routeDistance(segment.coordinates[i-1],segment.coordinates[i]);
        distanceKm+=step;longestStepMeters=Math.max(longestStepMeters,step*1000);
        const previous=segment.elevations[i-1];
        if(height!==null&&previous!==null)gain+=Math.max(0,height-previous);
      }
    }
  }
  if (!(distanceKm>0)) return null;
  return {segments,summary:{distanceKm,elevationGain:measured>=2?gain:null,minElevation:measured>=2?min:null,maxElevation:measured>=2?max:null,partialElevation:measured<pointCount,missingElevations:pointCount-measured,invalidCoordinates:invalid[kind],pointCount,longestStepMeters}};
}

export function gpxWarnings(summary: GpxSummary): string[] {
  const warnings:string[]=[];
  if(summary.invalidCoordinates)warnings.push(`Neplatné souřadnice: ${summary.invalidCoordinates} bodů. Oprav GPX soubor.`);
  if(summary.missingElevations)warnings.push(`Chybějící nebo chybné výšky: ${summary.missingElevations} z ${summary.pointCount} bodů. Stoupání je neúplné.`);
  if(summary.longestStepMeters>1000)warnings.push("Některé body jsou od sebe více než 1 km. Vzdálenost může být nepřesná.");
  return warnings;
}

export function formatGpxDistance(distanceKm: number): string {
  return distanceKm<1 ? `${Math.round(distanceKm*1000)} m` : `${distanceKm.toFixed(1)} km`;
}
export function gpxDistanceLabel(text: string): string | null {
  const analysis=analyzeGpx(text);
  return analysis?formatGpxDistance(analysis.summary.distanceKm):null;
}

export function gpxRouteSamples(segments: GpxSegment[], laps=1): RouteSample[] {
  const count=Math.min(10,Math.max(1,Math.floor(laps)||1));
  if(segments.length===1&&count===1)return routeSamples(segments[0].coordinates,segments[0].elevations);
  const result:RouteSample[]=[];
  let distance=0,gain=0,id=0;
  for(let lap=0;lap<count;lap++)for(const segment of segments){
    for(const sample of routeSamples(segment.coordinates,segment.elevations))
      result.push({...sample,distanceKm:sample.distanceKm+distance,gainMeters:(sample.gainMeters??0)+gain,segment:id});
    distance=result.at(-1)?.distanceKm??distance;
    gain=result.at(-1)?.gainMeters??gain;
    id++;
  }
  return result;
}
