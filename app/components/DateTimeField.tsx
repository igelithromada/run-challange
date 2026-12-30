"use client";
import {useState} from "react";
import {createPortal} from "react-dom";
import {CalendarDays,Clock3,ChevronLeft,ChevronRight,ChevronsLeft,ChevronsRight,X,Check,AlertCircle} from "lucide-react";
import OverlayDialog from "./OverlayDialog";
import {MonthYearChooser,MonthYearTrigger} from "./MonthYearChooser";
import {selectableMonth} from "../lib/monthSelection";
import TimeWheel from "./TimeWheel";
import {calendarMonthWeeks,localDateKey,WEEKDAYS} from "../lib/calendarDates";
import {allowedPickerDay,initialPickerValue,pickerLabel,pickerError,type PickerType} from "../lib/dateTimePicker";

type Props={type:PickerType;label:string;value:string;onChange:(value:string)=>void;min?:string;max?:string;disabled?:boolean;clearable?:boolean;hourly?:boolean;className?:string;fieldKey?:string;minMessage?:string;maxMessage?:string};
const pad=(n:number)=>String(n).padStart(2,"0");
export default function DateTimeField({type,label,value,onChange,min,max,disabled,clearable,hourly,className="",fieldKey,minMessage,maxMessage}:Props) {
  const [open,setOpen]=useState(false);
  const [choosingMonth,setChoosingMonth]=useState(false);
  const [day,setDay]=useState("");
  const [hour,setHour]=useState("00");
  const [minute,setMinute]=useState("00");
  const [month,setMonth]=useState(()=>new Date());
  const hasDate=type!=="time",hasTime=type!=="date";
  const close=()=>setOpen(false);
  function show(){
    const initial=initialPickerValue(value,type,min,max);
    const date=hasDate?initial.slice(0,10):localDateKey(new Date());
    const time=hasTime?(hasDate?initial.slice(11):initial):"00:00";
    setDay(date);setHour(time.slice(0,2));setMinute(hourly?"00":time.slice(3,5));
    setMonth(new Date(date+"T12:00:00"));setChoosingMonth(false);setOpen(true);
  }
  const time=hour.padStart(2,"0")+":"+minute.padStart(2,"0");
  const next=type==="time"?time:type==="date"?day:day+"T"+time;
  const error=pickerError(next,type,min,max,{min:minMessage,max:maxMessage}) || (hourly&&minute!=="00"?"Vyber celou hodinu.":"");
  const valid=!error;
  const timeInvalid=hasTime&&!valid;
  const today=localDateKey(new Date());
  const Icon=type==="time"?Clock3:CalendarDays;
  function canMove(delta:number) {
    const target=new Date(month.getFullYear(),month.getMonth()+delta,1,12);
    return selectableMonth(target.getFullYear(),target.getMonth(),min,max);
  }
  function move(delta:number){if(canMove(delta))setMonth(new Date(month.getFullYear(),month.getMonth()+delta,1,12));}
  function chooseDay(date:string){
    setDay(date);
    if(!hasTime)return;
    const candidate=date+"T"+time;
    const bounded=initialPickerValue(candidate,type,min,max);
    if(bounded.slice(0,10)===date&&bounded!==candidate){setHour(bounded.slice(11,13));setMinute(bounded.slice(14,16));}
  }
  return <>
    <button type="button" className={"app-date-time-field "+className} data-date-time-field={fieldKey||type} data-empty={!value}
      aria-label={label+": "+pickerLabel(value,type)} aria-haspopup="dialog" aria-expanded={open} disabled={disabled}
      onClick={show}><Icon size={17} aria-hidden="true"/><span>{pickerLabel(value,type)}</span></button>
    {open&&createPortal(<OverlayDialog label={label} className="app-date-time-dialog" onDismiss={close}>
      <div className="picker-heading"><h2><Icon size={21} aria-hidden="true"/>{label}</h2><button type="button" aria-label="Zavřít výběr" className="picker-icon" onClick={close}><X size={20}/></button></div>
      <div className="picker-body">
      {hasDate&&(choosingMonth?<MonthYearChooser month={month} min={min} max={max} onSelect={value=>{setMonth(value);setChoosingMonth(false);}}/>:<div className="picker-calendar">
        <div className="picker-month-nav">
          <button type="button" className="picker-icon" aria-label="Předchozí rok" disabled={!canMove(-12)} onClick={()=>move(-12)}><ChevronsLeft size={17}/></button>
          <button type="button" className="picker-icon" aria-label="Předchozí měsíc" disabled={!canMove(-1)} onClick={()=>move(-1)}><ChevronLeft size={20}/></button>
          <MonthYearTrigger month={month} onClick={()=>setChoosingMonth(true)} expanded={choosingMonth}/>
          <button type="button" className="picker-icon" aria-label="Další měsíc" disabled={!canMove(1)} onClick={()=>move(1)}><ChevronRight size={20}/></button>
          <button type="button" className="picker-icon" aria-label="Další rok" disabled={!canMove(12)} onClick={()=>move(12)}><ChevronsRight size={17}/></button>
        </div>
        <div className="picker-days">
          {WEEKDAYS.map(d=><span className="picker-weekday" key={d}>{d}</span>)}
          {calendarMonthWeeks(month).flat().map(date=>{
            const key=localDateKey(date),outside=date.getMonth()!==month.getMonth();
            return <button type="button" className="picker-day" key={key} disabled={outside||!allowedPickerDay(key,min,max)}
              aria-label={date.toLocaleDateString("cs-CZ",{weekday:"long",day:"numeric",month:"long",year:"numeric"})}
              aria-pressed={key===day&&!outside} aria-current={key===today&&!outside?"date":undefined}
              onClick={()=>chooseDay(key)}><span>{date.getDate()}</span>{key===day&&!outside&&<Check size={12} aria-hidden="true"/>}</button>;
          })}
        </div>
      </div>)}
      {hasTime&&!choosingMonth&&<div className="picker-time picker-wheel-time" data-invalid={timeInvalid}>
        <TimeWheel label="Hodiny" count={24} value={Number(hour)} onChange={value=>setHour(pad(value))}/>
        {!hourly&&<><span className="picker-time-colon" aria-hidden="true">:</span><TimeWheel label="Minuty" count={60} value={Number(minute)} onChange={value=>setMinute(pad(value))}/></>}
        {hourly&&<span className="picker-hourly-minutes" aria-hidden="true">: 00</span>}
      </div>}
      {!choosingMonth&&<p className="picker-summary" data-invalid={!valid} role="status">{valid?pickerLabel(next,type):<><AlertCircle size={16} aria-hidden="true"/><span>{error}</span></>}</p>}
      </div>
      <div className="picker-actions">
        {!choosingMonth&&clearable&&<button type="button" className="picker-clear" onClick={()=>{onChange("");close();}}>Vymazat</button>}
        <button type="button" className="run-secondary-button" onClick={close}>Zrušit</button>
        {choosingMonth?<button type="button" className="run-secondary-button" onClick={()=>setChoosingMonth(false)}>Zpět na dny</button>:<button type="button" className="run-primary-button" disabled={!valid||disabled} onClick={()=>{if(valid&&!disabled){onChange(next);close();}}}>Potvrdit</button>}
      </div>
    </OverlayDialog>,document.body)}
  </>;
}
