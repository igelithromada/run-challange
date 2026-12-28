"use client";
import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MapLibreMap } from "maplibre-gl";
import { trackCoordinate, trackLines, type TrackPoint } from "../lib/activityTrack";
import { ROUTE_MAP_STYLE } from "../lib/routeMapStyle";
import { LocateFixed } from "lucide-react";
const lineData=(points:TrackPoint[])=>({type:"Feature" as const,properties:{},geometry:{type:"MultiLineString" as const,coordinates:trackLines(points).filter(line=>line.length>=2)}});
const positionData=(points:TrackPoint[])=>({type:"Feature" as const,properties:{},geometry:{type:"Point" as const,coordinates:trackCoordinate(points.at(-1)!)}});

export default function LiveTrackMap({points}:{points:TrackPoint[]}){
 const element=useRef<HTMLDivElement>(null),map=useRef<MapLibreMap|null>(null),latest=useRef(points);
 const follow=useRef(true);
 const [ready,setReady]=useState(false),[error,setError]=useState(false),[following,setFollowing]=useState(true);
 latest.current=points;
 useEffect(()=>{
   let active=true;let instance:MapLibreMap|undefined;let timeout:number|undefined;
   void import("maplibre-gl").then(ml=>{
     if(!active||!element.current||!latest.current.length)return;
     const last=trackCoordinate(latest.current.at(-1)!);
     instance=new ml.Map({container:element.current,style:ROUTE_MAP_STYLE as any,center:last,zoom:16,maxPitch:0,attributionControl:{compact:true}});
     map.current=instance;
     instance.dragRotate.disable();instance.touchZoomRotate.disableRotation();instance.touchPitch.disable();
     instance.addControl(new ml.NavigationControl({showCompass:false}),"top-right");
     instance.on("dragstart",()=>{follow.current=false;setFollowing(false);});
     timeout=window.setTimeout(()=>{if(active)setError(true);},15000);
     instance.on("load",()=>{
       if(!active||!instance)return;
       window.clearTimeout(timeout);
       instance.addSource("activity-live-line",{type:"geojson",data:lineData(latest.current)});
       instance.addLayer({id:"activity-live-line",type:"line",source:"activity-live-line",layout:{"line-join":"round","line-cap":"round"},paint:{"line-color":"#4da3ff","line-width":5}});
       instance.addSource("activity-live-position",{type:"geojson",data:positionData(latest.current)});
       instance.addLayer({id:"activity-live-position",type:"circle",source:"activity-live-position",paint:{"circle-radius":8,"circle-color":"#35d69a","circle-stroke-width":2,"circle-stroke-color":"#fff"}});
       setReady(true);setError(false);
     });
   }).catch(()=>{if(active)setError(true);});
   return()=>{active=false;window.clearTimeout(timeout);instance?.remove();map.current=null;};
 },[]);
 useEffect(()=>{
   const instance=map.current;
   if(!ready||!instance||!points.length)return;
   (instance.getSource("activity-live-line") as GeoJSONSource|undefined)?.setData(lineData(points));
   (instance.getSource("activity-live-position") as GeoJSONSource|undefined)?.setData(positionData(points));
   if(follow.current)instance.setCenter(trackCoordinate(points.at(-1)!));
 },[points,ready]);
 return <div className="activity-live-map">
   <div ref={element} className="route-map activity-live-map-content" aria-label="Aktuální mapa měření"/>
   {!ready&&<p role="status">{error?"Mapu se nepodařilo načíst. GPS měření pokračuje.":"Načítám mapu…"}</p>}
   {ready&&!following&&<button className="run-secondary-button" type="button" onClick={()=>{follow.current=true;setFollowing(true);if(points.length)map.current?.setCenter(trackCoordinate(points.at(-1)!));}}><LocateFixed size={16}/> Moje poloha</button>}
 </div>;
}
