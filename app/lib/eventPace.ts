import { isStrengthActivity } from "./activity";
import { activityRateMetric, activityRateValue, formatMetricNumber } from "./activityMetrics";

/** Existing planned-event pace strings are minutes/km (usually m:ss).
 * Keep that storage contract so older clients and events remain compatible. */
export function parsePlannedPace(value:string):number|null{
 // The former form was free text: accept conventional pace strings with or without their unit.
 const text=value.trim().replace(/\s*(?:min\.?\s*\/\s*km|\/\s*km)$/i,"").trim();
 const clock=text.match(/^(\d+)\s*[:'′’]\s*([0-5]?\d)\s*["″”]?$/);
 const minutes=clock?Number(clock[1])+Number(clock[2])/60:/^\d+(?:[.,]\d+)?$/.test(text)?Number(text.replace(",",".")):NaN;
 return Number.isFinite(minutes)&&minutes>0?minutes:null;
}

/** An explicit legacy km/h value is already a speed, rather than a pace. */
function plannedWalkingPace(stored:string):number|null{
 const speed=stored.trim().match(/^(\d+(?:[.,]\d+)?)\s*km\s*\/\s*h$/i);
 return speed?activityRateValue("chůze",Number(speed[1].replace(",","."))):parsePlannedPace(stored);
}

export function eventPaceInput(type:string,stored:string):string{
 if(type!=="chůze"||!stored)return stored;
 const speed=activityRateValue(type,plannedWalkingPace(stored));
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
 if(type!=="chůze"){
  const value=stored.trim().replace(/\s*(?:min\.?\s*\/\s*km|\/\s*km)$/i,"").trim();
  return {label:"Tempo",value:parsePlannedPace(stored)===null?stored:value,unit:parsePlannedPace(stored)===null?undefined:"min/km"};
 }
 const pace=plannedWalkingPace(stored);
 // A historical free-text plan (e.g. "volně") must not be relabelled as a numeric speed.
 return pace===null?{label:"Rychlost",value:stored,unit:undefined}:activityRateMetric(type,pace);
}


/** Render a unit once, preserving historical range/free-text values. */
export function eventDistanceMetric(stored:string){
 const text=stored.trim();
 const value=text.replace(/(?:\s*km)+$/i,"").trim();
 const hasSuffix=value!==text;
 const bareDistance=/^\d+(?:[.,]\d+)?(?:\s*[-–]\s*\d+(?:[.,]\d+)?)?$/.test(text);
 return hasSuffix&&value?{value,unit:"km"}:bareDistance?{value:text,unit:"km"}:{value:stored,unit:undefined};
}
