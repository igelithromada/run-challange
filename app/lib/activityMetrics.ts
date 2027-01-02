import { isStrengthActivity, recordActivityType } from "./activity";
// Internal pace remains in minutes per kilometre, including existing result ledgers.
export type ActivityMetric = { km: number; repetitions:number; minutes: number; pace: number; count: number };

export const numberValue = (value: unknown) => {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
};

export const activityMetrics = (runs: Array<{ km?: unknown; repetitions?:unknown; type?:string; activityType?:string; minuty?: unknown }>): ActivityMetric => {
  let km = 0, repetitions = 0, minutes = 0, distanceMinutes = 0;
  for (const run of runs) {
    const duration = numberValue(run.minuty);
    minutes += duration;
    if (isStrengthActivity(recordActivityType(run))) repetitions += numberValue(run.repetitions);
    else { km += numberValue(run.km); distanceMinutes += duration; }
  }
  return { km, repetitions, minutes, pace: km > 0 ? distanceMinutes / km : 0, count: runs.length };
};

export const formatMetricNumber = (value: number, maximumFractionDigits = 2) =>
  value.toLocaleString("cs-CZ", { maximumFractionDigits });

export function formatCompactActivityTime(minutes: number) {
  const seconds = Math.max(0, Math.round(numberValue(minutes) * 60));
  return `${Math.floor(seconds / 60)}′${String(seconds % 60).padStart(2, "0")}″`;
}

/** Duration in hours for long activities; pace keeps its existing minute format. */
export function formatActivityDuration(minutes:number){
 const seconds=Math.max(0,Math.round(numberValue(minutes)*60));
 if(seconds<3600)return formatCompactActivityTime(minutes);
 return `${Math.floor(seconds/3600)}:${String(Math.floor(seconds/60)%60).padStart(2,"0")}:${String(seconds%60).padStart(2,"0")}`;
}

/** Keep a valid stored pace; reconstruct missing legacy display values without writing any records. */
export function recordDisplayPace(run:{tempo?:unknown;km?:unknown;minuty?:unknown},type?:string):number|null {
 const stored=numberValue(run.tempo),km=numberValue(run.km),minutes=numberValue(run.minuty);
 if(km<=0||minutes<=0)return null;
 // Walking speed must use the original distance and duration, not rounded stored pace.
 if(type!=="chůze"&&stored>0)return stored;
 const pace=minutes/km;
 return Number.isFinite(pace)&&pace>0?pace:null;
}

type RateKind = "current" | "average" | "shortAverage" | "best" | "calculated";
export function activityRateLabel(type:string,kind:RateKind="current"){
 const walking=type==="chůze";
 switch(kind){
  case "average": return walking?"Průměrná rychlost":"Průměrné tempo";
  case "shortAverage": return walking?"Prům. rychlost":"Prům. tempo";
  case "best": return walking?"Nejvyšší rychlost":"Nejrychlejší tempo";
  case "calculated": return walking?"Vypočítaná rychlost":"Vypočítané tempo";
  default: return walking?"Rychlost":"Tempo";
 }
}
export function activityRateUnit(type:string){return type==="chůze"?"km/h":"/km";}
export function paceFromDistance(km:number,minutes:number):number|null{
 if(!Number.isFinite(km)||!Number.isFinite(minutes)||km<=0||minutes<=0)return null;
 const pace=minutes/km;
 return Number.isFinite(pace)&&pace>0?pace:null;
}
/** Speed in km/h is the reciprocal of pace in min/km, scaled to one hour. */
export function activityRateValue(type:string,pace:number|null):number|null{
 if(pace===null||!Number.isFinite(pace)||pace<=0)return null;
 const rate=type==="chůze"?60/pace:pace;
 return Number.isFinite(rate)?rate:null;
}
export function activityRateMetric(type:string,pace:number|null,kind:RateKind="current"){
 const rate=activityRateValue(type,pace);
 return {label:activityRateLabel(type,kind),value:rate===null?"—":type==="chůze"?formatMetricNumber(rate,1):formatCompactActivityTime(rate),unit:rate===null?undefined:activityRateUnit(type)};
}
/** Compare the rates themselves; reciprocating a difference of paces would be incorrect. */
export function activityRateGap(type:string,ownPace:number,leaderPace:number){
 const own=activityRateValue(type,ownPace),leader=activityRateValue(type,leaderPace);
 if(own===null||leader===null)return "—";
 return (type==="chůze"?formatMetricNumber(Math.max(0,leader-own),1):formatCompactActivityTime(Math.max(0,own-leader)))+" "+activityRateUnit(type);
}
