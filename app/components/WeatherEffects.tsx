"use client";
import {useEffect,useState,type CSSProperties} from "react";
export const WEATHER_EFFECT_KEY="dolni-lhota-weather-effects-v1";
export const WEATHER_EFFECT_EVENT="dolni-lhota:weather-effects";
export function readWeatherEffects(){try{return localStorage.getItem(WEATHER_EFFECT_KEY)!=="false";}catch{return true;}}
export function saveWeatherEffects(enabled:boolean){try{localStorage.setItem(WEATHER_EFFECT_KEY,String(enabled));}catch{}window.dispatchEvent(new CustomEvent(WEATHER_EFFECT_EVENT,{detail:enabled}));}
export default function WeatherEffects(){
 const [kind,setKind]=useState("");
 useEffect(()=>{
  const root=document.documentElement, media=window.matchMedia("(prefers-reduced-motion: reduce)");
  let enabled=readWeatherEffects();
  function sync(){const weather=root.dataset.weather||"";setKind(enabled&&!media.matches&&document.visibilityState==="visible"&&root.dataset.appearance==="weather"?weather:"");}
  function preference(e:Event){enabled=(e as CustomEvent<boolean>).detail;sync();}
  function storage(e:StorageEvent){if(e.key===WEATHER_EFFECT_KEY){enabled=readWeatherEffects();sync();}}
  const observer=new MutationObserver(sync);observer.observe(root,{attributes:true,attributeFilter:["data-appearance","data-weather"]});
  media.addEventListener("change",sync);document.addEventListener("visibilitychange",sync);window.addEventListener(WEATHER_EFFECT_EVENT,preference);window.addEventListener("storage",storage);sync();
  return()=>{observer.disconnect();media.removeEventListener("change",sync);document.removeEventListener("visibilitychange",sync);window.removeEventListener(WEATHER_EFFECT_EVENT,preference);window.removeEventListener("storage",storage);};
 },[]);
 if(!kind)return null;
 const snow=kind.startsWith("snow"),rain=kind.startsWith("rain")||kind==="storm",stars=kind==="night"||kind==="partly-night",cloud=kind.startsWith("cloudy")||kind.startsWith("partly")||kind==="fog",sun=kind==="clear"||kind==="partly";
 const count=snow?18:rain?22:stars?14:0;
 return <div className="weather-effects" data-effect={kind} aria-hidden="true">
 {sun&&<span className="weather-effect-glow"/>}
 {cloud&&[0,1,2].map(i=><span key={"cloud"+i} className="weather-effect-cloud" style={{"--i":i} as CSSProperties}/>)}
 {kind==="storm"&&<span className="weather-effect-storm"/>}
 {Array.from({length:count},(_,i)=><span key={kind+i} className={"weather-particle "+(snow?"snow":rain?"rain":"star")} style={{"--x":((i*37+11)%100)+"%","--y":((i*29+17)%100)+"%","--duration":(snow?12+i%7:rain?2.8+(i%5)*.4:5+i%5)+"s","--delay":-(i*1.73)+"s","--size":(2+i%3)+"px","--drift":(i%2===0?18:-22)+"px"} as CSSProperties}/>)}
 </div>;
}
