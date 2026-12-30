import type {Metadata} from "next";
import {LegalBackButton} from "../components/LegalNavigation";
import {PRIVACY_VERSION} from "../lib/legalVersions";
import {PRIVACY_CONTACT_EMAIL} from "../lib/privacyContact";
import {ShieldCheck,Database,Target,Users,MapPin,Lock,Mail,ChevronDown,FileText} from "lucide-react";

export const metadata:Metadata={title:"Ochrana osobních údajů",robots:{index:false,follow:false}};

export default function PrivacyPage(){
 const email=PRIVACY_CONTACT_EMAIL;
 return <main className="container privacy-page">
   <LegalBackButton/>
   <article className="tile privacy-card">
     <header className="privacy-heading"><ShieldCheck size={30} aria-hidden="true"/><h1>Ochrana osobních údajů</h1><p>Dolní Lhota v pohybu</p></header>
     <section className="privacy-section"><h2><Database aria-hidden="true"/> Jaké údaje zpracováváme</h2><p>Zpracováváme údaje o účtu, sportovní aktivity, cíle, fotografie, komunitní obsah, nastavení a provozní údaje. K registraci potřebujeme e-mail, heslo a odpověď na otázku o obci. Přidávání fotografií, využívání polohy a komunitní upozornění jsou dobrovolné.</p></section>
     <section className="privacy-section"><h2><Target aria-hidden="true"/> Proč údaje potřebujeme</h2><p>Údaje využíváme pro správu účtu, poskytování funkcí aplikace, sledování pokroku, komunikaci a bezpečný provoz. Na e-mail účtu posíláme provozní zprávy o registraci, obnově či změně hesla a smazání účtu. Nejde o reklamní sdělení.</p></section>
     <section className="privacy-section"><h2><Users aria-hidden="true"/> Kdo údaje vidí</h2><p>Profil, aktivity a sdílený obsah jsou určeny členům komunity. Při sdílení fotografií dbej na soukromí své i ostatních.</p><p>E-mail účtu a zprávy správcům nejsou součástí komunitního profilu. Výchozí přezdívku vytvořenou z e-mailu můžeš změnit. Údaje zpracovávají také poskytovatelé služeb.</p></section>
     <section className="privacy-section"><h2><MapPin aria-hidden="true"/> Poloha a upozornění</h2><p>Polohu využíváme, když chceš zaznamenat trasu nebo zjistit počasí ve svém okolí. V aplikaci pro Android může spuštěné měření běhu či chůze pokračovat i při zamčeném displeji. Měření můžeš kdykoli zastavit. Trasa a výškové údaje zůstávají při měření v zařízení.</p><p>Ostatní přihlášení členové uvidí trasu pouze tehdy, když ji přiložíš ke své aktivitě. Kdykoli ji můžeš odstranit. Pro předpověď počasí a určení místa předáváme potřebnou polohu poskytovatelům těchto služeb. Mapové služby dostávají údaje o mapě a připojení. Polohu i upozornění můžeš vypnout v nastavení zařízení nebo prohlížeče.</p></section>
     <section className="privacy-section"><h2><Lock aria-hidden="true"/> Tvoje práva</h2><p>Máš právo na přístup k údajům, opravu, výmaz, omezení zpracování, přenositelnost a námitku za podmínek GDPR. Případný souhlas můžeš kdykoli odvolat bez vlivu na zákonnost předchozího zpracování. Na žádost odpovíme zpravidla do měsíce.</p><p>Účet lze smazat v sekci Můj účet nebo <a href="/delete-account">požádat o jeho smazání bez přihlášení</a>. Stížnost můžeš podat u <a href="https://uoou.gov.cz/" target="_blank" rel="noopener noreferrer">Úřadu pro ochranu osobních údajů</a>.</p></section>
     <section className="privacy-section" id="kontakt"><h2><Mail aria-hidden="true"/> Správce a kontakt</h2><p>Radek Pešák, provozovatel projektu Dolní Lhota v pohybu.</p><p>E-mail: <a href={`mailto:${email}`}>{email}</a></p><a className="privacy-inline-link" href="/about#feedback-title">Napsat správci aplikace</a></section>
     <details className="privacy-details"><summary><FileText size={20} aria-hidden="true"/><span>Další informace</span><ChevronDown size={20} aria-hidden="true"/></summary>
       <div className="privacy-detail-body">
         <h3>Právní základy</h3><p>Právním základem je poskytování služby, oprávněný zájem na bezpečném provozu, komunikaci a zachování historie komunity, plnění právních povinností nebo případný souhlas (čl. 6 GDPR). Nevkládej citlivé údaje.</p>
         <h3>Jak dlouho údaje uchováváme</h3><p>Údaje uchováváme po dobu používání účtu a obsahu. I po smazání účtu mohou některé údaje zůstat v historii komunity, zálohách a provozních záznamech. Doba uchování závisí na účelu zpracování a právních povinnostech. Na uchování konkrétních údajů se můžeš zeptat správce.</p>
         <h3>Externí služby</h3><p>Využíváme služby Vercel, Google/Firebase, Cloudinary, Seznam (e-mail), Resend (automatické provozní e-maily k účtu) a poskytovatele map a počasí včetně určení místa. Sdílené fotografie mohou být dostupné i bez přihlášení. Údaje mohou být zpracovávány mimo EU/EHP, zejména v USA. Google pro příslušné přenosy uvádí rámec EU–USA a standardní smluvní doložky. Pro ostatní služby nemáme potvrzený rozsah záruk. O informace a dostupné kopie záruk můžeš požádat správce.</p>
         <h3>Další údaje</h3><p>Údaje poskytují členové nebo vznikají při používání aplikace. V zařízení se ukládají údaje potřebné pro její fungování. Neprovádíme automatizované rozhodování s právními či obdobně závažnými účinky.</p>
       </div>
     </details>
     <p className="privacy-updated">Verze informací: {PRIVACY_VERSION}</p>
   </article>
 </main>;
}

