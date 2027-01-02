/** Transport errors keep the local activity queued; validation/permission
 * errors require a user retry rather than an endless upload loop. */
export class ActivityRequestError extends Error {
  constructor(message:string,public readonly status:number){super(message);this.name="ActivityRequestError";}
}
export function isRetryableActivityError(error:unknown):boolean{
  if(error instanceof TypeError)return true;
  if(!error||typeof error!=="object")return false;
  const e=error as {name?:unknown;status?:unknown;code?:unknown};
  if(e.name==="AbortError"||e.name==="TimeoutError")return true;
  if(typeof e.status==="number"&&(e.status===408||e.status===425||e.status===429||e.status>=500))return true;
  return typeof e.code==="string"&&/(?:network-request-failed|unavailable|deadline-exceeded|resource-exhausted|internal-error)$/.test(e.code);
}
export function activityRetryDelay(attempt:number){
  return Math.min(5*60*1000,15000*2**Math.max(0,Math.min(5,attempt-1)));
}
