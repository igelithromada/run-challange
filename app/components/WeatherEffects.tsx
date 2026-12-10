"use client";
import {useEffect,useState,type CSSProperties} from "react";
import {appearanceHour,weatherPalette} from "../lib/appearance";
import type {WeatherResponse} from "../lib/weather";
export const WEATHER_EFFECT_KEY="dolni-lhota-weather-effects-v1";
export const WEATHER_EFFECT_EVENT="dolni-lhota:weather-effects";
export function readWeatherEffects(){try{return localStorage.getItem(WEATHER_EFFECT_KEY)!=="false";}catch{return true;}}
export function saveWeatherEffects(enabled:boolean){try{localStorage.setItem(WEATHER_EFFECT_KEY,String(enabled));}catch{}window.dispatchEvent(new CustomEvent(WEATHER_EFFECT_EVENT,{detail:enabled}));}
export const WEATHER_LAYER_KEY="dolni-lhota-weather-layer-v1";
export const WEATHER_LAYER_EVENT="dolni-lhota:weather-layer";
export type WeatherLayer="background"|"foreground";
export function readWeatherLayer():WeatherLayer{try{return localStorage.getItem(WEATHER_LAYER_KEY)==="foreground"?"foreground":"background";}catch{return "background";}}
export function saveWeatherLayer(layer:WeatherLayer){try{localStorage.setItem(WEATHER_LAYER_KEY,layer);}catch{}window.dispatchEvent(new CustomEvent(WEATHER_LAYER_EVENT,{detail:layer}));}
export default function WeatherEffects(){
 const [layer,setLayer]=useState<WeatherLayer>("background");
 useEffect(()=>{
  const sync=()=>setLayer(readWeatherLayer());
  sync();
  window.addEventListener(WEATHER_LAYER_EVENT,sync);
  window.addEventListener("storage",sync);
  return()=>{window.removeEventListener(WEATHER_LAYER_EVENT,sync);window.removeEventListener("storage",sync);};
 },[]);
 const [kind,setKind]=useState("");
 useEffect(()=>{
  const root=document.documentElement, media=window.matchMedia("(prefers-reduced-motion: reduce)");
  let enabled=readWeatherEffects();
  let lastKind="", lastCheck=0, lastObservation=0, controller:AbortController|undefined;
  function sync(){
    const active=enabled&&!media.matches&&document.visibilityState==="visible";
    if(!active){controller?.abort();controller=undefined;setKind("");return;}
    const weather=root.dataset.appearance==="weather"?root.dataset.weather:"";
    if(weather){lastKind=weather;lastObservation=Date.now();setKind(weather);return;}
    setKind(Date.now()-lastObservation<60*60_000?lastKind:"");
    if(controller||!navigator.onLine||Date.now()-lastCheck<15*60_000)return;
    const request=new AbortController();controller=request;lastCheck=Date.now();
    const timeout=window.setTimeout(()=>request.abort(),12000);
    void (async()=>{
      try{
        const response=await fetch("/api/weather",{cache:"no-cache",signal:request.signal});
        if(!response.ok) return;
        const result:WeatherResponse=await response.json();
        if(request.signal.aborted||controller!==request)return;
        const age=Date.now()-Date.parse(result.observedAt||result.fetchedAt||"");
        const palette=result.current&&!result.error&&Number.isFinite(age)&&age>=-5*60_000&&age<60*60_000&&weatherPalette(result.current,appearanceHour(new Date()));
        if(palette){lastKind=palette;lastObservation=Date.parse(result.observedAt||result.fetchedAt||"");setKind(palette);}
      }catch{}finally{window.clearTimeout(timeout);if(controller===request)controller=undefined;}
    })();
  }
  function preference(e:Event){enabled=(e as CustomEvent<boolean>).detail;sync();}
  function storage(e:StorageEvent){if(e.key===WEATHER_EFFECT_KEY){enabled=readWeatherEffects();sync();}}
  const observer=new MutationObserver(sync);observer.observe(root,{attributes:true,attributeFilter:["data-appearance","data-weather"]});
  media.addEventListener("change",sync);document.addEventListener("visibilitychange",sync);window.addEventListener(WEATHER_EFFECT_EVENT,preference);window.addEventListener("storage",storage);window.addEventListener("online",sync);const interval=window.setInterval(sync,60_000);sync();
  return()=>{controller?.abort();window.clearInterval(interval);observer.disconnect();media.removeEventListener("change",sync);document.removeEventListener("visibilitychange",sync);window.removeEventListener(WEATHER_EFFECT_EVENT,preference);window.removeEventListener("storage",storage);window.removeEventListener("online",sync);};
 },[]);
 if(!kind)return null;
 const snow=kind.startsWith("snow"),rain=kind.startsWith("rain")||kind==="storm",stars=kind==="night"||kind==="partly-night",cloud=kind.startsWith("cloudy")||kind.startsWith("partly")||kind==="fog",sun=kind==="clear"||kind==="partly";
 const count=snow?18:rain?22:stars?14:0;
 return <div className="weather-effects" data-effect={kind} data-layer={layer} aria-hidden="true">
 {sun&&<span className="weather-effect-glow"/>}
 {cloud&&[0,1,2].map(i=><span key={"cloud"+i} className="weather-effect-cloud" style={{"--i":i} as CSSProperties}/>)}
 {kind==="storm"&&<span className="weather-effect-storm"/>}
 {Array.from({length:count},(_,i)=><span key={kind+i} className={"weather-particle "+(snow?"snow":rain?"rain":"star")} style={{"--x":((i*37+11)%100)+"%","--y":((i*29+17)%100)+"%","--duration":(snow?12+i%7:rain?2.8+(i%5)*.4:5+i%5)+"s","--delay":-(i*1.73)+"s","--size":(2+i%3)+"px","--drift":(i%2===0?18:-22)+"px"} as CSSProperties}/>)}
 </div>;
}
