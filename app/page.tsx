import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, Footprints, Heart, MapPin, Smartphone, TrendingUp, Users } from "lucide-react";
import LegacyEntryBridge from "./components/LegacyEntryBridge";
import LandingAppPreview from "./components/LandingAppPreview";

export const metadata: Metadata = {
  description: "Dolní Lhota v pohybu je nezávislý a bezplatný komunitní projekt. Zaznamenávej pohyb, sleduj pokrok a zapoj se do společných výzev.",
};

const features = [
  { icon: Footprints, title: "Zaznamenávej pohyb", text: "Běh, chůze i další aktivity. Zapiš je ručně nebo změř trasu pomocí GPS." },
  { icon: TrendingUp, title: "Sleduj vlastní pokrok", text: "Měj přehled o svých aktivitách, výsledcích a dosažených cílech." },
  { icon: Users, title: "Pohybuj se společně", text: "Přidej se do týmu, zapoj se do výzev a vzájemně se motivujte." },
  { icon: MapPin, title: "Objevuj nové trasy", text: "Najdi doporučené trasy, sleduj počasí a naplánuj si další aktivitu." },
];

export default function LandingPage(){
  return <div className="landing-page">
    <LegacyEntryBridge/>
    <header className="landing-header">
      <div className="landing-shell landing-nav">
        <Link href="/" className="landing-brand" aria-label="Dolní Lhota v pohybu – úvod">
          <span className="app-crest" aria-hidden="true"/>
          <span>Dolní Lhota<small>v pohybu</small></span>
        </Link>
        <nav className="landing-nav-links" aria-label="Hlavní navigace">
          <a href="#moznosti">Co aplikace umí</a>
          <a href="#projekt">O projektu</a>
        </nav>
        <Link className="landing-button landing-button-outline landing-nav-login" href="/login">Přihlásit se <ArrowRight size={17}/></Link>
      </div>
    </header>
    <main>
      <section className="landing-hero landing-shell">
        <div className="landing-hero-copy">
          <h1>Každý pohyb <em>se počítá.</em></h1>
          <p>Dolní Lhota v pohybu spojuje lidi, kteří chtějí žít aktivněji. Zaznamenávej své aktivity, sleduj pokrok a objev radost ze společného pohybu.</p>
          <div className="landing-hero-actions">
            <Link href="/login?register=1" className="landing-button landing-button-primary">Registrovat se <ArrowRight size={20}/></Link>
            <Link href="/login" className="landing-button landing-button-outline">Přihlásit se</Link>
          </div>
          <div className="landing-hero-note"><Check size={17}/> Zdarma <span/> Pro každého, bez ohledu na kondici</div>
        </div>
        <LandingAppPreview/>
      </section>
      <section className="landing-section landing-shell" id="moznosti">
        <div className="landing-section-heading"><h2>V pohybu po svém.<br/> <em>A přitom společně.</em></h2><p>Vše, co potřebuješ k pravidelnému pohybu, na jednom místě.</p></div>
        <div className="landing-features">
          {features.map(({icon:Icon,title,text})=><article key={title} className="landing-feature"><div className="landing-feature-icon"><Icon size={28} strokeWidth={1.8}/></div><h3>{title}</h3><p>{text}</p></article>)}
        </div>
      </section>
      <section className="landing-about" id="projekt">
        <div className="landing-shell landing-about-inner">
          <div className="landing-about-story"><Heart size={30} strokeWidth={1.8}/><h2>Naše obec.<br/> Naše motivace.</h2><p>Projekt vznikl z nadšení pro pohyb a chuť spojovat lidi v Dolní Lhotě. Nejde o to být nejlepší. Jde o radost z pohybu, vzájemnou podporu a vlastní pokrok.</p><p>Aplikace vzniká nezávisle ve volném čase autora a je pro uživatele zdarma.</p></div>
          <div className="landing-join"><h3>Začni v okamžiku, který ti vyhovuje.</h3><p>K vytvoření účtu potřebuješ registrační kód. Pokud už účet máš, stačí se přihlásit.</p><Link className="landing-button landing-button-primary" href="/login?register=1">Registrovat se <ArrowRight size={19}/></Link><Link href="/android" className="landing-download"><Smartphone size={19}/> Aplikace pro Android <ArrowUpRight size={16}/></Link></div>
        </div>
      </section>
    </main>
    <footer className="landing-footer landing-shell">
      <Link href="/" className="landing-brand landing-footer-brand"><span className="app-crest" aria-hidden="true"/><span>Dolní Lhota<small>v pohybu</small></span></Link>
      <nav aria-label="Právní informace"><Link href="/terms">Podmínky používání</Link><Link href="/privacy">Ochrana osobních údajů</Link><Link href="/privacy#kontakt">Kontakt</Link></nav>
    </footer>
  </div>;
}
