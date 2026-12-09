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
 const sports=Object.fromEntries(ACTIVITY_TYPES.map(t=>[t,{amount:0,count:0,minutes:0,currentAmount:0,active:0,average:0}])) as Record<ActivityType,{amount:number;count:number;minutes:number;currentAmount:number;active:number;average:number}>;
 const individuals=new Set<string>();
 const activeBySport=new Map(ACTIVITY_TYPES.map(t=>[t,new Set<string>()]));
 let count=0,minutes=0,undated=0;
 for(const row of rows){
  const date=parseActivityDate(row.timestamp);if(!date){undated++;if(period!=="all")continue;}
  if(date&&(+date>+now||teamDay(date)>today||start&&teamDay(date)<start))continue;
  const type=recordActivityType(row) as ActivityType;if(!ACTIVITY_TYPES.includes(type))continue;
  const amount=activityAmount(row),time=Math.max(0,Number(row.minutes)||0);
  sports[type].amount+=amount;sports[type].count++;sports[type].minutes+=time;count++;minutes+=time;
  if(amount>0){individuals.add(row.userId);if(current.has(row.userId)){sports[type].currentAmount+=amount;activeBySport.get(type)?.add(row.userId);}}
 }
 for(const t of ACTIVITY_TYPES){sports[t].active=activeBySport.get(t)?.size||0;sports[t].average=current.size?sports[t].currentAmount/current.size:0;}
 return {sports,count,minutes,undated,memberCount:current.size,active:[...individuals].filter(id=>current.has(id)).length};
}
export type TeamSummary=ReturnType<typeof teamSummary>;
