export type RouteSample = {
  coordinate: [number, number];
  elevation: number | null;
  distanceKm: number;
  gainMeters?: number;
  segment?: number;
};
export function routeDistance(a: [number, number], b: [number, number]) {
  const rad = Math.PI / 180,
    dLat = (b[1] - a[1]) * rad,
    dLon = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
/** A GPX exporter can write 0 for an unknown elevation. Reject a whole zero
 * run only when its neighbouring measured heights show an impossible jump.
 * Real sea-level and below-sea-level elevations must remain valid. */
export function normalizeGpxElevations(
  coordinates: [number, number][],
  elevations: (number | null)[],
): (number | null)[] {
  const clean = coordinates.map((_, i) => {
    const value = elevations[i];
    return typeof value === "number" && Number.isFinite(value) ? value : null;
  });
  for (let start = 0; start < clean.length;) {
    if (clean[start] !== 0) { start++; continue; }
    let end = start + 1;
    while (end < clean.length && clean[end] === 0) end++;
    const neighbours: { elevation: number; distance: number }[] = [];
    if (start > 0 && clean[start - 1] !== null) neighbours.push({
      elevation: clean[start - 1]!, distance: routeDistance(coordinates[start - 1], coordinates[start]) * 1000,
    });
    if (end < clean.length && clean[end] !== null) neighbours.push({
      elevation: clean[end]!, distance: routeDistance(coordinates[end - 1], coordinates[end]) * 1000,
    });
    // 50 m guards real coastal elevations; the generous slope tolerance also
    // preserves valid zero values when heights are far apart.
    if (neighbours.length && neighbours.every(n => Math.abs(n.elevation) >= 50) &&
        neighbours.some(n => Math.abs(n.elevation) > 25 + n.distance * 1.5)) {
      for (let i = start; i < end; i++) clean[i] = null;
    }
    start = end;
  }
  return clean;
}

export function routeSamples(
  coordinates: [number, number][],
  elevations: (number | null)[],
  laps = 1,
): RouteSample[] {
  const samples: RouteSample[] = [];
  let distanceKm = 0;
  let gainMeters=0;
  const count = Math.min(10, Math.max(1, Math.floor(laps) || 1));
  for (let lap = 0; lap < count; lap++)
    for (let i = 0; i < coordinates.length; i++) {
      if (i > 0) {
        distanceKm += routeDistance(coordinates[i - 1], coordinates[i]);
        const before=elevations[i-1],after=elevations[i];
        if(typeof before==="number"&&typeof after==="number"&&Number.isFinite(before)&&Number.isFinite(after))gainMeters+=Math.max(0,after-before);
      }
      samples.push({
        coordinate: coordinates[i],
        elevation:
          typeof elevations[i] === "number" && Number.isFinite(elevations[i])
            ? elevations[i]
            : null,
        distanceKm,
        gainMeters,
      });
    }
  return samples;
}
export function nearestDistance(samples: RouteSample[], target: number) {
  if (!samples.length) return -1;
  let lo = 0,
    hi = samples.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].distanceKm < target) lo = mid + 1;
    else hi = mid;
  }
  return lo > 0 &&
    target - samples[lo - 1].distanceKm <= samples[lo].distanceKm - target
    ? lo - 1
    : lo;
}
/** Preserve peaks and dips when displaying a long GPX, while selection uses every original point. */
export function profileDisplay(samples: RouteSample[], buckets = 250) {
  if (samples.length <= buckets * 2) return samples;
  const result: RouteSample[] = [];
  const step = Math.max(1, Math.ceil(samples.length / buckets));
  // Keep the first and last sample of every continuous height run and retain
  // missing runs as gaps, even when the profile is heavily downsampled.
  for (let start = 0; start < samples.length;) {
    const missing = samples[start].elevation === null;
    let end = start + 1;
    while (end < samples.length && (samples[end].elevation === null) === missing &&
      samples[end].segment === samples[start].segment) end++;
    result.push(samples[start]);
    if (!missing) {
      for (let from = start + 1; from < end - 1; from += step) {
        const to = Math.min(end - 1, from + step);
        let low = from, high = from;
        for (let i = from + 1; i < to; i++) {
          if (samples[i].elevation! < samples[low].elevation!) low = i;
          if (samples[i].elevation! > samples[high].elevation!) high = i;
        }
        for (const i of [...new Set([low, high])].sort((a, b) => a - b)) result.push(samples[i]);
      }
    }
    if (end - 1 > start) result.push(samples[end - 1]);
    start = end;
  }
  return result;
}

/** Interpolate the point under the finger even when a GPX segment has sparse samples. */
export function routePointAtDistance(
  samples: RouteSample[],
  distanceKm: number,
): RouteSample | null {
  const nearest = nearestDistance(samples, distanceKm);
  if (nearest < 0) return null;
  const target = Math.max(0, Math.min(samples.at(-1)!.distanceKm, distanceKm));
  const before =
    samples[nearest].distanceKm <= target ? nearest : Math.max(0, nearest - 1);
  const after = Math.min(samples.length - 1, before + 1),
    a = samples[before],
    b = samples[after];
  if (a.segment !== b.segment) return samples[nearest];
  if (target <= a.distanceKm || b.distanceKm <= a.distanceKm) return a;
  const t = (target - a.distanceKm) / (b.distanceKm - a.distanceKm);
  const lonDelta = ((b.coordinate[0] - a.coordinate[0] + 540) % 360) - 180;
  return {
    distanceKm: target,
    gainMeters: a.gainMeters!==undefined&&b.gainMeters!==undefined?a.gainMeters+(b.gainMeters-a.gainMeters)*t:undefined,
    coordinate: [
      ((a.coordinate[0] + lonDelta * t + 540) % 360) - 180,
      a.coordinate[1] + (b.coordinate[1] - a.coordinate[1]) * t,
    ],
    elevation:
      a.elevation === null || b.elevation === null
        ? null
        : a.elevation + (b.elevation - a.elevation) * t,
  };
}

