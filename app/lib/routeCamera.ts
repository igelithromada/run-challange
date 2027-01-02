import type { RouteCoordinate } from "./projectedRoute";
import type { RouteSample } from "./routeProfile";

/** Keep the initial overview centered, even in a short mobile map. */
export function routeOverviewPadding(width: number, height: number, compact: boolean) {
  return Math.max(0, Math.min(compact ? 22 : 34, Math.floor(Math.min(width, height) * 0.2)));
}

type CameraPort = {
  center: () => RouteCoordinate;
  setCenter: (center: RouteCoordinate) => void;
  setMarker: (coordinate: RouteCoordinate | null) => void;
  sampleAtDistance: (distanceKm: number) => RouteSample | null;
  requestFrame: (callback: (time: number) => void) => number;
  cancelFrame: (frame: number) => void;
  stop: () => void;
  restore: (center: RouteCoordinate) => void;
  reducedMotion: () => boolean;
};

function interpolateCenter(a: RouteCoordinate, b: RouteCoordinate, t: number): RouteCoordinate {
  if (t >= 1) return b;
  const delta = ((b[0] - a[0] + 540) % 360) - 180;
  return [a[0] + delta * t, a[1] + (b[1] - a[1]) * t];
}

/** One continuous animation for the whole graph gesture, not a series of
 * competing map pans. The camera and marker use the same interpolated route
 * sample so the point stays exactly centered at every zoom once it enters
 * the center. Animate by route distance rather than cutting across bends. */
export function createRouteProfileFollower(camera: CameraPort) {
  const ENTER_MS = 180, FOLLOW_MS = 32, SETTLE_KM = 0.0005;
  let disposed = false;
  let target: RouteSample | null = null;
  let shownDistance = 0;
  let origin: RouteCoordinate | null = null;
  let startedAt: number | null = null;
  let previousTime: number | null = null;
  let frame: number | null = null;

  function schedule() {
    if (!disposed && target && frame === null) frame = camera.requestFrame(tick);
  }

  function tick(time: number) {
    frame = null;
    if (disposed || !target || !origin) return;
    if (startedAt === null) startedAt = time;
    const reduced = camera.reducedMotion();
    const dt = previousTime === null ? 16 : Math.max(1, Math.min(64, time - previousTime));
    previousTime = time;
    const difference = target.distanceKm - shownDistance;
    if (reduced || Math.abs(difference) <= SETTLE_KM) shownDistance = target.distanceKm;
    else shownDistance += difference * (1 - Math.exp(-dt / FOLLOW_MS));

    const sample = shownDistance === target.distanceKm ? target :
      camera.sampleAtDistance(shownDistance) ?? target;
    const progress = reduced ? 1 : Math.min(1, (time - startedAt) / ENTER_MS);
    const center = interpolateCenter(origin, sample.coordinate, 1 - (1 - progress) ** 3);

    // Updating both in the same animation frame keeps the route, map and
    // selected marker aligned, regardless of pointer event frequency.
    camera.setMarker(sample.coordinate);
    camera.setCenter(center);
    if (progress < 1 || shownDistance !== target.distanceKm) schedule();
  }

  function clear(restore: boolean) {
    const previousOrigin = origin;
    if (frame !== null) camera.cancelFrame(frame);
    frame = null;
    target = null;
    origin = null;
    startedAt = previousTime = null;
    camera.setMarker(null);
    if (restore && previousOrigin) camera.restore(previousOrigin);
  }

  return {
    select(sample: RouteSample | null) {
      if (disposed) return;
      if (!sample) { clear(true); return; }
      if (!target) {
        camera.stop();
        origin = camera.center();
        shownDistance = sample.distanceKm;
        startedAt = previousTime = null;
      }
      target = sample;
      schedule();
    },
    userAdjusted() {
      // A real drag or zoom must always win over the graph animation.
      if (target) clear(false);
    },
    dispose() {
      disposed = true;
      clear(false);
    },
  };
}
