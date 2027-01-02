"use client";
import {useMemo} from "react";
import {trackMapPreview,type TrackOverview,MAP_PREVIEW_WIDTH,MAP_PREVIEW_HEIGHT} from "../lib/activityTrackOverview";

export default function TrackOverviewPreview({overview,preview,visible=true,compact=false,live=false,showProfile=false}:{overview:TrackOverview|null;preview:string;visible?:boolean;compact?:boolean;live?:boolean;showProfile?:boolean}){
 const width=compact?240:MAP_PREVIEW_WIDTH,height=live?320:compact?150:MAP_PREVIEW_HEIGHT;
 const map=useMemo(()=>overview?trackMapPreview(overview.points,width,height):null,[overview,width,height]);
 const profile=overview?.elevation;
 const paths=useMemo(()=>{
  if(!profile||!profile.profile.length)return [];
  const maxDistance=Math.max(1,profile.profile.at(-1)![0]),low=profile.min,high=Math.max(low+1,profile.max);
  const groups:string[][]=[];
  let previous=-1,open=false;
  for(const [distance,dm,segment] of profile.profile){
   if(dm===null){open=false;continue;}
   if(!open||segment!==previous){groups.push([]);open=true;}
   previous=segment;
   const x=distance/maxDistance*100,y=29-Math.max(0,Math.min(1,(dm/10-low)/(high-low)))*24;
   groups.at(-1)!.push(x.toFixed(2)+","+y.toFixed(2));
  }
  return groups;
 },[profile]);
 // Match the SVG route path precision across Node and browser Math implementations.
 // Otherwise sub-pixel Mercator rounding differences can trigger hydration warnings.
 return <>
  <span className="activity-track-map-preview" style={{aspectRatio:width+"/"+height}}>
   {map?<>
    <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet" className="activity-track-map-line" aria-hidden="true">
      {visible&&map.tiles.map((tile,i)=><image key={i+"-"+tile.z+"/"+tile.x+"/"+tile.y}
        href={"https://tile.openstreetmap.org/"+tile.z+"/"+tile.x+"/"+tile.y+".png"}
        x={tile.left} y={tile.top} width={256} height={256} preserveAspectRatio="xMidYMid meet"/>)}
      <path d={map.path} fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" opacity=".92"/>
      <path d={map.path} fill="none" stroke="#328cf3" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round"/>
      <circle cx={map.start.x.toFixed(1)} cy={map.start.y.toFixed(1)} r="5.5" fill="#17bb85" stroke="white" strokeWidth="2"/>
      {live?<g><circle cx={map.end.x.toFixed(1)} cy={map.end.y.toFixed(1)} r="15" fill="#1976ed" fillOpacity=".24" stroke="#1976ed" strokeOpacity=".65"/><circle cx={map.end.x.toFixed(1)} cy={map.end.y.toFixed(1)} r="8" fill="#1976ed" stroke="white" strokeWidth="3"/></g>:<circle cx={map.end.x.toFixed(1)} cy={map.end.y.toFixed(1)} r="5.5" fill="#ef6578" stroke="white" strokeWidth="2"/>}
    </svg>
    {visible&&<a className="activity-track-map-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer" aria-label="Mapové podklady: OpenStreetMap – licence">© OpenStreetMap contributors</a>}
   </>:<svg className="activity-track-fallback" viewBox="0 0 100 100" aria-hidden="true"><path d={preview} fill="none" stroke="#4da3ff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/></svg>}
  </span>
  {!compact&&(!live||showProfile)&&profile&&paths.some(path=>path.length>1)&&<span className="activity-track-mini-profile">
    <span className="activity-track-mini-profile-caption"><span>Výškový profil{live&&showProfile?` · +${profile.gain} m`:null}</span><strong>{profile.min===profile.max?profile.min:profile.min+"–"+profile.max} m</strong></span>
    <svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">
     {paths.filter(p=>p.length>1).map((p,i)=><g key={i}><polygon points={p[0].split(",")[0]+",29 "+p.join(" ")+" "+p.at(-1)!.split(",")[0]+",29"} fill="currentColor" opacity=".13"/><polyline points={p.join(" ")} fill="none" stroke="currentColor" vectorEffect="non-scaling-stroke" strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/></g>)}
    </svg>
  </span>}
 </>;
}
