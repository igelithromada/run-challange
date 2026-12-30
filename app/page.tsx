import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Footprints, MapPin, Smartphone, TrendingUp, Users, Satellite, CloudSun } from "lucide-react";
import LegacyEntryBridge from "./components/LegacyEntryBridge";
import LandingAppPreview from "./components/LandingAppPreview";
import RouteLogo from "./components/RouteLogo";
import {PROJECT_PURPOSE_INTRO, PROJECT_PURPOSE_QUOTE, PROJECT_IDEA_INTRO, PROJECT_IDEA_QUOTE} from "./lib/projectStory";
import {RecordMetrics} from "./components/RecordCard";

export const metadata: Metadata = {
  description: "Dolní Lhota v pohybu je bezplatný komunitní projekt. Zaznamenávej aktivity, sleduj pokrok a zapoj se do výzev.",
};

const features = [
  { icon: Footprints, title: "Záznam aktivit", text: "Běh, chůze i cvičení." },
  { icon: Satellite, title: "Měření GPS", text: "Změř trasu přímo v aplikaci." },
  { icon: TrendingUp, title: "Můj pokrok", text: "Statistiky, rekordy a osobní cíle." },
  { icon: Users, title: "Týmy a výzvy", text: "Společné cíle a motivace." },
  { icon: MapPin, title: "Trasy", text: "Objev doporučené trasy v okolí." },
  { icon: CloudSun, title: "Počasí", text: "Podmínky a předpověď na 24 hodin." },
];

export default function LandingPage(){
  return <div className="landing-page">
    <LegacyEntryBridge/>
    <header className="landing-header landing-shell">
      <Link href="/" className="landing-brand" aria-label="Dolní Lhota v pohybu – úvod"><RouteLogo/><span>Dolní Lhota<small>v pohybu</small></span></Link>
      <nav className="landing-nav" aria-label="Hlavní navigace">
        <a href="#projekt">O projektu</a>
        <a href="#moznosti">Možnosti aplikace</a>
        <Link href="/login" className="landing-button landing-button-outline">Přihlásit se</Link>
      </nav>
    </header>
    <main>
      <div className="landing-intro landing-shell">
        <div className="landing-intro-content">
          <section className="landing-hero" aria-labelledby="landing-heading">
            <div className="landing-hero-copy">
              <h1 id="landing-heading">Každý pohyb <em>se počítá.</em></h1>
              <p>Nezáleží na tempu, vzdálenosti ani kondici. Vyraz ven, sleduj svůj pokrok a buď součástí naší komunity.</p>
              <div className="landing-hero-actions">
                <Link href="/login?register=1" className="landing-button landing-button-primary">Registrovat se <ArrowRight size={19}/></Link>
              </div>
              <div className="landing-hero-note"><Check size={17}/> Zdarma pro každého <span/> Registrace s kódem</div>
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
            <p className="landing-independent">Aplikace vzniká nezávisle ve volném čase autora a je pro všechny zdarma.</p>
          </section>
        </div>
        <section className="landing-showcase" aria-label="Ukázky aplikace">
          <LandingAppPreview/>
        </section>
      </div>
      <section className="landing-section landing-shell" id="moznosti">
        <h2>Co aplikace umí</h2>
        <div className="container landing-features-scope">
          <RecordMetrics layout="summary" className="landing-features" ruled>
            {features.map(({icon:Icon,title,text})=><article key={title} className="app-metric landing-feature"><Icon size={28} aria-hidden="true"/><h3>{title}</h3><p>{text}</p></article>)}
          </RecordMetrics>
        </div>
      </section>
      <section className="landing-join landing-shell" aria-labelledby="landing-join-heading">
        <h2 id="landing-join-heading">Pojďme se hýbat společně.</h2>
        <div className="landing-join-actions">
          <Link href="/login?register=1" className="landing-button landing-button-primary">Přidat se ke komunitě <ArrowRight size={19}/></Link>
          <Link href="/android" className="landing-button landing-button-outline landing-download"><Smartphone size={20}/> Stáhnout pro Android</Link>
        </div>
      </section>
    </main>
    <footer className="landing-footer landing-shell">
      <nav aria-label="Právní informace"><Link href="/terms">Podmínky používání</Link><Link href="/privacy">Ochrana osobních údajů</Link><Link href="/privacy#kontakt">Kontakt</Link></nav>
    </footer>
  </div>;
}
