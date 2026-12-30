"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import Link from "next/link";
import {PROJECT_PURPOSE,PROJECT_IDEA,PROJECT_PARTNER_DESCRIPTION} from "../lib/projectStory";
import {Heart,Footprints,Users,Code2,MessageSquare,CheckCircle2,AlertCircle,Smartphone,ChevronRight} from "lucide-react";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import RouteLogo from "../components/RouteLogo";
import ProjectAuthor from "../components/ProjectAuthor";
import FormField from "../components/FormField";
import ChoiceField from "../components/ChoiceField";
import PrivacyLink, {TermsLink} from "../components/PrivacyLink";
import {auth} from "../lib/firebase";
import {FEEDBACK_KINDS,isFeedbackKind} from "../lib/feedbackKinds";
export default function AboutPage(){
 const router=useRouter();const [menu,setMenu]=useState(false);const [kind,setKind]=useState("");const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");const [failed,setFailed]=useState(false);
 const selected=FEEDBACK_KINDS.find(item=>item.value===kind);
 async function send(e:React.FormEvent){e.preventDefault();if(busy||!isFeedbackKind(kind)||!message.trim())return;setBusy(true);setNotice("");setFailed(false);try{const user=auth.currentUser;if(!user)throw new Error("Nejdříve se přihlas.");const res=await fetch("/api/feedback",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+await user.getIdToken()},body:JSON.stringify({kind,message,page:location.pathname})});const data=await res.json();if(!res.ok)throw new Error(data.error||"Odeslání se nezdařilo.");setMessage("");setNotice(kind==="praise"?"Děkujeme za milá slova.":kind==="contact"?"Zpráva byla předána správcům.":"Děkujeme za zpětnou vazbu.");}catch(e){setFailed(true);setNotice(e instanceof Error?e.message:"Odeslání se nezdařilo.");}finally{setBusy(false);}}
 const sections=[{Icon:Heart,title:"Proč projekt vznikl",text:PROJECT_PURPOSE},{Icon:Footprints,title:"Jak aplikace funguje",text:"V aplikaci lze zaznamenávat aktivity, sledovat vlastní pokrok, plánovat tréninky a objevovat nové trasy. Zájemci se mohou přidat k týmu nebo se zapojit do výzvy. Aplikace je určena všem bez ohledu na věk, zkušenosti nebo kondici."},{Icon:Code2,title:"Vznik a financování",text:`Aplikace vzniká ve volném čase z iniciativy autora. Vývoj, provoz, údržba a další vylepšování jsou hrazeny ze soukromých prostředků autora. Pro uživatele je aplikace zdarma. ${PROJECT_PARTNER_DESCRIPTION}`},{Icon:Users,title:"Myšlenka projektu",text:PROJECT_IDEA}];
 return <><Navbar title="O projektu" onMenuClick={()=>setMenu(true)} onHomeClick={()=>router.push("/app")}/><Sidebar visible={menu} onClose={()=>setMenu(false)}/><main className="container about-page"><Link href="/android" className="tile about-android-link"><Smartphone size={22} aria-hidden="true"/><span><strong>Aplikace pro Android</strong><small>Stažení a návod k instalaci</small></span><ChevronRight size={20} aria-hidden="true"/></Link><section className="tile about-project"><header className="about-project-header"><RouteLogo className="project-brand"/><h1>Dolní Lhota v pohybu</h1><p>Společně k aktivnějšímu životu.</p></header>{sections.map(({Icon,title,text})=><section key={title} className="about-project-section"><h2><Icon size={21} aria-hidden="true"/>{title}</h2><p>{text}</p></section>)}<p className="about-project-motto">Každý pohyb se počítá.</p><ProjectAuthor operator/></section><section className="entry-form-panel run-form-panel" aria-labelledby="feedback-title">
  <div className="run-form-heading"><div><h2 id="feedback-title"><MessageSquare size={22} aria-hidden="true"/> Zpětná vazba</h2>
    <p>Co se ti líbí, co bychom mohli zlepšit nebo co potřebuješ vyřešit?</p></div></div>
  <form className="professional-form entry-form-fields" onSubmit={send}>
    <FormField label="Typ zprávy" group><ChoiceField label="Typ zprávy" value={kind} placeholder="Vyber typ zprávy" disabled={busy} onChange={value=>{setKind(value);setNotice("");}} options={FEEDBACK_KINDS.map(({value,label})=>({value,label}))}/></FormField>
    <FormField label={selected?.field||"Zpráva"} hint={message.length+" / 500"}>
      <textarea className="run-form-description" required maxLength={500} rows={4} value={message} disabled={busy}
        placeholder={selected?.placeholder||"Napiš nám…"}
        onChange={e=>setMessage(e.target.value)}/>
    </FormField>
    <small className="about-feedback-note">Zprávy včetně přezdívky vidí pouze správci. Nejvýše 3 denně. {kind==="bug"&&"K hlášení se připojí typ prohlížeče a zařízení. "}Nevkládej citlivé údaje.</small>
    {kind==="contact"&&<small className="about-feedback-note">Zpráva slouží ke kontaktu se správci. Přímá odpověď v aplikaci zatím není k dispozici.</small>}
    <button className="run-primary-button" type="submit" disabled={busy||!selected||!message.trim()}>{busy?"Odesílám…":"Odeslat zprávu"}</button>
    {notice&&<div className="feedback-notice" data-error={failed} role={failed?"alert":"status"}>{failed?<AlertCircle size={18}/>:<CheckCircle2 size={18}/>}<span>{notice}</span></div>}
  </form>
</section><nav className="tile legal-links-group" aria-label="Právní informace"><PrivacyLink from="about"/><TermsLink from="about"/></nav></main></>;
}
