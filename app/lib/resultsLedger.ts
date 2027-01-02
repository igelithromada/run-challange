import { ACTIVITY_TYPES, recordActivityType, isStrengthActivity } from "./activity";
import { activityMetrics, type ActivityMetric } from "./activityMetrics";
import { parseActivityDate } from "./runData";
import type { ActivityType, RunData } from "../types";
import type { ResultPerson } from "./results";

type SportTotal = ActivityMetric & {name:string;avatarUrl:string};
export type SportTotals = Partial<Record<ActivityType,SportTotal>>;
type Day = {day:string;sports:SportTotals};
export type UserResultLedger = {totals:SportTotals;days:Day[];nextFutureAt:number};

const formatter = new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Prague",year:"numeric",month:"2-digit",day:"2-digit"});
export function mergeSportMetrics(rows: readonly ActivityMetric[], type: ActivityType): ActivityMetric {
  let km=0,repetitions=0,minutes=0,count=0;
  for(const row of rows){km+=row.km;repetitions+=row.repetitions;minutes+=row.minutes;count+=row.count;}
  return {km,repetitions,minutes,count,pace:!isStrengthActivity(type)&&km>0?minutes/km:0};
}
function summarize(rows:RunData[]):SportTotal {
  return {...activityMetrics(rows),name:rows.find(r=>typeof r.nickname==="string"&&r.nickname.trim())?.nickname?.trim()||"",avatarUrl:rows.find(r=>typeof r.avatarUrl==="string"&&r.avatarUrl)?.avatarUrl||""};
}
export function buildUserResultLedger(runs:RunData[],now=Date.now()):UserResultLedger {
  const groups=new Map<string,Map<ActivityType,RunData[]>>();
  const sorted=runs.flatMap(run=>{
    const time=parseActivityDate(run.timestamp)?.getTime();
    return run.deleting||time===undefined?[]:[{run,time}];
  }).sort((a,b)=>b.time-a.time);
  let nextFutureAt=Number.MAX_SAFE_INTEGER;
  for(const {run,time} of sorted){
    const type=recordActivityType(run) as ActivityType;
    if(!ACTIVITY_TYPES.includes(type))continue;
    if(time>now){nextFutureAt=Math.min(nextFutureAt,time);continue;}
    const day=formatter.format(new Date(time));
    let sports=groups.get(day);if(!sports){sports=new Map();groups.set(day,sports);}
    const rows=sports.get(type)||[];rows.push(run);sports.set(type,rows);
  }
  const days:Day[]=Array.from(groups,([day,sports])=>({day,sports:Object.fromEntries(Array.from(sports,([type,rows])=>[type,summarize(rows)]))}));
  const totals=selectLedgerSports(days,"","");
  return {totals,days,nextFutureAt};
}
export function selectLedgerSports(days:Day[],from:string,to:string):SportTotals {
  const groups=new Map<ActivityType,SportTotal[]>();
  for(const {day,sports} of days){
    if((from&&day<from)||(to&&day>to))continue;
    for(const type of ACTIVITY_TYPES){const row=sports[type];if(!row)continue;const list=groups.get(type)||[];list.push(row);groups.set(type,list);}
  }
  return Object.fromEntries(Array.from(groups,([type,rows])=>[type,{...mergeSportMetrics(rows,type),name:rows.find(r=>r.name)?.name||"",avatarUrl:rows.find(r=>r.avatarUrl)?.avatarUrl||""}]));
}
export function ledgerPeople(entries: {uid:string;sports:SportTotals}[]):Record<ActivityType,ResultPerson[]> {
  const result=Object.fromEntries(ACTIVITY_TYPES.map(type=>[type,[]])) as unknown as Record<ActivityType,ResultPerson[]>;
  for(const {uid,sports} of entries)for(const type of ACTIVITY_TYPES){
    const row=sports[type];if(!row?.count)continue;
    result[type].push({...row,uid,name:row.name||"Uživatel",rank:0});
  }
  return result;
}
