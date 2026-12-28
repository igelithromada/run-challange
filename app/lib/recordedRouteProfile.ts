import { trackCoordinate, type TrackPoint } from "./activityTrack";
import type { RouteSample } from "./routeProfile";

/** Median filter limits the effect of noisy GPS elevation and a small
 * threshold avoids counting every tiny height fluctuation as ascent. */
export function recordedRouteSamples(points: TrackPoint[]): RouteSample[] {
  let gain=0, baseline:number|null=null, segment=-1;
  return points.map((p,i)=>{
    const nearby=points.slice(Math.max(0,i-2),i+3).filter(q=>q[4]===p[4]&&q[2]!==null).map(q=>q[2]!/10).sort((a,b)=>a-b);
    const elevation=p[2]===null?null:nearby[Math.floor(nearby.length/2)]??null;
    if(segment!==p[4]||elevation===null){baseline=null;segment=p[4];}
    if(elevation!==null){
      if(baseline===null)baseline=elevation;
      else if(Math.abs(elevation-baseline)>=3){gain+=Math.max(0,elevation-baseline);baseline=elevation;}
    }
    return {coordinate:trackCoordinate(p),elevation,distanceKm:p[3]/1000,gainMeters:gain,segment:p[4]};
  });
}
