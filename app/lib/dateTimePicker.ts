import { localDateKey } from "./calendarDates";
export type PickerType = "date" | "datetime-local" | "time";
const pad=(n:number)=>String(n).padStart(2,"0");
export function localPickerNow(now=new Date()) { return localDateKey(now)+"T"+pad(now.getHours())+":"+pad(now.getMinutes()); }
export function validPickerValue(value:string,type:PickerType,min?:string,max?:string) {
  if(type==="time") return /^([01]\d|2[0-3]):[0-5]\d$/.test(value)&&(!min||value>=min)&&(!max||value<=max);
  if(!(type==="date"?/^\d{4}-\d{2}-\d{2}$/:/^\d{4}-\d{2}-\d{2}T([01]\d|2[0-3]):[0-5]\d$/).test(value))return false;
  const date=new Date(type==="date"?value+"T12:00:00":value);
  if(!Number.isFinite(date.getTime())||localDateKey(date)!==value.slice(0,10))return false;
  if(type==="datetime-local"&&localPickerNow(date)!==value)return false;
  return (!min||value>=min)&&(!max||value<=max);
}
export function allowedPickerDay(day:string,min?:string,max?:string) {return validPickerValue(day,"date",min?.slice(0,10),max?.slice(0,10));}
export function initialPickerValue(value:string,type:PickerType,min?:string,max?:string,now=new Date()) {
  const local=localPickerNow(now);
  let next=validPickerValue(value,type)?value:type==="time"?local.slice(11):type==="date"?local.slice(0,10):local;
  if(min&&next<min)next=min;
  if(max&&next>max)next=max;
  return next;
}
export function pickerLabel(value:string,type:PickerType) {
  if(!validPickerValue(value,type))return type==="time"?"Vybrat čas":"Vybrat datum";
  if(type==="time")return value;
  return new Date(value.slice(0,10)+"T12:00:00").toLocaleDateString("cs-CZ",{day:"numeric",month:"numeric",year:"numeric"})+(type==="datetime-local"?" · "+value.slice(11):"");
}

/** Explain the actual invalid bound instead of a generic range warning. */
export function pickerError(value:string,type:PickerType,min?:string,max?:string,messages?:{min?:string;max?:string}) {
  if(!validPickerValue(value,type))return type==="date"?"Neplatné datum.":type==="time"?"Neplatný čas.":"Neplatné datum nebo čas.";
  if(min&&value<min)return messages?.min || (type==="time"?"Nejdříve ":"Nejdřívější termín: ")+pickerLabel(min,type)+".";
  if(max&&value>max)return messages?.max || (type==="time"?"Nejpozději ":"Nejzazší termín: ")+pickerLabel(max,type)+".";
  return "";
}
