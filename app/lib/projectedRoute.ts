/** Build a screen-space path independently of the basemap's style and tiles.
 * Separate subpaths preserve GPS recording interruptions. */
export type RouteCoordinate = [number, number];
export type ProjectPoint = (coordinate: RouteCoordinate) => {x:number;y:number};
export function projectedRoutePath(lines: RouteCoordinate[][], project: ProjectPoint): string {
  return lines.map(line => line.map((point,index) => {
    const {x,y}=project(point);
    return (index===0?"M":"L")+x.toFixed(1)+","+y.toFixed(1);
  }).join(" ")).join(" ");
}

export function formatRouteDistance(km:number, precise=false, meters=km<1):string {
  return meters
    ? (km*1000).toLocaleString("cs-CZ",{maximumFractionDigits:0})+" m"
    : km.toLocaleString("cs-CZ",{minimumFractionDigits:precise?2:1,maximumFractionDigits:precise?2:1})+" km";
}

export function routeAxisLabels(km:number, compact=false):string[] {
  const count=Math.min(compact?2:4, Math.max(1,Math.floor(km*1000)));
  const meters=km<1;
  return Array.from({length:count+1},(_,i)=>formatRouteDistance(km*i/count,km<.4,meters));
}
