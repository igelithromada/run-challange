import {hasTrack,readTrack,type TrackPoint} from "./activityTrack";
import {recordedRouteSamples} from "./recordedRouteProfile";
import {profileDisplay} from "./routeProfile";

const MAX_GEOMETRY=80,MAX_PROFILE=72;
type ProfilePoint=[number,number|null,number];
export type TrackOverview={
 version:1;points:TrackPoint[];
 elevation:{gain:number;min:number;max:number;profile:ProfilePoint[]}|null;
};

function evenly<T>(values:T[],limit:number):T[]{
 if(limit<=0)return [];
 if(values.length<=limit)return values;
 if(limit===1)return [values[0]];
 return Array.from({length:limit},(_,i)=>values[Math.round(i*(values.length-1)/(limit-1))]);
}
function selectGeometry(points:TrackPoint[]):TrackPoint[]{
 if(points.length<=MAX_GEOMETRY)return points;
 // Preserve real bounds, start/end and GPS gap boundaries. Omitted segments
 // retain their segment IDs, so the preview never draws an invented bridge.
 const must=new Set<number>([0,points.length-1]);
 const extrema=[0,0,0,0];
 let movingPair:[number,number]|null=null;
 for(let i=1;i<points.length;i++){
  const p=points[i],previous=points[i-1];
  if(p[0]<points[extrema[0]][0])extrema[0]=i;
  if(p[0]>points[extrema[1]][0])extrema[1]=i;
  if(p[1]<points[extrema[2]][1])extrema[2]=i;
  if(p[1]>points[extrema[3]][1])extrema[3]=i;
  if(p[4]!==previous[4]){must.add(i-1);must.add(i);}
  else if(!movingPair&&p[3]>previous[3]&&(p[0]!==previous[0]||p[1]!==previous[1]))movingPair=[i-1,i];
 }
 const required=new Set<number>([0,points.length-1,...extrema,...(movingPair??[])]);
 const boundaries=[...must].filter(i=>!required.has(i)).sort((a,b)=>a-b);
 for(const i of evenly(boundaries,MAX_GEOMETRY-required.size))required.add(i);
 const remaining=points.map((_,i)=>i).filter(i=>!required.has(i));
 for(const i of evenly(remaining,MAX_GEOMETRY-required.size))required.add(i);
 return [...required].sort((a,b)=>a-b).map(i=>points[i]);
}

/** A small, server-derived summary included in the existing authenticated run document.
 * Full track stays in its protected subcollection and is fetched only for detail. */
export function buildTrackOverview(points:TrackPoint[]):TrackOverview|null{
 if(!hasTrack(points))return null;
 const samples=recordedRouteSamples(points);
 const heights=samples.flatMap(s=>s.elevation===null?[]:[s.elevation]);
 let elevation:TrackOverview["elevation"]=null;
 if(heights.length>=2){
  // Separate null elevations and GPS gaps before sampling; do not connect them.
  let segment=0;
  const segmented=samples.map((s,i)=>{
   const prev=samples[i-1];
   if(prev&&(s.segment!==prev.segment||s.elevation===null||prev.elevation===null))segment++;
   return {...s,segment};
  });
  const selected=evenly(profileDisplay(segmented,32),MAX_PROFILE);
  elevation={
   gain:Math.round(samples.at(-1)?.gainMeters??0),
   min:Math.round(Math.min(...heights)),max:Math.round(Math.max(...heights)),
   profile:selected.map(s=>[Math.round(s.distanceKm*1000),s.elevation===null?null:Math.round(s.elevation*10),s.segment??0]),
  };
 }
 return {version:1,points:selectGeometry(points),elevation};
}
export function encodeTrackOverview(points:TrackPoint[]):string{
 const overview=buildTrackOverview(points);
 return overview?JSON.stringify(overview):"";
}
export function readTrackOverview(value:unknown):TrackOverview|null{
 if(typeof value!=="string"||!value||value.length>12000)return null;
 try{
  const v=JSON.parse(value);
  if(!v||v.version!==1||!Array.isArray(v.points)||v.points.length>MAX_GEOMETRY)return null;
  const points=readTrack(v.points);
  if(!points||!hasTrack(points))return null;
  const e=v.elevation;
  if(e===null)return {version:1,points,elevation:null};
  if(!e||!Number.isInteger(e.gain)||e.gain<0||!Number.isInteger(e.min)||!Number.isInteger(e.max)||e.min< -500||e.max>10000||e.min>e.max||!Array.isArray(e.profile)||e.profile.length>MAX_PROFILE||e.profile.length<2)return null;
  let last=-1,segment=-1;
  for(const p of e.profile){
   if(!Array.isArray(p)||p.length!==3||!Number.isInteger(p[0])||p[0]<0||p[0]<last||p[0]>points.at(-1)![3]||!Number.isInteger(p[2])||p[2]<0||p[2]<segment||p[2]>1000000||!(p[1]===null||(Number.isInteger(p[1])&&p[1]>= -5000&&p[1]<=100000)))return null;
   last=p[0];segment=p[2];
  }
  return {version:1,points,elevation:{gain:e.gain,min:e.min,max:e.max,profile:e.profile}};
 }catch{return null;}
}

export type PreviewTile={z:number;x:number;y:number;left:number;top:number};
export const MAP_PREVIEW_WIDTH=440,MAP_PREVIEW_HEIGHT=180;
const world=(lat:number,lon:number)=>{
 const angle=Math.max(-85.05112878,Math.min(85.05112878,lat))*Math.PI/180;
 return [(lon+180)/360,(1-Math.asinh(Math.tan(angle))/Math.PI)/2] as const;
};
/** Fit a small north-up Web Mercator map. Only tiles intersecting this preview
 * rectangle are requested; no API proxy, map engine or offline prefetch. */
export function trackMapPreview(points:TrackPoint[],width=MAP_PREVIEW_WIDTH,height=MAP_PREVIEW_HEIGHT){
 if(!points.length)return null;
 const first=world(points[0][0]/100000,points[0][1]/100000);
 const coords=points.map(p=>{
  const [x,y]=world(p[0]/100000,p[1]/100000);
  return {x:x+Math.round(first[0]-x),y,segment:p[4]};
 });
 const minX=Math.min(...coords.map(p=>p.x)),maxX=Math.max(...coords.map(p=>p.x));
 const minY=Math.min(...coords.map(p=>p.y)),maxY=Math.max(...coords.map(p=>p.y));
 const padding=22;
 const scale=Math.min((width-2*padding)/Math.max(1e-10,maxX-minX),(height-2*padding)/Math.max(1e-10,maxY-minY));
 const z=Math.max(0,Math.min(19,Math.floor(Math.log2(scale/256)))),count=2**z,size=256*count;
 const left=(minX+maxX)*size/2-width/2, top=(minY+maxY)*size/2-height/2;
 const projected=coords.map(p=>({x:p.x*size-left,y:p.y*size-top,segment:p.segment}));
 const tiles:PreviewTile[]=[];
 for(let y=Math.max(0,Math.floor(top/256));y<=Math.min(count-1,Math.floor((top+height-1)/256));y++)
  for(let x=Math.floor(left/256);x<=Math.floor((left+width-1)/256);x++)
   tiles.push({z,x:((x%count)+count)%count,y,left:x*256-left,top:y*256-top});
 const path=projected.map((p,i)=>(i>0&&projected[i-1].segment===p.segment?"L":"M")+p.x.toFixed(1)+","+p.y.toFixed(1)).join(" ");
 return {width,height,tiles,path,start:projected[0],end:projected.at(-1)!};
}
