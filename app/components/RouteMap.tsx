"use client";

import { useEffect, useRef, useState } from "react";
import { trackLines, type TrackPoint } from "../lib/activityTrack";
import { recordedRouteSamples } from "../lib/recordedRouteProfile";
import { ROUTE_MAP_STYLE } from "../lib/routeMapStyle";
import RouteElevationProfile from "./RouteElevationProfile";
import RoutePathOverlay, {paintRoutePath,paintRouteMarker} from "./RoutePathOverlay";
import {formatRouteDistance} from "../lib/projectedRoute";
import { routeSamples, type RouteSample } from "../lib/routeProfile";
import { createRouteProfileFollower, routeOverviewPadding } from "../lib/routeCamera";
import { LoaderCircle, MapPinned } from "lucide-react";
import type { Map as MapLibreMap } from "maplibre-gl";

type Props = {
  gpxUrl?: string;
  recordedTrack?: TrackPoint[];
  mapUrl?: string;
  name: string;
  laps?: number;
  interactive?: boolean;
  mapStyle?: "standard" | "minimal";
  compact?: boolean;
  previewDistance?: string;
  previewDescription?: string;
  onOpenPreview?: () => void;
};

type Coordinate = [number, number];

type ParsedGpx = {
  coordinates: Coordinate[];
  elevations: (number | null)[];
};

type RouteStats = {
  distanceKm: number;
  elevationGain: number | null;
  minElevation: number | null;
  maxElevation: number | null;
};

const CLIENT_TIMEOUT_MS = 12_000;

function parseGpx(text: string): ParsedGpx {
  const doc = new DOMParser().parseFromString(text, "application/xml");
  if (doc.querySelector("parsererror")) throw new Error("Neplatný GPX soubor.");

  const getPoints = (tag: "trkpt" | "rtept") => {
    const namespaced = Array.from(doc.getElementsByTagNameNS("*", tag));
    return namespaced.length ? namespaced : Array.from(doc.getElementsByTagName(tag));
  };

  const trackPoints = getPoints("trkpt");
  const routePoints = getPoints("rtept");
  const points = trackPoints.length >= 2 ? trackPoints : routePoints;

  const coordinates: Coordinate[] = [];
  const elevations: (number | null)[] = [];

  for (const point of points) {
    if(point.getAttribute("lon")===null || point.getAttribute("lat")===null)continue;
    const lon = Number(point.getAttribute("lon"));
    const lat = Number(point.getAttribute("lat"));
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || lon < -180 || lon > 180 || lat < -90 || lat > 90) continue;

    coordinates.push([lon, lat]);
    const eleNode = Array.from(point.children).find(node => node.localName === "ele");
    const ele = eleNode ? Number(eleNode.textContent) : NaN;
    elevations.push(Number.isFinite(ele) ? ele : null);
  }

  if (coordinates.length < 2) throw new Error("GPX neobsahuje platnou trasu.");
  return { coordinates, elevations };
}

