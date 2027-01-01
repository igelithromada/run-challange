"use client";
import { useMemo, useState, useRef } from "react";
import {formatRouteDistance,routeAxisLabels} from "../lib/projectedRoute";
import {
  nearestDistance,
  routePointAtDistance,
  profileDisplay,
  type RouteSample,
} from "../lib/routeProfile";
export default function RouteElevationProfile({
  samples,
  min,
  max,
  onSelect,
  compact=false,
}: {
  samples: RouteSample[];
  gain: number | null;
  min: number | null;
  max: number | null;
  onSelect: (sample: RouteSample | null) => void;
  compact?: boolean;
}) {
  const [selected, setSelected] = useState<RouteSample | null>(null);
  const pointer=useRef<number|null>(null);
  const reset=()=>{setSelected(null);onSelect(null);};
  const distance = samples.at(-1)?.distanceKm || 0;
  const displaySamples = useMemo(() => profileDisplay(samples), [samples]);
  // The graph itself is unchanged while the marker follows the finger.
  // Cache its geometry instead of rebuilding thousands of points at every touch.
  const paths = useMemo(() => {
    if (min === null || max === null || distance <= 0) return [];
    const range = Math.max(1, max - min);
    const paths: string[][] = [];
    let segment: number | undefined, gap = true;
    const graphSamples = samples.some(s => s.segment !== undefined) ? samples : displaySamples;
    for (const sample of graphSamples) {
      if (sample.elevation === null) { gap = true; continue; }
      if (gap || sample.segment !== segment) { paths.push([]); gap = false; }
      segment = sample.segment;
      const x = sample.distanceKm / distance * 100;
      const y = 88 - (sample.elevation - min) / range * 68;
      paths[paths.length - 1].push(`${x.toFixed(3)},${y.toFixed(2)}`);
    }
    return paths;
  }, [samples, displaySamples, min, max, distance]);
  if (min === null || max === null || distance <= 0) return null;
  const range = Math.max(1, max - min),
    px = (sample: RouteSample) => (sample.distanceKm / distance) * 100,
    py = (sample: RouteSample) =>
      88 - (((sample.elevation ?? min) - min) / range) * 68;
  const select = (index: number) => {
    if (index >= 0 && samples[index]) {
      setSelected(samples[index]);
      onSelect(samples[index]);
    }
  };
  const active = selected;
  const selectDistance = (distanceKm: number) => {
    const point = routePointAtDistance(samples, distanceKm);
    if (point) {
      setSelected(point);
      onSelect(point);
    }
  };
  return (
    <div className={`route-elevation-profile${compact?" route-elevation-compact":""}`}>
      <div className="route-profile-caption"><strong>Výškový profil</strong><small>Přejeď po grafu</small></div>
      <svg
        className="interactive-route-profile"
        viewBox="0 0 100 100"
        preserveAspectRatio="none"
        role="slider"
        tabIndex={0}
        aria-label="Bod na trase podle vzdálenosti"
        aria-valuemin={0}
        aria-valuemax={distance}
        aria-valuenow={active?.distanceKm || 0}
        aria-valuetext={
          active
            ? `${formatRouteDistance(active.distanceKm,true)}, ${active.elevation === null ? "výška neznámá" : `${Math.round(active.elevation)} metrů`}`
            : "Posouvej prst po profilu"
        }
        onKeyDown={(event) => {
          if(event.key==="Escape"){event.preventDefault();event.stopPropagation();reset();return;}
          let i = selected ? nearestDistance(samples, selected.distanceKm) : 0;
          if (event.key === "ArrowRight") i++;
          else if (event.key === "ArrowLeft") i--;
          else if (event.key === "Home") i = 0;
          else if (event.key === "End") i = samples.length - 1;
          else return;
          event.preventDefault();
          select(Math.max(0, Math.min(samples.length - 1, i)));
        }}
        onPointerDown={(event) => {
          if(pointer.current!==null)return;
          pointer.current=event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          const rect = event.currentTarget.getBoundingClientRect();
          selectDistance(
            Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)) *
              distance,
          );
        }}
        onPointerMove={(event) => {
          if (
            pointer.current===event.pointerId || (pointer.current===null && event.pointerType==="mouse")
          ) {
            const rect = event.currentTarget.getBoundingClientRect();
            selectDistance(
              Math.max(
                0,
                Math.min(1, (event.clientX - rect.left) / rect.width),
              ) * distance,
            );
          }
        }}
        onPointerUp={event=>{if(pointer.current===event.pointerId){pointer.current=null;reset();}}}
        onPointerCancel={event=>{if(pointer.current===event.pointerId){pointer.current=null;reset();}}}
        onLostPointerCapture={event=>{if(pointer.current===event.pointerId){pointer.current=null;reset();}}}
        onPointerLeave={()=>{if(pointer.current===null)reset();}}
        onBlur={()=>{if(pointer.current===null)reset();}}
      >
        {paths.map((points,i)=><g key={i}>
          <polygon points={`${points[0].split(",")[0]},88 ${points.join(" ")} ${points.at(-1)!.split(",")[0]},88`} fill="currentColor" fillOpacity=".1"/>
          <polyline points={points.join(" ")} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke"/>
        </g>)}
        {active && (
          <>
            <line
              x1={px(active)}
              x2={px(active)}
              y1="8"
              y2="88"
              stroke="currentColor"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              strokeDasharray="3 3"
            />
            {active.elevation !== null && (
              <ellipse
                cx={px(active)}
                cy={py(active)}
                rx="1.3"
                ry="3.5"
                fill="currentColor"
              />
            )}
          </>
        )}
      </svg>
      <div className="route-elevation-axis" aria-hidden="true">
        {routeAxisLabels(distance,compact).map((label,i) => (
          <span key={i}>{label}</span>
        ))}
      </div>
    </div>
  );
}


