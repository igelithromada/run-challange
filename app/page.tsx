import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, Check, Footprints, MapPin, Smartphone, TrendingUp, Users, Satellite, CloudSun, Heart } from "lucide-react";
import LegacyEntryBridge from "./components/LegacyEntryBridge";
import LandingAppPreview from "./components/LandingAppPreview";
import RouteLogo from "./components/RouteLogo";
import {PROJECT_PURPOSE, PROJECT_IDEA} from "./lib/projectStory";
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
    <main>
      <section className="landing-hero landing-shell">
        <div className="landing-hero-copy">
          <div className="landing-brand"><RouteLogo/><span>Dolní Lhota<small>v pohybu</small></span></div>
          <h1>Každý pohyb <em>se počítá.</em></h1>
          <p>Zaznamenávej pohyb, sleduj pokrok a zapoj se do výzev.</p>
          <div className="landing-hero-actions">
            <Link href="/login?register=1" className="landing-button landing-button-primary">Registrovat se <ArrowRight size={19}/></Link>
            <Link href="/login" className="landing-button landing-button-outline">Přihlásit se</Link>
          </div>
          <div className="landing-hero-note"><Check size={17}/> Zdarma pro každého <span/> Registrace s kódem</div>
        </div>
        <LandingAppPreview/>
      </section>
      <section className="landing-section landing-shell" id="moznosti">
        <h2>Co aplikace umí</h2>
        <div className="container landing-features-scope">
          <RecordMetrics layout="summary" className="landing-features" ruled>
            {features.map(({icon:Icon,title,text})=><article key={title} className="app-metric landing-feature"><Icon size={28} aria-hidden="true"/><h3>{title}</h3><p>{text}</p></article>)}
          </RecordMetrics>
        </div>
      </section>
      <section className="landing-about landing-shell" id="projekt">
        <h2>O projektu</h2>
        <div className="landing-story">
          <article><Heart size={25} aria-hidden="true"/><h3>Proč projekt vznikl</h3><p>{PROJECT_PURPOSE}</p></article>
          <article><Users size={25} aria-hidden="true"/><h3>Myšlenka projektu</h3><p>{PROJECT_IDEA}</p></article>
        </div>
        <div className="landing-about-footer"><p>Aplikace vzniká nezávisle ve volném čase autora a je pro všechny zdarma.</p><Link href="/android" className="landing-download"><Smartphone size={20}/> Stáhnout pro Android <ArrowRight size={17}/></Link></div>
      </section>
    </main>
    <footer className="landing-footer landing-shell">
      <nav aria-label="Právní informace"><Link href="/terms">Podmínky používání</Link><Link href="/privacy">Ochrana osobních údajů</Link><Link href="/privacy#kontakt">Kontakt</Link></nav>
    </footer>
  </div>;
}
