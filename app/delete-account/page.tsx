import type {Metadata} from "next";
import {PRIVACY_CONTACT_EMAIL} from "../lib/privacyContact";
import {Trash2} from "lucide-react";
export const metadata:Metadata={title:"Smazání účtu",robots:{index:false,follow:false}};
export default function DeleteAccountPage(){
 const email=PRIVACY_CONTACT_EMAIL;
 return <main className="container privacy-page"><a className="privacy-inline-link" href="/privacy">Zpět na ochranu osobních údajů</a>
 <article className="tile privacy-card">
 <header className="privacy-heading"><Trash2 size={30} aria-hidden="true"/><h1>Smazání účtu</h1><p>Dolní Lhota v pohybu</p></header>
 <section className="privacy-section"><h2>V aplikaci</h2><p>Přihlas se a otevři Můj účet → Smazat účet. Potvrď výmaz podle pokynů.</p><a className="privacy-inline-link" href="/profile">Otevřít můj účet</a></section>
 <section className="privacy-section"><h2>Bez přihlášení</h2><p>O smazání účtu můžeš požádat správce Radka Pešáka e-mailem. Uveď e-mail registrovaného účtu, nikoli heslo. Správce ověří oprávnění k účtu a žádost vyřídí zpravidla do měsíce.</p><a className="privacy-inline-link" href={`mailto:${email}?subject=${encodeURIComponent("Žádost o smazání účtu – Dolní Lhota v pohybu")}`}>Požádat o smazání účtu</a><p>{email}</p></section>
 <section className="privacy-section"><h2>Co se odstraní</h2><p>Odstraní se účet, profil a osobní aktivity včetně souvisejících fotografií. Některé údaje mohou zůstat v historii komunity, zálohách či provozních záznamech podle účelu a právních povinností. Dokončení úklidu souborů může probíhat následně. Lokální data v telefonu lze odstranit také v nastavení aplikace nebo jejím odinstalováním.</p><a className="privacy-inline-link" href="/privacy">Ochrana osobních údajů</a></section>
 </article></main>;
}
