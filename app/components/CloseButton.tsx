import { X } from "lucide-react";

type Props={label?:string;onClick:()=>void;disabled?:boolean;autoFocus?:boolean;className?:string};

export default function CloseButton({label="Zavřít",onClick,disabled=false,autoFocus=false,className=""}:Props){
  return <button type="button" className={`ui-icon-button app-close-button ${className}`.trim()} aria-label={label} onClick={onClick} disabled={disabled} autoFocus={autoFocus}>
    <X size={21} aria-hidden="true"/>
  </button>;
}
