"use client";
import {useState} from "react";
import {createPortal} from "react-dom";
import {CalendarDays,Clock3,ChevronLeft,ChevronRight,ChevronsLeft,ChevronsRight,X} from "lucide-react";
import OverlayDialog from "./OverlayDialog";
import {calendarMonthWeeks,localDateKey,WEEKDAYS} from "../lib/calendarDates";
import {allowedPickerDay,initialPickerValue,pickerLabel,validPickerValue,type PickerType} from "../lib/dateTimePicker";

type Props={type:PickerType;label:string;value:string;onChange:(value:string)=>void;min?:string;max?:string;disabled?:boolean;clearable?:boolean;hourly?:boolean;className?:string;fieldKey?:string};
const pad=(n:number)=>String(n).padStart(2,"0");
export default function DateTimeField({type,label,value,onChange,min,max,disabled,clearable,hourly,className="",fieldKey}:Props) {
  const [open,setOpen]=useState(false);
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
    setMonth(new Date(date+"T12:00:00"));setOpen(true);
  }
  const time=hour.padStart(2,"0")+":"+minute.padStart(2,"0");
  const next=type==="time"?time:type==="date"?day:day+"T"+time;
  const valid=(!hasTime||(hour.length>0&&minute.length>0))&&validPickerValue(next,type,min,max)&&(!hourly||minute==="00");
  const today=localDateKey(new Date());
  const Icon=type==="time"?Clock3:CalendarDays;
  function canMove(delta:number) {
    const target=new Date(month.getFullYear(),month.getMonth()+delta,1,12);
    const first=localDateKey(target),last=localDateKey(new Date(target.getFullYear(),target.getMonth()+1,0,12));
    return target.getFullYear()>=1900&&target.getFullYear()<=9999&&(!min||last>=min.slice(0,10))&&(!max||first<=max.slice(0,10));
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
    <button type="button" className={"app-date-time-field "+className} data-date-time-field={fieldKey||type}
      aria-label={label+": "+pickerLabel(value,type)} aria-haspopup="dialog" aria-expanded={open} disabled={disabled}
      onClick={show}><Icon size={17} aria-hidden="true"/><span>{pickerLabel(value,type)}</span></button>
    {open&&createPortal(<OverlayDialog label={label} className="app-date-time-dialog" onDismiss={close}>
      <div className="picker-heading"><h2><Icon size={21} aria-hidden="true"/>{label}</h2><button type="button" aria-label="Zavřít výběr" className="picker-icon" onClick={close}><X size={20}/></button></div>
      {hasDate&&<div className="picker-calendar">
        <div className="picker-month-nav">
          <button type="button" className="picker-icon" aria-label="Předchozí rok" disabled={!canMove(-12)} onClick={()=>move(-12)}><ChevronsLeft size={17}/></button>
          <button type="button" className="picker-icon" aria-label="Předchozí měsíc" disabled={!canMove(-1)} onClick={()=>move(-1)}><ChevronLeft size={20}/></button>
          <strong aria-live="polite">{month.toLocaleDateString("cs-CZ",{month:"long",year:"numeric"})}</strong>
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
              onClick={()=>chooseDay(key)}>{date.getDate()}</button>;
          })}
        </div>
      </div>}
      {hasTime&&(hourly?<div className="picker-hours" role="group" aria-label="Vyber hodinu">
        {Array.from({length:24},(_,i)=>pad(i)).map(h=><button type="button" key={h} aria-pressed={hour===h} disabled={!validPickerValue(h+":00","time",min,max)} onClick={()=>{setHour(h);setMinute("00");}}>{h}:00</button>)}
      </div>:<div className="picker-time">
        <Clock3 size={20} aria-hidden="true"/>
        <label><span>Hodiny</span><input type="text" inputMode="numeric" maxLength={2} value={hour} onFocus={e=>e.target.select()} onChange={e=>setHour(e.target.value.replace(/\D/g,"").slice(0,2))} onBlur={()=>{if(hour)setHour(hour.padStart(2,"0"));}}/></label>
        <span aria-hidden="true">:</span>
        <label><span>Minuty</span><input type="text" inputMode="numeric" maxLength={2} value={minute} onFocus={e=>e.target.select()} onChange={e=>setMinute(e.target.value.replace(/\D/g,"").slice(0,2))} onBlur={()=>{if(minute)setMinute(minute.padStart(2,"0"));}}/></label>
      </div>)}
      <p className="picker-summary" role="status">{valid?pickerLabel(next,type):"Vyber platné datum a čas v povoleném rozsahu."}</p>
      <div className="picker-actions">
        {clearable&&<button type="button" className="picker-clear" onClick={()=>{onChange("");close();}}>Vymazat</button>}
        <button type="button" className="run-secondary-button" onClick={close}>Zrušit</button>
        <button type="button" className="run-primary-button" disabled={!valid||disabled} onClick={()=>{if(valid&&!disabled){onChange(next);close();}}}>Potvrdit</button>
      </div>
    </OverlayDialog>,document.body)}
  </>;
}
