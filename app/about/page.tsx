"use client";
import {useState} from "react";
import {useRouter} from "next/navigation";
import {Heart,Footprints,Users,Code2,MessageSquare,CheckCircle2,AlertCircle} from "lucide-react";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import FormField from "../components/FormField";
import ChoiceField from "../components/ChoiceField";
import {auth} from "../lib/firebase";
export default function AboutPage(){
 const router=useRouter();const [menu,setMenu]=useState(false);const [kind,setKind]=useState("bug");const [message,setMessage]=useState("");const [busy,setBusy]=useState(false);const [notice,setNotice]=useState("");const [failed,setFailed]=useState(false);
 async function send(e:React.FormEvent){e.preventDefault();if(busy||!message.trim())return;setBusy(true);setNotice("");setFailed(false);try{const user=auth.currentUser;if(!user)throw new Error("Nejdříve se přihlas.");const res=await fetch("/api/feedback",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+await user.getIdToken()},body:JSON.stringify({kind,message,page:location.pathname})});const data=await res.json();if(!res.ok)throw new Error(data.error||"Odeslání se nezdařilo.");setMessage("");setNotice("Děkujeme za zpětnou vazbu.");}catch(e){setFailed(true);setNotice(e instanceof Error?e.message:"Odeslání se nezdařilo.");}finally{setBusy(false);}}
 const sections=[{Icon:Heart,title:"Proč projekt vznikl",text:"Dolní Lhota v pohybu vznikla jako nezávislý komunitní projekt, který motivuje k pravidelnému pohybu, vzájemné podpoře a osobnímu pokroku. Nejde o to být nejlepší, ale mít radost z pohybu a společných zážitků."},{Icon:Footprints,title:"Jak aplikace funguje",text:"V aplikaci lze zaznamenávat aktivity, sledovat vlastní pokrok, plánovat tréninky a objevovat nové trasy. Zájemci se mohou přidat k týmu nebo se zapojit do výzvy. Aplikace je určena všem bez ohledu na věk, zkušenosti nebo kondici."},{Icon:Code2,title:"Vznik a financování",text:"Aplikace vzniká ve volném čase z iniciativy autora. Vývoj, provoz, údržba a další vylepšování jsou hrazeny ze soukromých prostředků autora. Pro uživatele je aplikace zdarma."},{Icon:Users,title:"Myšlenka projektu",text:"Budovat komunitu lidí, kteří se navzájem inspirují a podporují. Ukázat, že i malá obec může vytvořit něco, co má smysl a spojuje lidi."}];
 return <><Navbar title="O projektu" onMenuClick={()=>setMenu(true)} onHomeClick={()=>router.push("/")}/><Sidebar visible={menu} onClose={()=>setMenu(false)}/><main className="container" style={{display:"grid",gap:"1rem"}}><section className="tile" style={{padding:"1rem"}}><header style={{textAlign:"center"}}><span className="app-crest project-brand" aria-hidden="true"/><h1>Dolní Lhota v pohybu</h1><p>Společně k aktivnějšímu životu.</p></header>{sections.map(({Icon,title,text})=><section key={title} style={{borderTop:"1px solid var(--ui-border)",padding:"1rem 0"}}><h2 style={{display:"flex",alignItems:"center",gap:8,fontSize:"1.1rem"}}><Icon size={21}/>{title}</h2><p style={{lineHeight:1.55}}>{text}</p></section>)}<p style={{textAlign:"center",fontWeight:700}}>Každý pohyb se počítá.</p></section><section className="entry-form-panel run-form-panel" aria-labelledby="feedback-title">
  <div className="run-form-heading"><div><h2 id="feedback-title"><MessageSquare size={22} aria-hidden="true"/> Zpětná vazba</h2>
    <p>Nahlas chybu nebo navrhni zlepšení.</p></div></div>
  <form className="professional-form entry-form-fields" onSubmit={send}>
    <FormField label="Typ podnětu" group><ChoiceField label="Typ podnětu" value={kind} disabled={busy} onChange={value=>{setKind(value);setNotice("");}} options={[{value:"bug",label:"Nahlásit chybu"},{value:"idea",label:"Navrhnout zlepšení"}]}/></FormField>
    <FormField label={kind==="bug"?"Popis chyby":"Návrh na zlepšení"} hint={message.length+" / 500"}>
      <textarea className="run-form-description" required maxLength={500} rows={4} value={message} disabled={busy}
        placeholder={kind==="bug"?"Kde a za jakých okolností chyba nastala?":"Co by ti v aplikaci pomohlo?"}
        onChange={e=>setMessage(e.target.value)}/>
    </FormField>
    <small>Podněty vidí pouze správci. Nejvýše 3 denně. {kind==="bug"&&"K hlášení se připojí typ prohlížeče a zařízení. "}Nevkládej citlivé údaje.</small>
    <button className="run-primary-button" type="submit" disabled={busy||!message.trim()}>{busy?"Odesílám…":"Odeslat zpětnou vazbu"}</button>
    {notice&&<div className="feedback-notice" data-error={failed} role={failed?"alert":"status"}>{failed?<AlertCircle size={18}/>:<CheckCircle2 size={18}/>}<span>{notice}</span></div>}
  </form>
</section></main></>;
}
