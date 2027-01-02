"use client";
import {useState} from "react";
import {createPortal} from "react-dom";
import {CalendarDays,ChevronDown,ChevronLeft,ChevronRight,X} from "lucide-react";
import OverlayDialog from "./OverlayDialog";
import {MONTH_NAMES,selectableMonth,selectableYear,yearPageStart} from "../lib/monthSelection";

type Bounds={min?:string;max?:string};
type Props=Bounds&{month:Date;onSelect:(month:Date)=>void};

export function MonthYearTrigger({month,onClick,disabled,expanded=false}:{month:Date;onClick:()=>void;disabled?:boolean;expanded?:boolean}){
  const label=month.toLocaleDateString("cs-CZ",{month:"long",year:"numeric"});
  return <button type="button" className="calendar-month-trigger" aria-label={"Vybrat měsíc: "+label} aria-expanded={expanded} disabled={disabled} onClick={onClick}><span>{label}</span><ChevronDown size={16} aria-hidden="true"/></button>;
}

export function MonthYearChooser({month,onSelect,min,max}:Props){
  const [year,setYear]=useState(month.getFullYear());
  const [years,setYears]=useState(false);
  const [page,setPage]=useState(()=>yearPageStart(month.getFullYear()));
  const availableYear=(candidate:number)=>selectableYear(candidate,min,max);
  const availablePage=(start:number)=>Array.from({length:12},(_,i)=>start+i).some(availableYear);
  const previous=years?availablePage(page-12):availableYear(year-1);
  const following=years?availablePage(page+12):availableYear(year+1);
  return <div className="calendar-month-chooser">
    <div className="calendar-chooser-nav">
      <button type="button" className="picker-icon" aria-label={years?"Předchozí období":"Předchozí rok"} disabled={!previous} onClick={()=>years?setPage(page-12):setYear(year-1)}><ChevronLeft size={20}/></button>
      {years?<strong aria-live="polite">{page}–{Math.min(page+11,9999)}</strong>:<button type="button" className="calendar-month-trigger" aria-label={"Vybrat rok: "+year} onClick={()=>{setPage(yearPageStart(year));setYears(true);}}>{year}<ChevronDown size={16} aria-hidden="true"/></button>}
      <button type="button" className="picker-icon" aria-label={years?"Další období":"Další rok"} disabled={!following} onClick={()=>years?setPage(page+12):setYear(year+1)}><ChevronRight size={20}/></button>
    </div>
    <div className="calendar-chooser-grid" role="group" aria-label={years?"Výběr roku":"Výběr měsíce"}>
      {years?Array.from({length:12},(_,i)=>page+i).filter(y=>y<=9999).map(y=><button type="button" key={y} disabled={!availableYear(y)} aria-pressed={year===y} onClick={()=>{setYear(y);setYears(false);}}>{y}</button>):MONTH_NAMES.map((name,i)=><button type="button" key={name} disabled={!selectableMonth(year,i,min,max)} aria-pressed={year===month.getFullYear()&&i===month.getMonth()} onClick={()=>onSelect(new Date(year,i,1,12))}>{name}</button>)}
    </div>
    {years&&<button type="button" className="run-secondary-button calendar-chooser-back" onClick={()=>setYears(false)}>Zpět na měsíce</button>}
  </div>;
}

export default function MonthYearHeading({month,onSelect,min,max,disabled}:Props&{disabled?:boolean}){
  const [open,setOpen]=useState(false);
  const close=()=>setOpen(false);
  return <>
    <MonthYearTrigger month={month} onClick={()=>setOpen(true)} expanded={open} disabled={disabled}/>
    {open&&createPortal(<OverlayDialog label="Výběr měsíce" className="app-date-time-dialog" onDismiss={close}>
      <div className="picker-heading"><h2><CalendarDays size={21} aria-hidden="true"/>Vyber měsíc</h2><button type="button" aria-label="Zavřít výběr" className="picker-icon" onClick={close}><X size={20}/></button></div>
      <div className="picker-body"><MonthYearChooser month={month} min={min} max={max} onSelect={value=>{onSelect(value);close();}}/></div>
      <div className="picker-actions"><button type="button" className="run-secondary-button" onClick={close}>Zrušit</button></div>
    </OverlayDialog>,document.body)}
  </>;
}
