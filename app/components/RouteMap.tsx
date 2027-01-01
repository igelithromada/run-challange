"use client";

import { useEffect, useRef, useState } from "react";
import { trackLines, type TrackPoint } from "../lib/activityTrack";
import { recordedRouteSamples } from "../lib/recordedRouteProfile";
import { ROUTE_MAP_STYLE } from "../lib/routeMapStyle";
import RouteElevationProfile from "./RouteElevationProfile";
import RoutePathOverlay, {paintRoutePath,paintRouteMarker} from "./RoutePathOverlay";
import {formatRouteDistance} from "../lib/projectedRoute";
import { normalizeGpxElevations, routePointAtDistance, routeSamples, type RouteSample } from "../lib/routeProfile";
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
  partialElevation: boolean;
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
    const eleText = eleNode?.textContent?.trim();
    const ele = eleText ? Number(eleText) : NaN;
    elevations.push(Number.isFinite(ele) ? ele : null);
  }

  if (coordinates.length < 2) throw new Error("GPX neobsahuje platnou trasu.");
  return { coordinates, elevations: normalizeGpxElevations(coordinates, elevations) };
}

function calculateStats(samples: RouteSample[]): RouteStats {
  let min = Infinity, max = -Infinity, measured = 0;
  for (const sample of samples) {
    if (sample.elevation === null) continue;
    measured++;
    min = Math.min(min, sample.elevation);
    max = Math.max(max, sample.elevation);
  }
  return {
    distanceKm: samples.at(-1)?.distanceKm ?? 0,
    elevationGain: measured >= 2 ? samples.at(-1)?.gainMeters ?? 0 : null,
    minElevation: measured >= 2 ? min : null,
    maxElevation: measured >= 2 ? max : null,
    partialElevation: measured >= 2 && measured < samples.length,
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
  const updateOverlay = useRef<((sample: RouteSample | null) => void) | null>(null);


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

        let routeLines: Coordinate[][];
        let displaySamples: RouteSample[];
        if (recordedTrack) {
          routeLines=trackLines(recordedTrack);
          displaySamples=recordedRouteSamples(recordedTrack);
        } else {
          if(!gpxUrl)throw new Error("Chybí trasa.");
          const response=await fetch("/api/routes/gpx?url="+encodeURIComponent(gpxUrl),{signal:controller.signal});
          if(!response.ok)throw new Error("GPX se nepodařilo načíst.");
          const text=await response.text();
          if(!alive)return;
          const parsed=parseGpx(text);
          const requestedLaps=Number(laps);
          const lapCount=Number.isFinite(requestedLaps)?Math.min(10,Math.max(1,Math.floor(requestedLaps))):1;
          routeLines=Array.from({length:lapCount},()=>parsed.coordinates);
          displaySamples=routeSamples(parsed.coordinates,parsed.elevations,lapCount);
        }
        const routePoints=routeLines.flat();
        if(routePoints.length<2)throw new Error("Trasa je příliš krátká.");
        setSamples(displaySamples);
        setStats(calculateStats(displaySamples));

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
        const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
        follower = createRouteProfileFollower({
          center:()=>instance.getCenter().toArray(),
          setCenter:center=>{
            const current=instance.getCenter();
            if(Math.abs(current.lng-center[0])>1e-10||Math.abs(current.lat-center[1])>1e-10)
              instance.jumpTo({center},{routeProfileFollow:true});
          },
          setMarker:coordinate=>{
            selectedCoordinate.current=coordinate;
            updateSelectedMarker();
          },
          sampleAtDistance:distance=>routePointAtDistance(displaySamples,distance),
          stop:()=>instance.stop(),
          restore:center=>{
            if(!alive)return;
            if(needsOverviewFit&&!cameraAdjusted){fitOverview();return;}
            // The compact card returns to the complete route. In the detail,
            // retain the selected place if the user has manually zoomed/panned.
            if(!cameraAdjusted||compact)
              instance.easeTo({center,duration:reducedMotion()?0:180},{routeProfileFollow:true});
          },
          reducedMotion,
          requestFrame:callback=>requestAnimationFrame(callback),
          cancelFrame:frame=>cancelAnimationFrame(frame),
        });
        if (interactive) {
          const userAdjusted = (event: {originalEvent?:unknown}) => {
            if (!event.originalEvent) return;
            cameraAdjusted = true;
            needsOverviewFit = false;
            follower?.userAdjusted();
          };
          instance.on("movestart",userAdjusted);
          instance.on("dragstart",userAdjusted);
          instance.on("zoomstart",userAdjusted);
        }
        updateOverlay.current = sample => follower?.select(sample);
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
          updateOverlay.current?.(sample);
        }} />
      )}

      {stats?.partialElevation&&<p className="route-compact-unavailable">Část výškových údajů chybí. Stoupání a výškový rozsah vycházejí jen z dostupných hodnot.</p>}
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


