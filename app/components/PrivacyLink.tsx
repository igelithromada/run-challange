import Link from "next/link";
import { ShieldCheck, ChevronRight, FileText } from "lucide-react";
import { legalHref, type LegalOrigin } from "../lib/legalNavigation";

export default function PrivacyLink({auth=false,from}:{auth?:boolean;from?:LegalOrigin}){
 const href=legalHref("privacy",from??(auth?"login":undefined));
 const content=<><ShieldCheck size={20} aria-hidden="true"/><span>Ochrana osobních údajů</span>{!auth&&<ChevronRight size={18} aria-hidden="true"/>}</>;
 return auth?<a className="privacy-auth-link" href={href} target="_blank" rel="noopener noreferrer">{content}</a>:<Link className="privacy-section-link" href={href}>{content}</Link>;
}
export function TermsLink({from}:{from?:LegalOrigin}={}){return <Link className="privacy-section-link" href={legalHref("terms",from)}><FileText size={20} aria-hidden="true"/><span>Podmínky používání</span><ChevronRight size={18} aria-hidden="true"/></Link>;}
