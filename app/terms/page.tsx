import type {Metadata} from "next";
import Link from "next/link";
import {ArrowLeft,FileText,Users,ShieldCheck,MessageSquare,Heart,UserRound} from "lucide-react";
import {TERMS_VERSION} from "../lib/legalVersions";
import {PRIVACY_CONTACT_EMAIL} from "../lib/privacyContact";
export const metadata:Metadata={title:"Podmínky používání",robots:{index:false,follow:false}};
export default function TermsPage(){
 return <main className="container privacy-page">
  <Link className="privacy-back-link" href="/"><ArrowLeft size={19} aria-hidden="true"/> Zpět do aplikace</Link>
  <article className="tile privacy-card">
   <header className="privacy-heading"><FileText size={30} aria-hidden="true"/><h1>Podmínky používání</h1><p>Dolní Lhota v pohybu</p></header>
   <p className="privacy-updated">Jednoduchá pravidla pro bezpečné a ohleduplné používání aplikace.</p>
   <section className="privacy-section"><h2><Heart aria-hidden="true"/> O projektu</h2><p>Dolní Lhota v pohybu je bezplatný komunitní projekt provozovaný Radkem Pešákem. Slouží k pohybu, osobnímu pokroku a vzájemné podpoře. Účast je dobrovolná.</p></section>
   <section className="privacy-section"><h2><UserRound aria-hidden="true"/> Účet</h2><p>Účet je osobní. Chraň své přihlašovací údaje, nezpřístupňuj je jiným a používej aplikaci v souladu se zákonem. Nezletilí mohou aplikaci používat jen v rozsahu své způsobilosti a s vědomím zákonného zástupce; je-li podle zákona třeba jeho souhlas nebo jednání, musí jej zajistit před založením účtu. Zákonný zástupce se může obrátit na správce. Nesdílej citlivé údaje ani fotografie dětí bez potřebného oprávnění. Účet lze smazat v sekci Můj účet.</p></section>
   <section className="privacy-section"><h2><Users aria-hidden="true"/> Chování v komunitě</h2><p>Respektuj ostatní. Nevkládej urážlivý, nezákonný nebo zavádějící obsah ani fotografie či údaje jiných lidí bez potřebného oprávnění. Přidávej pouze obsah, který smíš sdílet. Zveřejněné komunitní záznamy a fotografie mohou vidět ostatní přihlášení členové.</p></section>
   <section className="privacy-section"><h2><ShieldCheck aria-hidden="true"/> Bezpečnost a provoz</h2><p>Trasy, výpočty a doporučení slouží k orientaci. Přizpůsob pohyb svým schopnostem, počasí a aktuálním podmínkám. Aplikace se může vyvíjet a některé funkce mohou být dočasně nedostupné. Správce může přiměřeně zasáhnout při porušování pravidel nebo ohrožení bezpečnosti; dotaz či námitku lze předat správci. Zákonná práva uživatelů nejsou těmito podmínkami dotčena.</p></section>
   <section className="privacy-section"><h2><MessageSquare aria-hidden="true"/> Kontakt a soukromí</h2><p>Dotazy lze zaslat e-mailem na <a href={`mailto:${PRIVACY_CONTACT_EMAIL}`}>{PRIVACY_CONTACT_EMAIL}</a> nebo prostřednictvím <a href="/about#feedback-title">zpětné vazby</a> po přihlášení. Informace o správci, kontaktu a zpracování údajů jsou na stránce <a href="/privacy">Ochrana osobních údajů</a>.</p></section>
   <p className="privacy-updated">Verze podmínek: {TERMS_VERSION}</p>
  </article>
 </main>;
}
