import type {WeatherResponse} from "./weather";

// Public forecast only: no user or GPS position is stored here.
const TTL=5*60_000;
let cached:{value:WeatherResponse;until:number}|undefined;
let pending:Promise<WeatherResponse>|undefined;
let generation=0;

function abortError(){return new DOMException("Požadavek byl zrušen.","AbortError");}
function forCaller(p:Promise<WeatherResponse>,signal?:AbortSignal):Promise<WeatherResponse>{
 if(!signal)return p;
 if(signal.aborted)return Promise.reject(abortError());
 return new Promise((resolve,reject)=>{
  const abort=()=>reject(abortError());
  signal.addEventListener("abort",abort,{once:true});
  p.then(resolve,reject).finally(()=>signal.removeEventListener("abort",abort));
 });
}
/** Share one request across recommendation, theme, effects and village forecast. */
export function fetchVillageWeather(signal?:AbortSignal,force=false):Promise<WeatherResponse>{
 if(signal?.aborted)return Promise.reject(abortError());
 if(!force){
  if(pending)return forCaller(pending,signal);
  if(cached&&cached.until>Date.now())return forCaller(Promise.resolve(cached.value),signal);
 }
 const version=++generation;
 if(force)cached=undefined;
 const controller=new AbortController();
 const timeout=setTimeout(()=>controller.abort(),12000);
 const url=force?"/api/weather?refresh=1&request="+Date.now():"/api/weather";
 const work=(async()=>{
  try{
   const response=await fetch(url,{cache:force?"no-store":"no-cache",signal:controller.signal});
   const result:WeatherResponse=await response.json();
   if(!response.ok||result.error||!result.current)throw Error(result.error||"Počasí se nepodařilo načíst.");
   if(version===generation)cached={value:result,until:Date.now()+TTL};
   return result;
  }finally{clearTimeout(timeout);if(version===generation)pending=undefined;}
 })();
 pending=work;
 return forCaller(work,signal);
}
