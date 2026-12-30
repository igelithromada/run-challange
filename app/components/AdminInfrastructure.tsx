import { Activity, ChevronDown, Cloud, CloudSun, Code2, Database, ExternalLink, Globe, Mail, Map, MapPin, Send, Server, type LucideIcon } from "lucide-react";
import { PRIVACY_CONTACT_EMAIL } from "../lib/privacyContact";

type Service = { name: string; purpose: string; detail?: string; url: string; Icon: LucideIcon; extra?: { label: string; url: string } };

// Operátorský přehled – pouze veřejné identifikátory a odkazy. Nikdy sem nepatří
// hesla, API klíče, přístupové tokeny ani hodnoty serverových proměnných.
const groups: { title: string; services: Service[] }[] = [
  { title: "Provoz a data", services: [
    { name: "Vercel", purpose: "Hosting webu, serverové API, plánované úlohy a bezpečné proměnné prostředí.", detail: "Projekt: run-challange", url: "https://vercel.com/radeks-projects-ddd77e55/run-challange", Icon: Server },
    { name: "GitHub", purpose: "Zdrojový kód, historie změn a soubory APK pro Android.", detail: "Repozitář: igelithromada/run-challange", url: "https://github.com/igelithromada/run-challange", Icon: Code2, extra: {label:"Vydání aplikace (APK)",url:"https://github.com/igelithromada/run-challange/releases"} },
    { name: "WEDOS", purpose: "Registrace a prodloužení domény; DNS pro web, e-mail i jejich ověření.", detail: "dolnilhotavpohybu.cz", url: "https://client.wedos.com/dns/", Icon: Globe, extra: {label:"Správa domény",url:"https://client.wedos.com/dom/"} },
    { name: "Firebase", purpose: "Authentication – účty, přihlášení a bezpečnostní kódy pro obnovu hesla. Firestore – data aplikace, aktivity, týmy, výzvy a chat.", detail: "Projekt: dolni-lhota-run", url: "https://console.firebase.google.com/project/dolni-lhota-run/overview", Icon: Database, extra: {label:"Správa uživatelských účtů",url:"https://console.firebase.google.com/project/dolni-lhota-run/authentication/users"} },
    { name: "Cloudinary", purpose: "Úložiště fotografií, profilových obrázků a souborů doporučených tras (GPX).", url: "https://console.cloudinary.com/", Icon: Cloud },
    { name: "Google Cloud Monitoring", purpose: "Metriky čtení, zápisů a mazání ve Firestore pro přehled spotřeby.", detail: "Projekt: dolni-lhota-run", url: "https://console.cloud.google.com/monitoring?project=dolni-lhota-run", Icon: Activity },
  ]},
  { title: "E-mail", services: [
    { name: "Seznam Email Profi", purpose: "Běžná schránka pro příjem pošty, ruční odesílání a odpovědi. DNS pošty je u WEDOS.", detail: PRIVACY_CONTACT_EMAIL, url: "https://emailprofi.seznam.cz/", Icon: Mail, extra: {label:"Otevřít e-mailovou schránku",url:"https://email.seznam.cz/"} },
    { name: "Resend", purpose: "Automatické e-maily při registraci, obnově a změně hesla a smazání účtu z uvedené adresy. Upozornění na spotřebu mají vlastní konfiguraci Resendu.", detail: PRIVACY_CONTACT_EMAIL+" · region Irsko (eu-west-1)", url: "https://resend.com/domains", Icon: Send, extra: {label:"Historie odeslaných e-mailů",url:"https://resend.com/emails"} },
  ]},
  { title: "Mapy a počasí", services: [
    { name: "OpenStreetMap", purpose: "Mapové podklady pro měření a zobrazení tras.", url: "https://www.openstreetmap.org/", Icon: Map },
    { name: "Nominatim (OpenStreetMap)", purpose: "Výchozí vyhledávání názvu místa podle GPS pro počasí.", url: "https://nominatim.org/", Icon: MapPin },
    { name: "Mapy.com", purpose: "Otevření doporučených GPX tras v externí mapě.", url: "https://mapy.com/", Icon: MapPin },
    { name: "Open-Meteo", purpose: "Aktuální počasí a předpověď v aplikaci.", url: "https://open-meteo.com/", Icon: CloudSun },
  ]},
];

export default function AdminInfrastructure(){
  return <details className="tile admin-disclosure admin-infrastructure">
    <summary><Server size={21}/><span>Technické zázemí</span><ChevronDown size={18}/></summary>
    <div className="admin-infrastructure-content">
      {groups.map(group=><section key={group.title} className="admin-infrastructure-group" aria-label={group.title}>
        <h3>{group.title}</h3>
        <ul className="admin-infrastructure-list">
          {group.services.map(({name,purpose,detail,url,Icon,extra})=><li key={name} className="admin-infrastructure-item">
            <a className="admin-infrastructure-link" href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} – otevřít správu nebo web (nové okno)`}>
              <Icon size={20} aria-hidden="true"/>
              <span className="admin-infrastructure-copy"><strong>{name}</strong>{detail&&<small>{detail}</small>}<span>{purpose}</span></span>
              <ExternalLink size={16} aria-hidden="true"/>
            </a>
            {extra&&<a className="admin-infrastructure-extra" href={extra.url} target="_blank" rel="noopener noreferrer">{extra.label} <ExternalLink size={13} aria-hidden="true"/></a>}
          </li>)}
        </ul>
      </section>)}
      <p className="admin-infrastructure-note">Přístupové údaje a API klíče jsou uložené v zabezpečeném nastavení příslušných služeb a ve Vercelu, ne v tomto přehledu. Obnova hesla používá výhradně Resend, stejně jako ostatní e-maily k účtu; Firebase SMTP není potřeba.</p>
    </div>
  </details>;
}
