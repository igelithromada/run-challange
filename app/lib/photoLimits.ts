export const PHOTO_LIMITS={avatar:{edge:512,bytes:150000},cover:{edge:960,bytes:350000},activity:{edge:1600,bytes:600000,targetBytes:300000}} as const;
export type PhotoKind=keyof typeof PHOTO_LIMITS;
export function photoKind(value:unknown):PhotoKind{return value==="avatar"||value==="cover"?value:"activity";}
export function photoSizeStatus(bytes:number,kinds:PhotoKind[]){
 const limit=Math.min(...(kinds.length?kinds:["activity" as const]).map(k=>PHOTO_LIMITS[k].bytes));
 return {sizeLimit:limit,oversized:Number.isFinite(bytes)&&bytes>limit,sizeKind:kinds.length?"known":"unknown"};
}
