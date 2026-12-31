import type { Metadata } from "next";
import Link from "next/link";
import { Check, Smartphone, MessageCircle } from "lucide-react";
import { NAVIGATION_ITEMS } from "./lib/navigation";
import LegacyEntryBridge from "./components/LegacyEntryBridge";
import {LandingSessionProvider, LandingEntryLink, LandingRegistrationHint} from "./components/LandingSession";
import LandingAppPreview from "./components/LandingAppPreview";
import RouteLogo from "./components/RouteLogo";
import ProjectAuthor from "./components/ProjectAuthor";
import ProjectPartner from "./components/ProjectPartner";
import {PROJECT_PURPOSE_INTRO, PROJECT_PURPOSE_QUOTE, PROJECT_IDEA_INTRO, PROJECT_IDEA_QUOTE, PROJECT_FUNDING_DESCRIPTION, PROJECT_PARTNER_DESCRIPTION} from "./lib/projectStory";
import {RecordMetrics} from "./components/RecordCard";

const description = "Bezplatný komunitní projekt pro všechny, kteří se chtějí více hýbat. Přidej se k lidem z Dolní Lhoty, ať už chodíš, běháš nebo cvičíš.";
const publicUrl = "https://dolnilhotavpohybu.cz";
const shareTitle = "Dolní Lhota v pohybu – Každý pohyb se počítá.";
const shareImage = {url: `${publicUrl}/lhota-share.jpg`, width:1200, height:630, alt:"Logo Dolní Lhota v pohybu a slogan Každý pohyb se počítá."};

export const metadata: Metadata = {
  description,
  alternates: {canonical: `${publicUrl}/`},
  openGraph: {type:"website", locale:"cs_CZ", url:publicUrl, siteName:"Dolní Lhota v pohybu", title:shareTitle, description, images:[shareImage]},
  twitter: {card:"summary_large_image", title:shareTitle, description, images:[shareImage]},
};

// Reuse the same artwork as the corresponding destinations in the member menu.
const menuIcons = Object.fromEntries(NAVIGATION_ITEMS.map(({id,Icon})=>[id,Icon]));
const features = [
  { icon: menuIcons.myrun, title: "Měj přehled o svém pohybu", text: "Zapiš si běh, chůzi i cvičení." },
  { icon: MessageCircle, title: "Buď v kontaktu", text: "Domluv se s ostatními ve společném chatu." },
  { icon: menuIcons.progress, title: "Sleduj, jak se zlepšuješ", text: "Plánuj tréninky a plň si vlastní cíle." },
  { icon: menuIcons.teams, title: "Hýbej se s ostatními", text: "Přidej se k týmu nebo společné výzvě." },
  { icon: menuIcons.routes, title: "Objevuj své okolí", text: "Vyzkoušej doporučené trasy kolem obce." },
  { icon: menuIcons.weather, title: "Vyraz ve správný čas", text: "Sleduj aktuální počasí a předpověď." },
];

export default function LandingPage(){
  return <LandingSessionProvider><div className="landing-page">
    <LegacyEntryBridge/>
    <header className="landing-header landing-shell">
      <Link href="/" className="landing-brand" aria-label="Dolní Lhota v pohybu – úvod"><RouteLogo/><span>Dolní Lhota<small>v pohybu</small></span></Link>
      <nav className="landing-nav" aria-label="Hlavní navigace">
        <a href="#projekt">O projektu</a>
        <a href="#moznosti">Co ti projekt přinese</a>
        <LandingEntryLink variant="header"/>
      </nav>
    </header>
    <main>
      <div className="landing-intro landing-shell">
        <div className="landing-intro-content">
          <section className="landing-hero" aria-labelledby="landing-heading">
            <div className="landing-hero-copy">
              <h1 id="landing-heading">Každý pohyb <em>se počítá.</em></h1>
              <p>Přidej se k lidem z Dolní Lhoty a hýbej se pro radost. Ať už chodíš, běháš nebo cvičíš, nezáleží na věku, zkušenostech ani kondici. <strong>Společně a zdarma.</strong></p>
              <div className="landing-hero-actions">
                <LandingEntryLink variant="primary"/>
              </div>
              <div className="landing-entry-info">
                <div className="landing-hero-note"><Check size={17} aria-hidden="true"/><span>Funguje přímo v prohlížeči, bez instalace.</span></div>
                <LandingRegistrationHint/>
              </div>
            </div>
          </section>
          <section className="landing-about" id="projekt" aria-label="O projektu">
            <div className="landing-story">
              <article>
                <h2>Proč projekt vznikl</h2>
                <p className="landing-story-thought">{PROJECT_PURPOSE_QUOTE}</p>
                <p>{PROJECT_PURPOSE_INTRO}</p>
              </article>
              <article>
                <h2>Myšlenka projektu</h2>
                <p className="landing-story-thought">{PROJECT_IDEA_QUOTE}</p>
                <p>{PROJECT_IDEA_INTRO}</p>
              </article>
            </div>
          </section>
        </div>
        <section className="landing-showcase" aria-label="Ukázky aplikace">
          <LandingAppPreview/>
        </section>
      </div>
      <section className="landing-section landing-shell" id="moznosti">
        <h2>Co ti projekt přinese</h2>
        <div className="container landing-features-scope">
          <RecordMetrics layout="summary" className="landing-features" ruled>
            {features.map(({icon:Icon,title,text})=><article key={title} className="app-metric landing-feature"><Icon size={28} aria-hidden="true"/><h3>{title}</h3><p>{text}</p></article>)}
          </RecordMetrics>
        </div>
      </section>
      <section className="landing-join landing-shell" aria-labelledby="landing-join-heading">
        <h2 id="landing-join-heading">Pojďme se hýbat společně.</h2>
        <div className="landing-join-actions">
          <LandingEntryLink variant="primary"/>
          <Link href="/android" className="landing-button landing-button-outline landing-download"><Smartphone size={20}/> Aplikace pro Android</Link>
        </div>
      </section>
    </main>
    <footer className="landing-footer landing-shell">
      <p className="landing-footer-note">{PROJECT_FUNDING_DESCRIPTION} {PROJECT_PARTNER_DESCRIPTION}</p>
      <ProjectAuthor/>
      <ProjectPartner/>
      <nav aria-label="Právní informace"><Link href="/terms">Podmínky používání</Link><Link href="/privacy">Ochrana osobních údajů</Link><Link href="/privacy#kontakt">Kontakt</Link></nav>
    </footer>
  </div></LandingSessionProvider>;
}
