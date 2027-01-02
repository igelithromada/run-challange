/** High-accuracy GPS receiver warm-up; never records an activity. */
export type GpsPreviewStatus="checking"|"ready"|"off"|"permission"|"uncertain";
type Snapshot={status:GpsPreviewStatus;accuracy:number|null};
type PreviewOptions={
 geo:Geolocation|undefined;
 queryPermission:()=>Promise<PermissionState|undefined>;
 isVisible:()=>boolean;
 onStatus?:(status:GpsPreviewStatus,accuracy:number|null)=>void;
 goodAccuracy:number;
 now?:()=>number;
};
const WATCH_OPTIONS:PositionOptions={enableHighAccuracy:true,maximumAge:0,timeout:20000};
const FIX_OPTIONS:PositionOptions={enableHighAccuracy:true,maximumAge:0,timeout:4000};
export const GPS_PREVIEW_PULSE_MS=2000;

/** Synchronously starts the same high-accuracy watch used by active recording.
 * A short fresh-position request every two seconds supplements sparse watch
 * updates. Neither request depends on completing the other. */
export function createGpsPreview(opts:PreviewOptions){
 const now=opts.now??Date.now;
 let disposed=false,refreshing=false,epoch=0,watchEpoch=0;
 let watchId:number|null=null,permissionKnown=false,lastPermission:PermissionState|undefined;
 let attempted=false,failed=false,lastErrorCode=0,retryAt=0,polling=false;
 let lastPollAt=-Infinity,latest:Snapshot={status:"checking",accuracy:null};
 let samples:GeolocationPosition[]=[];
 const listeners=new Set<(status:GpsPreviewStatus,accuracy:number|null)=>void>();
 if(opts.onStatus)listeners.add(opts.onStatus);
 const visible=()=>!disposed&&opts.isVisible();
 const stopWatch=()=>{
  watchEpoch++;polling=false;lastPollAt=-Infinity;samples=[];
  if(watchId!==null){opts.geo?.clearWatch(watchId);watchId=null;}
 };
 const publish=(status:GpsPreviewStatus,accuracy:number|null=null)=>{
  if(!visible())return;
  latest={status,accuracy};
  for(const listener of listeners)listener(status,accuracy);
 };
 const accept=(position:GeolocationPosition)=>{
  const {accuracy,latitude,longitude}=position.coords,age=now()-position.timestamp;
  if(!Number.isFinite(accuracy)||accuracy<=0||!Number.isFinite(latitude)||Math.abs(latitude)>90||!Number.isFinite(longitude)||Math.abs(longitude)>180||age>10000||age< -1000)return;
  // Do not let a delayed single-position response overwrite a newer watch fix.
  if(samples.length&&position.timestamp<=samples[samples.length-1].timestamp)return;
  samples=[...samples.filter(p=>now()-p.timestamp<=6000),position].slice(-4);
  failed=false;lastErrorCode=0;retryAt=0;
  publish(accuracy<=opts.goodAccuracy?"ready":"uncertain",Math.round(accuracy));
 };
 const reject=(code:number)=>{
  if(code===3){if(!samples.length)publish("uncertain");return;}
  failed=true;lastErrorCode=code;retryAt=now()+5000;
  stopWatch();publish(code===1?"permission":"off");
 };
 const startWatch=()=>{
  if(!visible()||watchId!==null)return;
  if(!opts.geo){publish("off");return;}
  attempted=true;
  if(!failed)publish("checking");
  const id=++watchEpoch;
  const validWatch=()=>visible()&&id===watchEpoch;
  try{
   watchId=opts.geo.watchPosition(pos=>{if(validWatch())accept(pos);},err=>{if(validWatch())reject(err.code);},WATCH_OPTIONS);
  }catch{reject(2);}
 };
 // Called directly from the user's "Measure with GPS" click, not after a
 // one-shot promise or a dynamically imported component has finished loading.
 const begin=()=>{if(!attempted)startWatch();};
 const pulse=()=>{
  if(!opts.geo||watchId===null||polling||now()-lastPollAt<GPS_PREVIEW_PULSE_MS)return;
  // Avoid a duplicate permission prompt while the first watch is still asking
  // for permission. Once a fix arrives, unknown Permissions API is fine too.
  if(lastPermission!=="granted"&&!samples.length)return;
  polling=true;lastPollAt=now();
  const id=watchEpoch,valid=()=>visible()&&id===watchEpoch;
  const finish=()=>{if(id===watchEpoch)polling=false;};
  try{
   opts.geo.getCurrentPosition(pos=>{finish();if(valid())accept(pos);},()=>{finish();},FIX_OPTIONS);
  }catch{finish();}
 };
 const refresh=async()=>{
  if(!visible()||refreshing)return;
  if(!opts.geo){publish("off");return;}
  // Start without waiting for the asynchronous Permissions API.
  begin();
  refreshing=true;
  const token=epoch,valid=()=>visible()&&token===epoch;
  try{
   let permission:PermissionState|undefined;
   try{permission=await opts.queryPermission();}catch{/* Optional permission API. */}
   if(!valid())return;
   const changed=permissionKnown&&permission!==lastPermission;
   lastPermission=permission;permissionKnown=true;
   // Android may report denied while the location switch is off. Re-read it
   // every pulse; don't treat the first error as a permanent lockout.
   if(permission==="denied"){
    // The initial watch is the real user-initiated OS request. Don't cancel
    // it merely because the permission snapshot is still denied.
    samples=[];failed=true;lastErrorCode=1;publish("permission");return;
   }
   if(changed){retryAt=0;if(permission==="granted"){if(failed&&watchId!==null)stopWatch();failed=false;}}
   if(watchId===null){
    if(now()<retryAt)return;
    if(attempted&&failed&&!changed&&permission!=="granted"&&(permission==="prompt"||lastErrorCode===1))return;
    startWatch();
   }
   pulse();
  }finally{if(token===epoch)refreshing=false;}
 };
 const suspend=()=>{epoch++;refreshing=false;stopWatch();latest={status:"checking",accuracy:null};};
 return {
  begin,refresh,suspend,
  get disposed(){return disposed;},
  // Recent fixes may seed the start gate, but never start it: callers use at
  // most two and must require a new real fix after the Start click.
  recent:()=>samples.filter(p=>now()-p.timestamp<=6000&&now()-p.timestamp>=-1000).slice(-2),
  subscribe(listener:(status:GpsPreviewStatus,accuracy:number|null)=>void){
   listeners.add(listener);listener(latest.status,latest.accuracy);
   return ()=>{listeners.delete(listener);};
  },
  dispose:()=>{disposed=true;suspend();listeners.clear();},
 };
}
export type GpsPreviewSession=ReturnType<typeof createGpsPreview>;

export function createBrowserGpsPreview(goodAccuracy:number){
 return createGpsPreview({
  geo:navigator.geolocation,
  queryPermission:async()=>(await navigator.permissions?.query({name:"geolocation"}))?.state,
  isVisible:()=>document.visibilityState!=="hidden",
  goodAccuracy,
 });
}
