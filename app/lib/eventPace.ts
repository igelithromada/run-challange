import { isStrengthActivity } from "./activity";
import { activityRateMetric, activityRateValue, formatMetricNumber } from "./activityMetrics";

/** Existing planned-event pace strings are minutes/km (usually m:ss).
 * Keep that storage contract so older clients and events remain compatible. */
export function parsePlannedPace(value:string):number|null{
 const text=value.trim();
 const clock=text.match(/^(\d+)\s*[:'′]\s*([0-5]?\d)\s*["″]?$/);
 const minutes=clock?Number(clock[1])+Number(clock[2])/60:/^\d+(?:[.,]\d+)?$/.test(text)?Number(text.replace(",",".")):NaN;
 return Number.isFinite(minutes)&&minutes>0?minutes:null;
}

export function eventPaceInput(type:string,stored:string):string{
 if(type!=="chůze"||!stored)return stored;
 const speed=activityRateValue(type,parsePlannedPace(stored));
 return speed===null?stored:formatMetricNumber(speed,1);
}

export function eventPaceForStorage(type:string,input:string,original?:{type:string;pace:string}):string|null{
 if(isStrengthActivity(type)||!input.trim())return "";
 if(type!=="chůze")return input.trim();
 // Do not change untouched legacy plans or lose their original precision on edit.
 if(original?.type===type&&input===eventPaceInput(type,original.pace))return original.pace;
 if(!/^\d+(?:[,.]\d{1,2})?$/.test(input.trim()))return null;
 const speed=Number(input.trim().replace(",","."));
 const seconds=Math.round(3600/speed);
 if(!Number.isFinite(speed)||speed<=0||!Number.isSafeInteger(seconds)||seconds<=0)return null;
 return `${Math.floor(seconds/60)}:${String(seconds%60).padStart(2,"0")}`;
}

export function eventPaceMetric(type:string,stored:string){
 if(type!=="chůze")return {label:"Tempo",value:stored,unit:"min/km"};
 const pace=parsePlannedPace(stored);
 // A historical free-text plan (e.g. "volně") must not be relabelled as a numeric speed.
 return pace===null?{label:"Rychlost",value:stored,unit:undefined}:activityRateMetric(type,pace);
}
