/** Browser GPS warm-up only; never records an activity. */
export type GpsPreviewStatus="checking"|"ready"|"off"|"permission"|"uncertain";
export type GpsPreviewResult={position:GeolocationPosition}|{code:number};
const options:PositionOptions={enableHighAccuracy:true,maximumAge:0,timeout:15000};
/** Call from the confirmation button's user gesture, before rendering the GPS card. */
export function requestGpsPreview(geo:Geolocation|undefined):Promise<GpsPreviewResult>{
 return new Promise(resolve=>{
  if(!geo){resolve({code:2});return;}
  try{geo.getCurrentPosition(position=>resolve({position}),err=>resolve({code:err.code}),options);}
  catch{resolve({code:2});}
 });
}

type PreviewOptions={
 geo:Geolocation|undefined;
 queryPermission:()=>Promise<PermissionState|undefined>;
 isVisible:()=>boolean;
 onStatus:(status:GpsPreviewStatus,accuracy:number|null)=>void;
 goodAccuracy:number;
 initialProbe?:Promise<GpsPreviewResult>;
 now?:()=>number;
};

/**
 * The Permissions API can report denied when Android's location switch is off.
 * Never latch that result: re-read permission even if the earlier watch ended.
 * Only automatically re-request positions if permission is granted, permission
 * changed since the preceding rejection, or a request has not yet been made.
 */
export function createGpsPreview(opts:PreviewOptions){
 const now=opts.now??Date.now;
 let disposed=false,refreshing=false,epoch=0,watchEpoch=0;
 let watchId:number|null=null,initial=opts.initialProbe;
 let lastPermission:PermissionState|undefined,permissionKnown=false;
 let attempted=false,failed=false,lastErrorCode=0,retryAt=0,lastFixAt=0,lastPollAt=0,polling=false;
 const visible=()=>!disposed&&opts.isVisible();
 const stopWatch=()=>{
  watchEpoch++;polling=false;lastFixAt=0;lastPollAt=0;
  if(watchId!==null){opts.geo?.clearWatch(watchId);watchId=null;}
 };
 const publish=(status:GpsPreviewStatus,accuracy:number|null=null)=>{
  if(visible())opts.onStatus(status,accuracy);
 };
 const accept=(position:GeolocationPosition)=>{
  const accuracy=position.coords.accuracy,age=now()-position.timestamp;
  if(!Number.isFinite(accuracy)||accuracy<=0||age>10000||age< -1000)return;
  failed=false;lastErrorCode=0;retryAt=0;lastFixAt=now();
  publish(accuracy<=opts.goodAccuracy?"ready":"uncertain",Math.round(accuracy));
 };
 const reject=(code:number)=>{
  failed=true;lastErrorCode=code;
  retryAt=now()+5000;
  if(code===1||code===2){stopWatch();publish(code===1?"permission":"off");}
  else publish("uncertain");
 };
 const refresh=async()=>{
  if(!visible()||refreshing)return;
  if(!opts.geo){publish("off");return;}
  refreshing=true;
  const token=epoch,valid=()=>visible()&&token===epoch;
  try{
   // A user-triggered request may still be awaiting the OS permission dialog.
   // Do not open a second request while it is outstanding.
   if(initial){
    const result=await initial;
    if(!valid())return;
    initial=undefined;attempted=true;
    if("position" in result)accept(result.position);
    else reject(result.code);
   }
   let permission:PermissionState|undefined;
   try{permission=await opts.queryPermission();}catch{/* Permissions API is optional. */}
   if(!valid())return;
   const changed=permissionKnown&&permission!==lastPermission;
   lastPermission=permission;permissionKnown=true;
   // A denied result is not permanent: keep querying on each refresh. If the
   // user enables location in Android, Chrome can return granted without any
   // focus/visibility/permission change event being delivered to the page.
   if(permission==="denied"){stopWatch();failed=true;lastErrorCode=1;attempted=true;publish("permission");return;}
   if(changed){retryAt=0;if(permission==="granted"){failed=false;}}
   if(watchId===null){
    if(now()<retryAt)return;
    // Do not repeatedly pop a permission dialog after the user denied it.
    // The explicit Start action remains available as a fresh user gesture.
    if(attempted&&failed&&!changed&&permission!=="granted"&&(permission==="prompt"||lastErrorCode===1))return;
    attempted=true;
    if(lastFixAt===0)publish("checking");
    const id=++watchEpoch;
    const validWatch=()=>visible()&&id===watchEpoch;
    try{
     watchId=opts.geo.watchPosition(pos=>{if(validWatch())accept(pos);},err=>{if(validWatch())reject(err.code);},options);
    }catch{reject(2);}
    return;
   }
   // Watch callbacks can stop when the phone is stationary or the provider
   // changes. Request a fresh fix periodically and restart a failed watch.
   if(polling||now()-lastFixAt<4000||now()-lastPollAt<5000||now()<retryAt)return;
   polling=true;lastPollAt=now();
   const id=watchEpoch;
   const result=await requestGpsPreview(opts.geo);
   if(!valid()||id!==watchEpoch)return;
   polling=false;
   if("position" in result)accept(result.position);
   else reject(result.code);
  }finally{if(token===epoch)refreshing=false;}
 };
 const suspend=()=>{epoch++;refreshing=false;stopWatch();};
 return {refresh,suspend,dispose:()=>{disposed=true;suspend();}};
}
