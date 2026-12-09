import {parseActivityDate} from "../runData";
import {activityAmount,recordActivityType} from "../activity";
import {teamDay,type TeamPeriodMember,type TeamActivity} from "./standings";
import type {ActivityType} from "../../types";
export function lockedRoster(history:TeamPeriodMember[],start:number){
 return [...new Set(history.filter(m=>{const joined=parseActivityDate(m.joinedAt),left=parseActivityDate(m.leaveAt??m.leftAt);return joined&&+joined<=start&&(!left?m.active===true:+left>start);}).map(m=>m.userId))].sort();
}
export function competitionScore(rows:TeamActivity[],roster:string[],type:ActivityType,from:string,to:string,now:Date){
 const ids=new Set(roster),amounts=new Map<string,number>();
 for(const row of rows){const d=parseActivityDate(row.timestamp);if(!d||+d>+now||teamDay(d)<from||teamDay(d)>to||!ids.has(row.userId)||recordActivityType(row)!==type)continue;const amount=activityAmount(row);if(amount>0)amounts.set(row.userId,(amounts.get(row.userId)||0)+amount);}
 const total=[...amounts.values()].reduce((a,b)=>a+b,0),count=ids.size;
 return {total,count,active:amounts.size,average:count?total/count:0,participation:count?100*amounts.size/count:0};
}
