import {activityAmount,recordActivityType,ACTIVITY_TYPES} from "../activity";
import {parseActivityDate} from "../runData";
import type {ActivityType} from "../../types";
export type Period="week"|"month"|"all";
export type TeamPeriodMember={userId:string;joinedAt?:unknown;leaveAt?:unknown;leftAt?:unknown;active?:boolean};
export type TeamActivity={userId:string;type?:string;activityType?:string;km?:unknown;repetitions?:unknown;minutes?:unknown;timestamp?:unknown;createdAt?:unknown};
const prague=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Prague",year:"numeric",month:"2-digit",day:"2-digit"});
export function teamDay(value:Date){return prague.format(value);}
export function periodStart(period:Period,now:Date){
 const day=teamDay(now);if(period==="all")return "";
 if(period==="month")return day.slice(0,7)+"-01";
 const date=new Date(day+"T12:00:00Z");date.setUTCDate(date.getUTCDate()-((date.getUTCDay()+6)%7));return date.toISOString().slice(0,10);
}
export function teamSummary(rows:TeamActivity[],members:TeamPeriodMember[],period:Period,now:Date){
 const start=periodStart(period,now),today=teamDay(now);
 const current=new Set(members.filter(m=>m.active===true).map(m=>m.userId));
 const sports=Object.fromEntries(ACTIVITY_TYPES.map(t=>[t,{amount:0,count:0,minutes:0,active:0,average:0,participation:0}])) as Record<ActivityType,{amount:number;count:number;minutes:number;active:number;average:number;participation:number}>;
 const individuals=new Map<string,Partial<Record<ActivityType,number>>>();
 let count=0,minutes=0,undated=0;
 for(const row of rows){
  const date=parseActivityDate(row.timestamp);if(!date){undated++;if(period!=="all")continue;}
  if(date&&(+date>+now||teamDay(date)>today||start&&teamDay(date)<start))continue;
  const type=recordActivityType(row) as ActivityType;if(!ACTIVITY_TYPES.includes(type))continue;
  const amount=activityAmount(row),time=Math.max(0,Number(row.minutes)||0);
  sports[type].amount+=amount;sports[type].count++;sports[type].minutes+=time;count++;minutes+=time;
  const person=individuals.get(row.userId)||{};person[type]=(person[type]||0)+amount;individuals.set(row.userId,person);
 }
 for(const type of ACTIVITY_TYPES){const sport=sports[type];const eligible=[...individuals].filter(([id,p])=>current.has(id)&&(p[type]||0)>0);sport.active=eligible.length;sport.average=current.size?eligible.reduce((s,[,p])=>s+(p[type]||0),0)/current.size:0;sport.participation=current.size?100*sport.active/current.size:0;}
 return {sports,count,minutes,undated,memberCount:current.size,active:[...individuals.keys()].filter(id=>current.has(id)).length,people:[...individuals].filter(([id])=>current.has(id)).map(([id,sports])=>({id,sports}))};
}
export type TeamSummary=ReturnType<typeof teamSummary>;
