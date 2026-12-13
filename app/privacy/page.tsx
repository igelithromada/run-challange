import type {Metadata} from "next";
import {PRIVACY_VERSION} from "../lib/legalVersions";
import {ArrowLeft,ShieldCheck,Database,Target,Users,MapPin,Lock,Mail,ChevronDown,FileText} from "lucide-react";

export const metadata:Metadata={title:"Ochrana osobních údajů",robots:{index:false,follow:false}};

export default function PrivacyPage(){
 const candidate=process.env.PRIVACY_CONTACT_EMAIL?.trim()||"";
 const email=/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate)?candidate:"";
 return <main className="container privacy-page">
   <a className="privacy-back-link" href="/"><ArrowLeft size={19} aria-hidden="true"/> Zpět do aplikace</a>
   <article className="tile privacy-card">
     <header className="privacy-heading"><ShieldCheck size={30} aria-hidden="true"/><h1>Ochrana osobních údajů</h1><p>Dolní Lhota v pohybu</p></header>
     <p className="privacy-draft" role="note">Pracovní návrh – před zveřejněním musí správce ověřit kontaktní údaje, právní základy, dobu uchování a předávání údajů.</p>
     <section className="privacy-section"><h2><Database aria-hidden="true"/> Jaké údaje zpracováváme</h2><p>E-mail, přihlašovací údaje, přezdívku, fotografie, sportovní aktivity, tréninkové cíle, členství, zprávy, reakce, nastavení a technické údaje o provozu. Při použití polohy také souřadnice.</p></section>
     <section className="privacy-section"><h2><Target aria-hidden="true"/> Proč údaje potřebujeme</h2><p>Pro fungování účtu, záznam aktivit a pokroku, komunitní funkce, volitelné počasí a upozornění, komunikaci se správci a bezpečný provoz aplikace.</p></section>
     <section className="privacy-section"><h2><Users aria-hidden="true"/> Kdo údaje vidí</h2><p>Přihlášení členové vidí komunitní profil, aktivity, přiložené fotky, výsledky a sdílený obsah. E-mail účtu a zpětná vazba nejsou součástí komunitního profilu; přístup k nim mají oprávnění správci. Výchozí přezdívka se vytváří z části e-mailu před zavináčem a lze ji změnit. Technické služby zajišťují provoz, přihlášení, ukládání fotografií, mapy, počasí a doručování upozornění.</p></section>
     <section className="privacy-section"><h2><MapPin aria-hidden="true"/> Poloha a volitelné funkce</h2><p>Poloha slouží k funkcím, které ji potřebují, například měření aktivity nebo místní předpovědi. Souřadnice pro počasí se předávají poskytovatelům předpovědi a určení názvu místa. Přístup k poloze a systémovým upozorněním lze vypnout v nastavení zařízení či prohlížeče.</p></section>
     <section className="privacy-section"><h2><Lock aria-hidden="true"/> Tvoje práva</h2><p>Můžeš požádat o přístup k údajům, jejich opravu, výmaz, omezení zpracování, přenositelnost a vznést námitku, pokud jsou splněny zákonné podmínky. Souhlas lze odvolat, pokud je na něm zpracování založeno. Účet lze smazat v sekci Můj účet.</p><p>Stížnost lze podat u <a href="https://uoou.gov.cz/" target="_blank" rel="noopener noreferrer">Úřadu pro ochranu osobních údajů</a>.</p></section>
     <section className="privacy-section" id="kontakt"><h2><Mail aria-hidden="true"/> Správce a kontakt</h2><p>Radek Pešák, provozovatel projektu Dolní Lhota v pohybu.</p>{email?<p>E-mail: <a href={`mailto:${email}`}>{email}</a></p>:<p className="privacy-draft">Veřejný kontaktní e-mail bude doplněn před zveřejněním.</p>}<a className="privacy-inline-link" href="/about#feedback-title">Napsat správci v aplikaci (po přihlášení)</a></section>
     <details className="privacy-details"><summary><FileText size={20} aria-hidden="true"/><span>Podrobnosti o zpracování</span><ChevronDown size={20} aria-hidden="true"/></summary>
       <div className="privacy-detail-body">
         <h3>Právní základy – návrh k ověření</h3><p>Poskytování účtu a vyžádaných funkcí: čl. 6 odst. 1 písm. b) GDPR. Bezpečnost, předcházení zneužití a vyřizování běžných podnětů: oprávněný zájem dle písm. f). Plnění právních povinností: písm. c). Pokud je u volitelných funkcí nutný souhlas, uplatní se písm. a). Povolení zařízení samo o sobě nenahrazuje posouzení právního základu ani případného zpracování zdravotních údajů.</p>
         <h3>Jak dlouho údaje uchováváme</h3><p>Účet a související obsah jsou uloženy po dobu jejich používání nebo do odstranění. Po smazání účtu se odstraňuje profil a běžný obsah účtu; úklid fotografií probíhá odděleně. Historické výsledky, členství a příspěvky do týmových statistik mohou zůstat zachovány, včetně interních identifikátorů. Záznamy o zabezpečení, zálohy, žádosti a technické údaje je nutné uchovávat jen po dobu potřebnou pro jejich účel a zákonné povinnosti. Konkrétní lhůty a výjimky ještě musí správce ověřit.</p>
         <h3>Poskytovatelé a předávání mimo EU</h3><p>Provoz zajišťují poskytovatelé hostingu, ověřování účtů, databáze, ukládání médií, map, počasí a upozornění. Někteří mohou zpracovávat data mimo EU/EHP. Konkrétní příjemce, země a použitelné záruky předávání musí správce před zveřejněním potvrdit.</p>
         <h3>Údaje potřebné pro účet</h3><p>Pro vytvoření účtu jsou potřebné e-mail, heslo a registrační kód. Bez nich nelze účet založit. Fotografie, popisy aktivit a povolení polohy či systémových upozornění jsou volitelné; bez nich nebudou dostupné příslušné funkce. Údaje poskytují uživatelé, vznikají při využívání aplikace nebo v komunitních interakcích.</p>
         <h3>Ukládání v zařízení</h3><p>Prohlížeč ukládá přihlášení, nastavení a vybraná data potřebná pro fungování aplikace, včetně práce bez připojení. Volitelné funkce lze spravovat v nastavení aplikace a prohlížeče.</p>
         <h3>Automatické výpočty</h3><p>Aplikace automaticky vypočítává sportovní výsledky, body a pořadí. Před zveřejněním je nutné potvrdit, zda žádná automatizovaná rozhodnutí nemají právní či obdobně závažné účinky.</p>
       </div>
     </details>
     <p className="privacy-updated">Verze návrhu: {PRIVACY_VERSION}</p>
   </article>
 </main>;
}
