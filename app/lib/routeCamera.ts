import type { RouteCoordinate } from "./projectedRoute";

type ScreenPoint = { x: number; y: number };
type Viewport = { width: number; height: number };
type Offset = [number, number];

/** Keep the initial overview centered, even in a short mobile map. */
export function routeOverviewPadding(width: number, height: number, compact: boolean) {
  return Math.max(0, Math.min(compact ? 22 : 34, Math.floor(Math.min(width, height) * 0.2)));
}

/** Pan only the axes on which the selected point approaches an edge. A deeper
 * target gives the marker breathing room rather than repeatedly chasing a border. */
export function routeFollowOffset(point: ScreenPoint, { width, height }: Viewport): Offset | null {
  if (width <= 0 || height <= 0 || !Number.isFinite(point.x) || !Number.isFinite(point.y)) return null;
  const axis = (position: number, size: number) => {
    const edge = Math.min(28, size * 0.14);
    const inside = Math.min(edge * 2, size / 2);
    return position < edge ? position - inside : position > size - edge ? position - (size - inside) : 0;
  };
  const offset: Offset = [axis(point.x, width), axis(point.y, height)];
  return offset[0] || offset[1] ? offset : null;
}

type CameraPort = {
  project: (coordinate: RouteCoordinate) => ScreenPoint;
  viewport: () => Viewport;
  isMoving: () => boolean;
  pan: (offset: Offset, duration: number) => void;
  stop: () => void;
  requestFrame: (callback: () => void) => number;
  cancelFrame: (frame: number) => void;
};

/** In the full-route overview the map stays fixed. After the user moves or
 * zooms it manually, the latest graph selection can trigger one smooth pan.
 * Fast touches replace the target; they never interrupt/restart a running pan. */
export function createRouteProfileFollower(camera: CameraPort) {
  let manual = false, disposed = false;
  let selected: RouteCoordinate | null = null;
  let inFlight: RouteCoordinate | null = null;
  let frame: number | null = null;

  function schedule() {
    if (disposed || !manual || !selected || inFlight || frame !== null) return;
    frame = camera.requestFrame(() => {
      frame = null;
      if (disposed || !manual || !selected || inFlight || camera.isMoving()) return;
      const offset = routeFollowOffset(camera.project(selected), camera.viewport());
      if (!offset) return;
      inFlight = selected;
      const duration = Math.round(Math.max(220, Math.min(380, 200 + Math.hypot(...offset) * 0.4)));
      camera.pan(offset, duration);
    });
  }

  function cancel() {
    if (frame !== null) camera.cancelFrame(frame);
    frame = null;
    const wasFollowing = !!inFlight;
    inFlight = null;
    if (wasFollowing) camera.stop();
  }

  return {
    userAdjusted() { manual = true; },
    select(coordinate: RouteCoordinate | null) {
      selected = coordinate;
      if (!coordinate) cancel();
      else schedule();
    },
    moveEnded(profilePan: boolean) {
      if (profilePan) {
        const previous = inFlight;
        inFlight = null;
        // Only follow a more recent selection. A constrained camera must not loop.
        if (selected !== previous) schedule();
      } else schedule();
    },
    dispose() {
      disposed = true;
      selected = null;
      cancel();
    },
  };
}
