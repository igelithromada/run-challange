import { analyzeGpx, type GpxAnalysis } from "./gpx";

const MAX_ENTRIES=6;
const MAX_CACHED_POINTS=30000;
const TTL=5*60*1000;
const entries=new Map<string,{promise:Promise<GpxAnalysis>;expires:number;points:number}>();

/** Sharing a pending fetch/parse lets the preview and fullscreen detail reuse
 * the same GPX. A failed or very large route is never retained indefinitely. */
export function loadGpxRoute(url:string):Promise<GpxAnalysis>{
  const now=Date.now();
  for(const [key,entry] of entries)if(entry.expires<=now)entries.delete(key);
  const existing=entries.get(url);
  if(existing){entries.delete(url);entries.set(url,existing);return existing.promise;}
  const controller=new AbortController();
  const timeout=setTimeout(()=>controller.abort(),12000);
  const entry={promise:Promise.resolve(null as unknown as GpxAnalysis),expires:now+TTL,points:0};
  entry.promise=(async()=>{
    try{
      const response=await fetch("/api/routes/gpx?url="+encodeURIComponent(url),{signal:controller.signal});
      if(!response.ok)throw new Error("GPX se nepodařilo načíst.");
      const analysis=analyzeGpx(await response.text());
      if(!analysis)throw new Error("GPX neobsahuje platnou trasu.");
      entry.points=analysis.summary.pointCount;
      if(entries.get(url)===entry){
        if(entry.points>MAX_CACHED_POINTS)entries.delete(url);
        else{
          let total=Array.from(entries.values()).reduce((sum,item)=>sum+item.points,0);
          for(const [key,item] of entries){
            if(total<=MAX_CACHED_POINTS)break;
            if(key!==url&&item.points){entries.delete(key);total-=item.points;}
          }
        }
      }
      return analysis;
    }catch(error){if(entries.get(url)===entry)entries.delete(url);throw error;}
    finally{clearTimeout(timeout);}
  })();
  entries.set(url,entry);
  while(entries.size>MAX_ENTRIES){const key=entries.keys().next().value;if(key===undefined)break;entries.delete(key);}
  return entry.promise;
}
