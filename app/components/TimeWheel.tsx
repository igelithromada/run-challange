"use client";
import {useLayoutEffect,useEffect,useRef} from "react";
type Props={label:string;count:number;value:number;onChange:(value:number)=>void};
// Must match the CSS time-wheel row height and center selection.
const ROW=56;
export default function TimeWheel({label,count,value,onChange}:Props){
  const ref=useRef<HTMLDivElement>(null);
  const clamp=(n:number)=>Math.max(0,Math.min(count-1,n));
  useLayoutEffect(()=>{
    const el=ref.current;
    if(el&&Math.round(el.scrollTop/ROW)!==value)el.scrollTop=value*ROW;
  },[value]);
  // A native dialog is hidden until its parent calls showModal in an effect.
  // Initialize once more after that happens, before accepting scroll events.
  const ready=useRef(false);
  const initialValue=useRef(value);
  useEffect(()=>{
    const frame=requestAnimationFrame(()=>{
      if(ref.current)ref.current.scrollTop=initialValue.current*ROW;
      ready.current=true;
    });
    return()=>{cancelAnimationFrame(frame);ready.current=false;};
  },[]);
  const choose=(n:number)=>{
    const selected=clamp(n);
    if(ref.current)ref.current.scrollTop=selected*ROW;
    onChange(selected);
  };
  return <div className="time-wheel">
    <span className="time-wheel-label">{label}</span>
    <div className="time-wheel-frame">
      <div className="time-wheel-selection" aria-hidden="true"/>
      <div className="time-wheel-scroll" ref={ref} role="spinbutton" tabIndex={0} aria-label={label} aria-valuemin={0} aria-valuemax={count-1} aria-valuenow={value} aria-valuetext={String(value).padStart(2,"0")}
        onScroll={event=>{if(!ready.current)return;const selected=clamp(Math.round(event.currentTarget.scrollTop/ROW));if(selected!==value)onChange(selected);}}
        onKeyDown={event=>{
          const next=event.key==="ArrowUp"?value+1:event.key==="ArrowDown"?value-1:event.key==="PageUp"?value+5:event.key==="PageDown"?value-5:event.key==="Home"?0:event.key==="End"?count-1:null;
          if(next!==null){event.preventDefault();choose(next);}
        }}>
        {Array.from({length:count},(_,i)=><div className="time-wheel-option" key={i} data-selected={i===value} aria-hidden="true" onClick={()=>choose(i)}>{String(i).padStart(2,"0")}</div>)}
      </div>
    </div>
  </div>;
}
