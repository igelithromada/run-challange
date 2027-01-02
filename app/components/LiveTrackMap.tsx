"use client";
import { useEffect, useRef, useState } from "react";
import type { Map as MapLibreMap } from "maplibre-gl";
import { trackCoordinate, trackLines, type TrackPoint } from "../lib/activityTrack";
import { ROUTE_MAP_STYLE } from "../lib/routeMapStyle";
import { LocateFixed } from "lucide-react";
import RoutePathOverlay, {paintRoutePath} from "./RoutePathOverlay";

export default function LiveTrackMap({points,position}:{points:TrackPoint[];position?:[number,number]|null}){
 const element=useRef<HTMLDivElement>(null),svg=useRef<SVGSVGElement>(null),map=useRef<MapLibreMap|null>(null);
 const latest=useRef(points),latestPosition=useRef(position),lines=useRef<ReturnType<typeof trackLines>>([]);
 const follow=useRef(true);
 const [ready,setReady]=useState(false),[error,setError]=useState(false),[following,setFollowing]=useState(true);
 const redraw=useRef<(()=>void)|null>(null);
 useEffect(()=>{latest.current=points;lines.current=trackLines(points);},[points]);
 useEffect(()=>{latestPosition.current=position;},[position]);
 useEffect(()=>{
   let active=true;let instance:MapLibreMap|undefined;let observer:ResizeObserver|undefined;let frame:number|null=null;
   void import("maplibre-gl").then(ml=>{
     if(!active||!element.current||!latest.current.length)return;
     const last=latestPosition.current??trackCoordinate(latest.current.at(-1)!);
     instance=new ml.Map({container:element.current,style:ROUTE_MAP_STYLE as any,center:last,zoom:16,maxPitch:0,attributionControl:{compact:true}});
     map.current=instance;
     instance.dragRotate.disable();instance.touchZoomRotate.disableRotation();instance.touchPitch.disable();
     instance.addControl(new ml.NavigationControl({showCompass:false}),"top-right");
     instance.addControl(new ml.ScaleControl({unit:"metric"}),"bottom-left");
     instance.on("dragstart",()=>{follow.current=false;setFollowing(false);});
     const paint=()=>{
       if(!active||!instance||!svg.current||!element.current)return;
       const m=instance;
       paintRoutePath(svg.current,element.current.clientWidth,element.current.clientHeight,lines.current,c=>m.project(c),true,null,latestPosition.current);
     };
     const schedulePaint=()=>{if(frame!==null||!active)return;frame=requestAnimationFrame(()=>{frame=null;paint();});};
     redraw.current=schedulePaint;
     // Draw from coordinates, not from style-dependent GeoJSON layers.
     // A slow or partially loaded raster map must not hide the GPS position.
     instance.on("move",schedulePaint);instance.on("resize",schedulePaint);instance.on("load",schedulePaint);
     if(typeof ResizeObserver!=="undefined"){
       observer=new ResizeObserver(()=>{if(active){instance?.resize();schedulePaint();}});
       observer.observe(element.current);
     }
     lines.current=trackLines(latest.current);
     paint();setReady(true);setError(false);
   }).catch(()=>{if(active)setError(true);});
   return()=>{active=false;if(frame!==null)cancelAnimationFrame(frame);observer?.disconnect();instance?.remove();map.current=null;redraw.current=null;};
 },[]);
 useEffect(()=>{
   const instance=map.current;
   if(!instance||!points.length)return;
   if(follow.current){const next=position??trackCoordinate(points.at(-1)!);const center=instance.getCenter();if(Math.abs(center.lng-next[0])>1e-8||Math.abs(center.lat-next[1])>1e-8)instance.setCenter(next);}
   redraw.current?.();
 },[points,position]);
 return <div className="activity-live-map">
   <div className="route-map-shell route-map-standard route-map-interactive activity-live-map-shell">
     <div ref={element} className="route-map activity-live-map-content" aria-label="Aktuální mapa měření"/>
     <RoutePathOverlay svgRef={svg} live/>
     {ready&&<button className="activity-live-recenter" type="button" aria-label="Přejít na moji polohu" aria-pressed={following} title="Moje poloha" onClick={()=>{follow.current=true;setFollowing(true);if(latest.current.length)map.current?.setCenter(latestPosition.current??trackCoordinate(latest.current.at(-1)!));redraw.current?.();}}><LocateFixed size={21}/></button>}
   </div>
   {!ready&&<p role="status">{error?"Mapu se nepodařilo načíst. GPS měření pokračuje.":"Načítám mapu…"}</p>}
 </div>;
}
