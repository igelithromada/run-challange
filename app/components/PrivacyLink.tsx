import { ShieldCheck, ChevronRight, FileText } from "lucide-react";
export default function PrivacyLink({auth=false}:{auth?:boolean}){
 return <a className={auth?"privacy-auth-link":"privacy-section-link"} href="/privacy" {...(auth?{target:"_blank",rel:"noopener noreferrer"}:{})}><ShieldCheck size={19} aria-hidden="true"/><span>Ochrana osobních údajů</span>{!auth&&<ChevronRight size={18} aria-hidden="true"/>}</a>;
}

export function TermsLink(){return <a className="privacy-section-link" href="/terms"><FileText size={19} aria-hidden="true"/><span>Podmínky používání</span><ChevronRight size={18} aria-hidden="true"/></a>;}
