/** Compact track samples: latitude/longitude in 1e-5 degrees, elevation in dm,
 * cumulative measured distance in m, and segment number (pause or GPS gap). */
export type TrackPoint = [number, number, number | null, number, number];
export const MAX_TRACK_POINTS = 3000;
export const MAX_TRACK_METERS = 1_000_000;
export function isTrackPoint(value: unknown): value is TrackPoint {
  if (!Array.isArray(value) || value.length !== 5) return false;
  const [lat, lon, ele, meters, segment] = value;
  return Number.isInteger(lat) && Math.abs(lat) <= 9_000_000 &&
    Number.isInteger(lon) && Math.abs(lon) <= 18_000_000 &&
    (ele === null || (Number.isInteger(ele) && ele >= -5000 && ele <= 100000)) &&
    Number.isInteger(meters) && meters >= 0 && meters <= MAX_TRACK_METERS &&
    Number.isInteger(segment) && segment >= 0 && segment <= 1_000_000;
}
export function readTrack(value: unknown): TrackPoint[] | null {
  if (!Array.isArray(value) || value.length > MAX_TRACK_POINTS || !value.every(isTrackPoint)) return null;
  let previous: TrackPoint | undefined;
  for (const point of value) {
    if (previous && (point[3] < previous[3] || point[4] < previous[4])) return null;
    previous = point;
  }
  return value;
}
export function hasTrack(points: TrackPoint[]): boolean {
  return points.some((p, i) => i > 0 && p[4] === points[i-1][4] &&
    (p[0] !== points[i-1][0] || p[1] !== points[i-1][1]) && p[3] > points[i-1][3]);
}
export function appendTrackPoint(points: TrackPoint[], lat: number, lon: number, altitude: number | null, meters: number, newSegment = false): TrackPoint[] {
  const last = points.at(-1);
  const point: TrackPoint = [
    Math.round(lat*100000), Math.round(lon*100000),
    altitude === null || !Number.isFinite(altitude) || altitude < -500 || altitude > 10000 ? null : Math.round(altitude*10),
    Math.round(meters), last ? last[4] + (newSegment ? 1 : 0) : 0
  ];
  if (!isTrackPoint(point) || (last && point[3] < last[3])) return points;
  if (last && !newSegment && last[0] === point[0] && last[1] === point[1] && last[3] === point[3]) return points;
  // Bound storage even on exceptionally long activities. Preserve first and
  // last points; segment IDs prevent connections across omitted GPS gaps.
  const bounded = points.length >= MAX_TRACK_POINTS ? points.filter((_,i)=>i===0||i===points.length-1||i%2===0) : points;
  return [...bounded, point];
}
export const trackCoordinate = (p: TrackPoint): [number, number] => [p[1]/100000,p[0]/100000];
export function trackLines(points: TrackPoint[]): [number, number][][] {
  const lines: [number,number][][] = [];
  let previous: number | null = null;
  for (const p of points) {
    if (p[4] !== previous) lines.push([]);
    lines[lines.length-1].push(trackCoordinate(p)); previous=p[4];
  }
  return lines;
}
export function trackPreview(points: TrackPoint[]): string {
  if (!hasTrack(points)) return "";
  const first=points[0], cos=Math.max(.01,Math.cos(first[0]/100000*Math.PI/180));
  const xy=points.map(p=>({x:(p[1]-first[1])*cos,y:first[0]-p[0],segment:p[4]}));
  const minX=Math.min(...xy.map(p=>p.x)),maxX=Math.max(...xy.map(p=>p.x));
  const minY=Math.min(...xy.map(p=>p.y)),maxY=Math.max(...xy.map(p=>p.y));
  const scale=88/Math.max(1,maxX-minX,maxY-minY);
  const offsetX=50-(maxX+minX)*scale/2,offsetY=50-(maxY+minY)*scale/2;
  const step=Math.max(1,Math.ceil(xy.length/56));
  let prev=-1;
  return xy.filter((_,i)=>i%step===0||i===xy.length-1).map(p=>{
    const command=p.segment===prev?"L":"M";prev=p.segment;
    return command+Math.round(p.x*scale+offsetX)+","+Math.round(p.y*scale+offsetY);
  }).join(" ");
}
