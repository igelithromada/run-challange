import type {Metadata} from "next";
import Link from "next/link";
import {PRIVACY_VERSION} from "../lib/legalVersions";
import {PRIVACY_CONTACT_EMAIL} from "../lib/privacyContact";
import {ArrowLeft,ShieldCheck,Database,Target,Users,MapPin,Lock,Mail,ChevronDown,FileText} from "lucide-react";

export const metadata:Metadata={title:"Ochrana osobních údajů",robots:{index:false,follow:false}};

export default function PrivacyPage(){
 const email=PRIVACY_CONTACT_EMAIL;
 return <main className="container privacy-page">
   <Link className="privacy-back-link" href="/"><ArrowLeft size={19} aria-hidden="true"/> Zpět do aplikace</Link>
   <article className="tile privacy-card">
     <header className="privacy-heading"><ShieldCheck size={30} aria-hidden="true"/><h1>Ochrana osobních údajů</h1><p>Dolní Lhota v pohybu</p></header>
     <section className="privacy-section"><h2><Database aria-hidden="true"/> Jaké údaje zpracováváme</h2><p>Zpracováváme údaje o účtu, sportovní aktivity, cíle, fotografie, komunitní obsah, nastavení a provozní údaje. K registraci potřebujeme e-mail, heslo a registrační kód. Přidávání fotografií, využívání polohy a upozornění jsou dobrovolné.</p></section>
     <section className="privacy-section"><h2><Target aria-hidden="true"/> Proč údaje potřebujeme</h2><p>Údaje využíváme pro správu účtu, poskytování funkcí aplikace, sledování pokroku, komunikaci a bezpečný provoz.</p></section>
     <section className="privacy-section"><h2><Users aria-hidden="true"/> Kdo údaje vidí</h2><p>Komunitní profil, aktivity, výsledky a sdílený obsah jsou určeny přihlášeným členům. Při sdílení fotografií počítej i s možností jejich zpřístupnění mimo komunitu a respektuj soukromí své i ostatních.</p><p>E-mail účtu a zprávy správcům nejsou součástí komunitního profilu. Přezdívku, která se při registraci vytvoří z e-mailu, můžeš změnit. Údaje zpracovávají také poskytovatelé služeb potřebných k provozu aplikace.</p></section>
     <section className="privacy-section"><h2><MapPin aria-hidden="true"/> Poloha a upozornění</h2><p>Poloha slouží k měření aktivit a místní předpovědi počasí. Pro počasí a určení místa se předává příslušným poskytovatelům. Poskytovatelé map získávají údaje o mapě a připojení. Běžný záznam měřené aktivity neobsahuje celou trasu. Polohu a upozornění můžeš vypnout v nastavení zařízení nebo prohlížeče.</p></section>
     <section className="privacy-section"><h2><Lock aria-hidden="true"/> Tvoje práva</h2><p>Za zákonných podmínek máš právo na přístup k údajům, jejich opravu, výmaz, omezení zpracování a přenositelnost. Můžeš také vznést námitku nebo odvolat případný souhlas, aniž to ovlivní zákonnost předchozího zpracování. Na žádost odpovíme zpravidla do jednoho měsíce.</p><p>Účet lze smazat v sekci Můj účet. Stížnost můžeš podat u <a href="https://uoou.gov.cz/" target="_blank" rel="noopener noreferrer">Úřadu pro ochranu osobních údajů</a>.</p></section>
     <section className="privacy-section" id="kontakt"><h2><Mail aria-hidden="true"/> Správce a kontakt</h2><p>Radek Pešák, provozovatel projektu Dolní Lhota v pohybu.</p><p>E-mail: <a href={`mailto:${email}`}>{email}</a></p><a className="privacy-inline-link" href="/about#feedback-title">Napsat správci v aplikaci (po přihlášení)</a></section>
     <details className="privacy-details"><summary><FileText size={20} aria-hidden="true"/><span>Další informace</span><ChevronDown size={20} aria-hidden="true"/></summary>
       <div className="privacy-detail-body">
         <h3>Právní základy</h3><p>Údaje zpracováváme pro poskytování služby (čl. 6 odst. 1 písm. b GDPR), na základě oprávněného zájmu na bezpečném provozu, komunikaci a zachování potřebné historie komunity (písm. f), při plnění právních povinností (písm. c) nebo na základě samostatného souhlasu (písm. a). Nevkládej citlivé údaje, například údaje o zdravotním stavu.</p>
         <h3>Jak dlouho údaje uchováváme</h3><p>Údaje uchováváme po dobu používání účtu a souvisejícího obsahu. Po výmazu účtu mohou některé osobní údaje zůstat v historii výsledků a členství, v zálohách nebo provozních záznamech. Fotografie se odstraňují samostatně. Údaje mají být uchovávány jen po dobu nezbytnou pro daný účel nebo právní povinnost. Přesné lhůty dosud nejsou plně ověřeny. Na uchování konkrétních údajů se můžeš zeptat správce.</p>
         <h3>Externí služby</h3><p>Provoz aplikace zajišťují Vercel (hosting), Google/Firebase (účty, databáze a upozornění), Cloudinary (fotografie) a poskytovatelé map, počasí a určení místa. Údaje mohou být zpracovávány i mimo EU/EHP, zejména v USA. Google pro příslušné přenosy uvádí rámec EU–USA a standardní smluvní doložky. Platnost záruk pro všechny používané služby a tarify není plně ověřena. Informace a dostupné kopie záruk si můžeš vyžádat u správce.</p>
         <h3>Další údaje a automatické výpočty</h3><p>Údaje poskytují členové nebo vznikají při používání aplikace. V zařízení se ukládají údaje potřebné pro přihlášení, nastavení a práci bez připojení. Volitelné funkce jsou dostupné po udělení potřebných oprávnění. Automatické výpočty sportovních výsledků nemají právní ani obdobně závažné účinky.</p>
       </div>
     </details>
     <p className="privacy-updated">Verze informací: {PRIVACY_VERSION}</p>
   </article>
 </main>;
}
