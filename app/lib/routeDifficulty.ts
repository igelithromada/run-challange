export const ROUTE_DIFFICULTIES = ["easy","moderate","hard"] as const;
export type RouteDifficulty = typeof ROUTE_DIFFICULTIES[number];
export type RouteDifficultyChoice = RouteDifficulty | "auto";
export const ROUTE_DIFFICULTY_LABELS: Record<RouteDifficulty,string> = {easy:"Lehká",moderate:"Střední",hard:"Náročná"};
export function isRouteDifficulty(value: unknown): value is RouteDifficulty {
  return typeof value==="string"&&(ROUTE_DIFFICULTIES as readonly string[]).includes(value);
}

/** A simple local estimate, not a medical or hiking terrain rating.
 * 100 m of ascent counts as 1 km of extra effort. Distance and ascent
 * also have separate limits, so steep short routes are not marked easy. */
export function estimateRouteDifficulty(distanceKm:number,elevationGain:number|null):RouteDifficulty|null {
  if(!Number.isFinite(distanceKm)||distanceKm<=0)return null;
  const gain=elevationGain!==null&&Number.isFinite(elevationGain)?Math.max(0,elevationGain):0;
  const effort=distanceKm+gain/100;
  if(distanceKm<=6&&gain<=150&&effort<=7)return "easy";
  if(distanceKm<=12&&gain<=350&&effort<=15)return "moderate";
  return "hard";
}
export function resolveRouteDifficulty(override:unknown,distanceKm:number,elevationGain:number|null,partial=false){
  if(isRouteDifficulty(override))return {level:override,approximate:false,manual:true};
  const level=estimateRouteDifficulty(distanceKm,elevationGain);
  return level?{level,approximate:partial||elevationGain===null,manual:false}:null;
}
