export const FIRST_CALENDAR_YEAR=1900;
export const LAST_CALENDAR_YEAR=9999;
export const MONTH_NAMES=["Leden","Únor","Březen","Duben","Květen","Červen","Červenec","Srpen","Září","Říjen","Listopad","Prosinec"];
const monthIndex=(year:number,month:number)=>year*12+month;
function boundIndex(value:string|undefined,fallback:number){
  const match=value?.match(/^(\d{4})-(0[1-9]|1[0-2])/);
  return match?monthIndex(Number(match[1]),Number(match[2])-1):fallback;
}
export function selectableMonth(year:number,month:number,min?:string,max?:string){
  const index=monthIndex(year,month);
  return index>=Math.max(monthIndex(FIRST_CALENDAR_YEAR,0),boundIndex(min,-Infinity))&&
    index<=Math.min(monthIndex(LAST_CALENDAR_YEAR,11),boundIndex(max,Infinity));
}
export function selectableYear(year:number,min?:string,max?:string){
  return MONTH_NAMES.some((_,month)=>selectableMonth(year,month,min,max));
}
export function yearPageStart(year:number){
  return FIRST_CALENDAR_YEAR+Math.floor((year-FIRST_CALENDAR_YEAR)/12)*12;
}