function distanceMeters(a: Coordinate, b: Coordinate) {
  const earthRadius = 6_371_000;
  const toRad = (value: number) => value * Math.PI / 180;
  const dLat = toRad(b[1] - a[1]);
  const dLon = toRad(b[0] - a[0]);
  const lat1 = toRad(a[1]);
  const lat2 = toRad(b[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * earthRadius * Math.asin(Math.sqrt(h));
}

function calculateStats(coordinates: Coordinate[], elevations: (number | null)[]): RouteStats {
  let distance = 0;
  for (let i = 1; i < coordinates.length; i += 1) distance += distanceMeters(coordinates[i - 1], coordinates[i]);

  const validElevations = elevations.filter((value): value is number => typeof value === "number");
  if (!validElevations.length) {
    return { distanceKm: distance / 1000, elevationGain: null, minElevation: null, maxElevation: null };
  }

  let gain = 0;
  for (let i = 1; i < elevations.length; i += 1) {
    const previous = elevations[i - 1];
    const current = elevations[i];
    if (previous !== null && current !== null && current > previous) gain += current - previous;
  }

  return {
    distanceKm: distance / 1000,
    elevationGain: gain,
    minElevation: validElevations.reduce((min,value)=>Math.min(min,value),Infinity),
    maxElevation: validElevations.reduce((max,value)=>Math.max(max,value),-Infinity),
  };
}

export default function RouteMap({ gpxUrl, recordedTrack, mapUrl: _mapUrl, name, laps = 1, interactive = true, mapStyle = "standard", compact = false, previewDistance, previewDescription, onOpenPreview }: Props) {
  const elementRef = useRef<HTMLDivElement | null>(null);
  const routeSvgRef = useRef<SVGSVGElement | null>(null);
  const [nearViewport, setNearViewport] = useState(false);
  const [state, setState] = useState<"loading" | "ready" | "error">("loading");
  const [stats, setStats] = useState<RouteStats | null>(null);
  const [samples, setSamples] = useState<RouteSample[]>([]);
  const [activeSample,setActiveSample]=useState<RouteSample|null>(null);
  const selectedCoordinate = useRef<Coordinate | null>(null);
  const updateOverlay = useRef<(() => void) | null>(null);


  useEffect(() => {
    const element = elementRef.current;
    if (!element || interactive || nearViewport) return;
    if (typeof IntersectionObserver === "undefined") {
      let active = true;
      queueMicrotask(() => { if (active) setNearViewport(true); });
      return () => { active = false; };
    }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        setNearViewport(true);
      }
    }, { rootMargin: "160px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, [interactive, nearViewport]);

  useEffect(() => {
    const element = elementRef.current;
    if (!element || (!interactive && !nearViewport)) return;

    selectedCoordinate.current = null;
    setSamples([]); setStats(null); setActiveSample(null); setState("loading");
    let alive = true;
    let map: MapLibreMap | null = null;
    let resizeObserver: ResizeObserver | undefined;
    let resizeMap: (() => void) | null = null;
    let follower: ReturnType<typeof createRouteProfileFollower> | null = null;
    let overlayFrame: number | null = null;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

    const handleResize = () => {
      if (alive) resizeMap?.();
    };
    window.addEventListener("resize", handleResize);

    const load = async () => {
      try {
        const ml = await import("maplibre-gl");
        if (!alive || !element) return;

        let parsed: ParsedGpx;
        let routeLines: Coordinate[][];
        let routeStats: RouteStats;
        let displaySamples: RouteSample[];
        if (recordedTrack) {
          routeLines=trackLines(recordedTrack);
          displaySamples=recordedRouteSamples(recordedTrack);
          parsed={coordinates:routeLines.flat(),elevations:displaySamples.map(p=>p.elevation)};
          const elevations=displaySamples.map(p=>p.elevation).filter((v):v is number=>v!==null);
          routeStats={distanceKm:displaySamples.at(-1)?.distanceKm??0,elevationGain:elevations.length>=2?displaySamples.at(-1)?.gainMeters??0:null,minElevation:elevations.length>=2?Math.min(...elevations):null,maxElevation:elevations.length>=2?Math.max(...elevations):null};
        } else {
          if(!gpxUrl)throw new Error("Chybí trasa.");
          const response=await fetch("/api/routes/gpx?url="+encodeURIComponent(gpxUrl),{signal:controller.signal});
          if(!response.ok)throw new Error("GPX se nepodařilo načíst.");
          const text=await response.text();
          if(!alive)return;
          parsed=parseGpx(text);
          const requestedLaps=Number(laps);
          const lapCount=Number.isFinite(requestedLaps)?Math.min(10,Math.max(1,Math.floor(requestedLaps))):1;
          routeLines=Array.from({length:lapCount},()=>parsed.coordinates);
          displaySamples=routeSamples(parsed.coordinates,parsed.elevations,lapCount);
          routeStats=calculateStats(parsed.coordinates,parsed.elevations);
          routeStats={...routeStats,distanceKm:routeStats.distanceKm*lapCount,elevationGain:routeStats.elevationGain===null?null:routeStats.elevationGain*lapCount};
        }
        const routePoints=routeLines.flat();
        if(routePoints.length<2)throw new Error("Trasa je příliš krátká.");
        setSamples(displaySamples);
        setStats(routeStats);

        const bounds = new ml.LngLatBounds(routePoints[0], routePoints[0]);
        routePoints.forEach(point => bounds.extend(point));

        map = new ml.Map({
          container: element,
          style: ROUTE_MAP_STYLE as any,
          center: [bounds.getCenter().lng, bounds.getCenter().lat],
          zoom: 13,
          bearing: 0,
          pitch: 0,
          maxPitch: 0,
          trackResize: false,
          attributionControl: { compact: true },
        });

        // Detailní mapa je záměrně vždy „severem nahoru“ a bez naklopení.
        // Uživatel tak nemůže mapu omylem otočit nebo naklopit a ztratit orientaci.
        map.setBearing(0);
        map.setPitch(0);
        map.setMaxPitch(0);
        map.dragRotate.disable();
        map.touchPitch.disable();
        map.touchZoomRotate.disableRotation();
        map.keyboard.disable();

        if (interactive) {
          map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
          map.addControl(new ml.ScaleControl({ unit: "metric" }), "bottom-left");
        }

        const onMapError = (event: { error?: { message?: string } }) => {
          console.warn("Route map error:", event.error?.message || event.error || event);
        };
        map.on("error", onMapError);

        const updateSelectedMarker = () => {
          if (!alive || !map || !routeSvgRef.current) return;
          const instance=map;
          paintRouteMarker(routeSvgRef.current,".route-overlay-selected",selectedCoordinate.current,c=>instance.project(c));
        };
        const updateRouteOverlay = () => {
          if (!alive || !map || !routeSvgRef.current) return;
          const instance=map;
          paintRoutePath(routeSvgRef.current,element.clientWidth,element.clientHeight,routeLines,c=>instance.project(c),false,selectedCoordinate.current);
        };
        const instance = map;
        let cameraAdjusted = false;
        let needsOverviewFit = false;
        let lastWidth = 0, lastHeight = 0;
        const viewport = () => ({width:element.clientWidth,height:element.clientHeight});
        const fitOverview = () => {
          if (!alive || cameraAdjusted) return;
          const {width,height} = viewport();
          if (!width || !height) return;
          instance.fitBounds(bounds,{
            padding: routeOverviewPadding(width,height,compact),
            duration:0,maxZoom:16,
          },{routeOverview:true});
          needsOverviewFit = false;
          updateRouteOverlay();
        };
        resizeMap = () => {
          const {width,height} = viewport();
          if (!alive || !width || !height || (width===lastWidth&&height===lastHeight)) return;
          lastWidth = width; lastHeight = height;
          instance.resize({routeOverview:true});
          if (!cameraAdjusted) {
            if (selectedCoordinate.current) needsOverviewFit = true;
            else fitOverview();
          }
          updateRouteOverlay();
        };
        if (interactive) {
          follower = createRouteProfileFollower({
            project:coordinate=>instance.project(coordinate),
            viewport,
            isMoving:()=>instance.isMoving(),
            pan:(offset,duration)=>instance.panBy(offset,{duration,easing:t=>t<0.5?2*t*t:1-(-2*t+2)**2/2},{routeProfileFollow:true}),
            stop:()=>instance.stop(),
            requestFrame:callback=>requestAnimationFrame(callback),
            cancelFrame:frame=>cancelAnimationFrame(frame),
          });
          const userAdjusted = (event: {originalEvent?:unknown}) => {
            if (!event.originalEvent) return;
            cameraAdjusted = true;
            needsOverviewFit = false;
            // Keep the map stationary for users who request reduced motion.
            if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) follower?.userAdjusted();
          };
          instance.on("movestart",userAdjusted);
          instance.on("dragstart",userAdjusted);
          instance.on("zoomstart",userAdjusted);
          instance.on("moveend",event=>follower?.moveEnded(!!(event as {routeProfileFollow?:boolean}).routeProfileFollow));
        }
        updateOverlay.current = () => {
          // A single marker paint per display frame, regardless of touch frequency.
          if (overlayFrame === null) overlayFrame = requestAnimationFrame(() => {
            overlayFrame = null;
            if (alive) updateSelectedMarker();
          });
          follower?.select(selectedCoordinate.current);
          if (!selectedCoordinate.current && needsOverviewFit) fitOverview();
        };
        instance.on("move",updateRouteOverlay);
        instance.on("resize",updateRouteOverlay);
        instance.on("load",()=>{resizeMap?.();updateRouteOverlay();});
        if(typeof ResizeObserver!=="undefined"){
          resizeObserver=new ResizeObserver(handleResize);
          resizeObserver.observe(element);
        }
        resizeMap();
        setState("ready");
        window.clearTimeout(timeout);
        requestAnimationFrame(()=>{if(alive)updateRouteOverlay();});
      } catch (error) {
        if (alive && (error as Error).name !== "AbortError") {
          console.error("Route map load failed:", error);
          setState("error");
        }
      }
    };

    load();

    return () => {
      alive = false;
      controller.abort();
      window.clearTimeout(timeout);
      window.removeEventListener("resize", handleResize);
      resizeObserver?.disconnect();
      if (overlayFrame !== null) cancelAnimationFrame(overlayFrame);
      follower?.dispose();
      map?.remove();
      updateOverlay.current = null;
    };
  }, [gpxUrl, recordedTrack, laps, interactive, nearViewport, compact]);
  return (
    <div className={`route-visualization route-visualization-${mapStyle} ${interactive ? "route-visualization-interactive" : "route-visualization-preview"} route-map-loading-${state}${compact?" route-visualization-compact":""}`}>
      <dl className="route-compact-stats route-live-stats" data-scrubbing={!!activeSample}>
        <div><dt>{activeSample?"Bod na trase":"Vzdálenost"}</dt><dd>{activeSample?formatRouteDistance(activeSample.distanceKm,true):stats?formatRouteDistance(stats.distanceKm):previewDistance||"—"}</dd></div>
        <div><dt>{activeSample?"Stoupání dosud":"Stoupání"}</dt><dd>{stats?.elevationGain!=null?`+${Math.round(activeSample?activeSample.gainMeters??0:stats.elevationGain)} m`:"—"}</dd></div>
        <div><dt>Nadm. výška</dt><dd>{activeSample?activeSample.elevation===null?"—":Math.round(activeSample.elevation)+" m n. m.":stats?.minElevation!=null&&stats.maxElevation!=null?`${Math.round(stats.minElevation)}–${Math.round(stats.maxElevation)} m`:"—"}</dd></div>
      </dl>
      {previewDescription&&<p className={compact?"route-compact-description":"route-detail-description"}>{previewDescription}</p>}
      {stats && (
        <RouteElevationProfile compact={compact} key={(gpxUrl??"recorded")+laps} samples={samples} gain={stats.elevationGain} min={stats.minElevation} max={stats.maxElevation} onSelect={sample => {
          setActiveSample(sample);
          selectedCoordinate.current = sample?.coordinate??null;
          updateOverlay.current?.();
        }} />
      )}

      {stats&&stats.minElevation===null&&<p className="route-compact-unavailable">{recordedTrack?"GPS neposkytla dostatek výškových údajů.":"Výškový profil není v GPX uveden."}</p>}
      <div className={`route-map-shell route-map-${mapStyle} ${interactive ? "route-map-interactive" : "route-map-preview"}`}>
        <div ref={elementRef} className="route-map" aria-label={"Mapa trasy " + name}/>
        <RoutePathOverlay svgRef={routeSvgRef} minimal={mapStyle==="minimal"}/>

        {compact&&onOpenPreview&&<button type="button" className="route-compact-map-open" aria-label={"Otevřít mapu trasy "+name} onClick={onOpenPreview}/>}
        {state === "loading" && (interactive || nearViewport) && (
          <div className="route-map-state route-map-loading-state">
            <div className="route-map-loading-placeholder" aria-hidden="true"><span /><span /><span /></div>
            <div className="route-map-loading-copy"><LoaderCircle className="route-map-spin" size={20} /><span>Načítám trasu…</span></div>
          </div>
        )}

        {state === "error" && (
          <div className="route-map-state">
            <MapPinned size={20} />
            <span>{recordedTrack?"Interaktivní mapu se nepodařilo načíst.":"Interaktivní mapa se nepodařila načíst. Trasu můžeš stále otevřít v Mapy.com."}</span>
          </div>
        )}
      </div>
    </div>
  );
}


