"use client";
import type { RefObject } from "react";
import { projectedRoutePath, type ProjectPoint, type RouteCoordinate } from "../lib/projectedRoute";

export function paintRouteMarker(svg: SVGSVGElement, marker:string, coordinate:RouteCoordinate|null, project:ProjectPoint) {
  const point=coordinate?project(coordinate):null;
  svg.querySelectorAll<SVGCircleElement>(marker).forEach(circle=>{
    circle.style.display=point?"":"none";
    if(point){circle.setAttribute("cx",String(point.x));circle.setAttribute("cy",String(point.y));}
  });
}

export function paintRoutePath(svg:SVGSVGElement, width:number, height:number, lines:RouteCoordinate[][], project:ProjectPoint, live=false, selected:RouteCoordinate|null=null,current?:RouteCoordinate|null){
  if(width<=0||height<=0)return;
  const first=lines.find(line=>line.length)?.[0];
  const last=lines.filter(line=>line.length).at(-1)?.at(-1);
  if(!first||!last){svg.style.visibility="hidden";return;}
  svg.setAttribute("viewBox",`0 0 ${width} ${height}`);
  const d=projectedRoutePath(lines,project);
  svg.querySelectorAll<SVGPathElement>(".route-overlay-line").forEach(path=>path.setAttribute("d",d));
  paintRouteMarker(svg,".route-overlay-start",first,project);
  paintRouteMarker(svg,live?".route-overlay-current":".route-overlay-end",live?(current??last):last,project);
  paintRouteMarker(svg,".route-overlay-selected",selected,project);
  const a=project(first),b=project(last);
  const startLabel=svg.querySelector(".route-overlay-start-label");
  startLabel?.setAttribute("x",String(a.x-14));
  startLabel?.setAttribute("y",String(a.y-12));
  const endLabel=svg.querySelector(".route-overlay-end-label");
  endLabel?.setAttribute("x",String(b.x+14));
  endLabel?.setAttribute("y",String(b.y+16));
  svg.style.visibility="visible";
}

/** Same route rendering and markers in the recorded, recommended and live maps. */
export default function RoutePathOverlay({svgRef,live=false,minimal=false}:{svgRef:RefObject<SVGSVGElement|null>;live?:boolean;minimal?:boolean}){
  return <svg ref={svgRef} className="route-map-route-overlay" aria-hidden="true" style={{visibility:"hidden"}}>
    <path className="route-overlay-line" fill="none" stroke={minimal?"#35d69a":"#4da3ff"} strokeWidth="8" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
    <path className="route-overlay-line route-overlay-line-inner" fill="none" stroke={minimal?"#a7ffe4":"#d7eaff"} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke"/>
    <circle className="route-overlay-start" r="7" fill="#35d69a" stroke="#fff" strokeWidth="2"/>
    <text className="route-overlay-start-label" textAnchor="middle">START</text>
    {live?<g>
      <circle className="route-overlay-current" r="15" fill="#1976ed" fillOpacity=".24" stroke="#1976ed" strokeOpacity=".65" strokeWidth="1.5"/>
      <circle className="route-overlay-current" r="8" fill="#1976ed" stroke="#fff" strokeWidth="3"/>
    </g>:<>
      <circle className="route-overlay-end" r="7" fill="#ff6b78" stroke="#fff" strokeWidth="2"/>
      <text className="route-overlay-end-label" textAnchor="middle">CÍL</text>
      <circle className="route-overlay-selected" r="9" fill="#ffbe55" stroke="#fff" strokeWidth="3" style={{display:"none"}}/>
    </>}
  </svg>;
}
