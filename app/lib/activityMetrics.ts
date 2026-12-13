import { isStrengthActivity, recordActivityType } from "./activity";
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
export function recordDisplayPace(run:{tempo?:unknown;km?:unknown;minuty?:unknown}):number|null {
 const stored=numberValue(run.tempo),km=numberValue(run.km),minutes=numberValue(run.minuty);
 if(km<=0||minutes<=0)return null;
 if(stored>0)return stored;
 const pace=minutes/km;
 return Number.isFinite(pace)&&pace>0?pace:null;
}
