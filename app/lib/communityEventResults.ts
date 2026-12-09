import {activityAmount,recordActivityType} from "./activity";
import {parseActivityDate} from "./runData";
export type EventResult={amount:number;minutes:number;count:number};
export type EventWindow={type:string;startsAt:number;endsAt?:number;members?:Record<string,string>};
export type EventRun={uid:string;timestamp?:unknown;createdAt?:unknown;deleting?:boolean;type?:string;activityType?:string;km?:unknown;repetitions?:unknown;minuty?:unknown};
export function communityEventResults(event:EventWindow,runs:readonly EventRun[],now=Date.now()){
 const results:Record<string,EventResult>=Object.create(null);
 const end=event.endsAt;
 if(typeof end!=="number"||end<=event.startsAt||now<event.startsAt)return results;
 for(const run of runs){
  const date=parseActivityDate(run.timestamp),created=parseActivityDate(run.createdAt);
  if(run.deleting||!date||+date<event.startsAt||+date>end||+date>now||!created||+created>end+48*3600000||!Object.hasOwn(event.members||{},run.uid)||recordActivityType(run)!==event.type)continue;
  const amount=activityAmount(run);if(!amount)continue;
  const result=results[run.uid]??={amount:0,minutes:0,count:0};
  result.amount+=amount;result.minutes+=Math.max(0,Number(run.minuty)||0);result.count++;
 }
 return results;
}
