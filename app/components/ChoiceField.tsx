"use client";
import {useState} from "react";
import {createPortal} from "react-dom";
import {Check,ChevronDown,X} from "lucide-react";
import OverlayDialog from "./OverlayDialog";

type Option={value:string;label:string};
export default function ChoiceField({label,value,options,onChange,disabled=false,placeholder="Vybrat"}:{label:string;value:string;options:Option[];onChange:(value:string)=>void;disabled?:boolean;placeholder?:string}){
  const [open,setOpen]=useState(false);
  const close=()=>setOpen(false);
  const selected=options.find(option=>option.value===value);
  return <>
    <button type="button" className="app-choice-field" data-empty={!selected} aria-label={label+": "+(selected?.label||placeholder)} aria-haspopup="dialog" aria-expanded={open} disabled={disabled||!options.length} onClick={()=>setOpen(true)}><span>{selected?.label||placeholder}</span><ChevronDown size={18}/></button>
    {open&&createPortal(<OverlayDialog className="app-choice-dialog app-date-time-dialog" label={label} onDismiss={close}>
      <div className="picker-heading"><h2>{label}</h2><button type="button" className="picker-icon" aria-label="Zavřít výběr" onClick={close}><X size={20}/></button></div>
      <div className="app-choice-options">{options.map(option=><button type="button" key={option.value} aria-pressed={option.value===value} disabled={disabled} onClick={()=>{onChange(option.value);close();}}><span>{option.label}</span>{option.value===value&&<Check size={19} aria-hidden="true"/>}</button>)}</div>
    </OverlayDialog>,document.body)}
  </>;
}
