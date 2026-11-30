"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import Navbar from "../../components/Navbar";
import Sidebar from "../../components/Sidebar";
import styles from "./preview.module.css";

type Concept = "pin" | "course";

const concepts: { id: Concept; title: string; description: string }[] = [
  { id: "pin", title: "Cíl v Lhotě", description: "Erb ve špendlíku označuje cíl klikaté trasy." },
  { id: "course", title: "Napříč Lhotou", description: "Trasa protíná štít od startovního kruhu až k cílovému praporku." },
];

function Mark({ concept }: { concept: Concept }) {
  const course = "M12 85 30 69 Q32 67 35 68 L55 76 Q59 78 62 74 L73 58 Q76 54 80 55 L91 58 Q94 59 97 55 L112 37";
  return <svg className={styles.mark} viewBox="0 0 128 112" aria-hidden="true" focusable="false">
    {concept === "pin" ? <>
      <path d="M11 88 27 72 Q30 69 34 71 L47 78 Q51 81 47 85 L39 93 Q36 97 41 98 L60 102 Q64 103 67 99 L87 74"
        fill="none" stroke="#66e1d8" strokeWidth="4.8" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="11" cy="88" r="5" fill="#142e43" stroke="#66e1d8" strokeWidth="4" />
      <path d="M87 76 C80 65 59 49 59 33 A28 28 0 1 1 115 33 C115 49 94 66 87 76Z"
        fill="#1c4856" stroke="#66e1d8" strokeWidth="4.5" strokeLinejoin="round" />
      <image href="/lhota-icon.svg" x="69" y="14" width="36" height="41" />
    </> : <>
      <image href="/lhota-icon.svg" x="8" y="3" width="101" height="101" />
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d={course} fill="none" stroke="#142e43" strokeWidth="10" />
        <path d={course} fill="none" stroke="#66e1d8" strokeWidth="4.6" />
        <circle cx="12" cy="85" r="5" fill="#142e43" stroke="#66e1d8" strokeWidth="3.6" />
        <path d="M112 37V18" stroke="#66e1d8" strokeWidth="3.5" />
        <path d="M112 17 126 21 112 27Z" fill="#66e1d8" />
      </g>
    </>}
  </svg>;
}

export default function LogoProposals() {
  const [menu, setMenu] = useState(false);
  const router = useRouter();
  return <>
    <Navbar title="Návrhy loga" onMenuClick={() => setMenu(true)} onHomeClick={() => router.push("/")} />
    <Sidebar visible={menu} onClose={() => setMenu(false)} />
    <main className="container">
      <h1 className="sr-only">Návrhy loga</h1>
      <Link className={styles.back} href="/settings"><ArrowLeft size={18} /> Zpět do nastavení</Link>
      <div className={styles.grid}>{concepts.map(({ id, title, description }) =>
        <section key={id} className={styles.card}>
          <h2>{title}</h2>
          <div className={styles.lockup} aria-label="Dolní Lhota v pohybu">
            <Mark concept={id} />
            <div className={styles.wordmark}><strong>Dolní Lhota</strong><em>v pohybu</em></div>
          </div>
          <p>{description}</p>
          <div className={styles.sample}><span className={styles.icon} aria-hidden="true"><Mark concept={id} /><b>Dolní Lhota v pohybu</b></span>Ikona na ploše</div>
        </section>
      )}</div>
    </main>
  </>;
}
