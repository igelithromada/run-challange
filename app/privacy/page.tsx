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
     <section className="privacy-section"><h2><Database aria-hidden="true"/> Jaké údaje zpracováváme</h2><p>Údaje o účtu, sportovní aktivity, cíle, fotografie, komunitní obsah, nastavení a údaje potřebné pro provoz aplikace. Pro registraci je nutný e-mail, heslo a registrační kód. Fotografie a povolení polohy či upozornění jsou volitelné.</p></section>
     <section className="privacy-section"><h2><Target aria-hidden="true"/> Proč údaje potřebujeme</h2><p>K poskytování funkcí aplikace, správě účtu, sledování pokroku, komunikaci a bezpečnému fungování komunity.</p></section>
     <section className="privacy-section"><h2><Users aria-hidden="true"/> Kdo údaje vidí</h2><p>Komunitní profil, aktivity, výsledky a sdílený obsah vidí přihlášení členové. Fotografie jsou určeny ke sdílení v komunitě, mohou však být dostupné i mimo ni. Při sdílení proto dbej na soukromí své i ostatních.</p><p>E-mail a soukromé zprávy správcům nejsou součástí komunitního profilu. Výchozí přezdívka vychází z e-mailu a lze ji změnit. Údaje zpracovávají také poskytovatelé služeb potřebných pro provoz aplikace.</p></section>
     <section className="privacy-section"><h2><MapPin aria-hidden="true"/> Poloha a upozornění</h2><p>Poloha slouží k měření aktivity a místní předpovědi počasí. Pro počasí a určení místa se předává příslušným poskytovatelům; při používání map získávají poskytovatelé také údaje o požadované mapě a připojení. Běžný záznam měřené aktivity neobsahuje celou trasu. Povolení polohy a upozornění lze vypnout v nastavení zařízení.</p></section>
     <section className="privacy-section"><h2><Lock aria-hidden="true"/> Tvoje práva</h2><p>Můžeš požádat o přístup k údajům, opravu, výmaz, omezení zpracování či přenositelnost a vznést námitku. Případný souhlas můžeš kdykoli odvolat, aniž to ovlivní zákonnost předchozího zpracování. Práva se uplatňují za zákonných podmínek. Na žádost odpovíme zpravidla do jednoho měsíce.</p><p>Účet lze smazat v sekci Můj účet. Stížnost můžeš podat u <a href="https://uoou.gov.cz/" target="_blank" rel="noopener noreferrer">Úřadu pro ochranu osobních údajů</a>.</p></section>
     <section className="privacy-section" id="kontakt"><h2><Mail aria-hidden="true"/> Správce a kontakt</h2><p>Radek Pešák, provozovatel projektu Dolní Lhota v pohybu.</p><p>E-mail: <a href={`mailto:${email}`}>{email}</a></p><a className="privacy-inline-link" href="/about#feedback-title">Napsat správci v aplikaci (po přihlášení)</a></section>
     <details className="privacy-details"><summary><FileText size={20} aria-hidden="true"/><span>Další informace</span><ChevronDown size={20} aria-hidden="true"/></summary>
       <div className="privacy-detail-body">
         <h3>Právní základy</h3><p>Poskytování služby (čl. 6 odst. 1 písm. b GDPR), oprávněný zájem na bezpečnosti, komunikaci a zachování potřebné historie komunity (písm. f), právní povinnosti (písm. c) a případný samostatný souhlas (písm. a). Proti zpracování na základě oprávněného zájmu lze vznést námitku. Nevkládej citlivé údaje, včetně údajů o zdravotním stavu.</p>
         <h3>Jak dlouho údaje uchováváme</h3><p>Po dobu používání účtu a souvisejícího obsahu. Po výmazu účtu mohou některé osobní údaje zůstat v historii výsledků a členství, v zálohách či provozních záznamech. Fotografie se odstraňují samostatně. Údaje mají být uchovávány pouze po dobu nezbytnou pro příslušný účel nebo právní povinnost. Přesné lhůty dosud nejsou plně ověřeny; na konkrétní údaje se můžeš dotázat správce.</p>
         <h3>Externí služby</h3><p>Hosting (Vercel), účty, databáze a upozornění (Google/Firebase), fotografie (Cloudinary), mapy, počasí a určení místa. Údaje mohou být zpracovávány také mimo EU/EHP, zejména v USA. Google popisuje pro příslušné přenosy rámec EU–USA a standardní smluvní doložky. Platnost záruk pro všechny používané služby a tarify není plně ověřena. Informace a dostupné kopie záruk lze vyžádat u správce.</p>
         <h3>Další údaje a automatické výpočty</h3><p>Údaje pocházejí od uživatelů a vznikají při používání aplikace. V zařízení se ukládají údaje potřebné pro přihlášení, nastavení a práci bez připojení. Bez povolení volitelných funkcí nebudou dostupné jejich služby. Automatické výpočty sportovních výsledků nemají právní ani obdobně závažné účinky.</p>
       </div>
     </details>
     <p className="privacy-updated">Verze informací: {PRIVACY_VERSION}</p>
   </article>
 </main>;
}
