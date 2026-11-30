"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowLeft } from "lucide-react";
import Navbar from "../../components/Navbar";
import Sidebar from "../../components/Sidebar";
import styles from "./preview.module.css";

const concepts = [
  { title: "Jedna trasa", description: "Trasa kopíruje oblouk štítu a stoupá vzhůru.", joined: false },
  { title: "Společná cesta", description: "Dvě cesty z různých míst se u erbu spojí v jednu.", joined: true },
];

function Mark({ joined }: { joined: boolean }) {
  return <svg className={styles.mark} viewBox="0 0 126 120" aria-hidden="true" focusable="false">
    <image href="/lhota-icon.svg" x="12" y="4" width="100" height="100" />
    <g fill="none" stroke="#66e1d8" strokeWidth="4.5" strokeLinecap="round" strokeLinejoin="round">
      {joined ? <>
        <path d="M7 87 C23 87 30 106 58 106 S97 96 118 75" />
        <path d="M15 114 C31 114 40 106 58 106" />
      </> : <>
        <path d="M20 89 C38 108 60 113 82 103 S107 84 118 72" />
        <circle cx="20" cy="89" r="4" fill="#66e1d8" stroke="none" />
      </>}
    </g>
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
      <div className={styles.grid}>{concepts.map(({ title, description, joined }) =>
        <section key={title} className={styles.card}>
          <h2>{title}</h2>
          <div className={styles.lockup} aria-label="Dolní Lhota v pohybu">
            <Mark joined={joined} />
            <div className={styles.wordmark}><strong>Dolní Lhota</strong><em>v pohybu</em></div>
          </div>
          <p>{description}</p>
          <div className={styles.sample}><span className={styles.icon} aria-hidden="true"><Mark joined={joined} /><b>Dolní Lhota v pohybu</b></span>Ikona na ploše</div>
        </section>
      )}</div>
    </main>
  </>;
}
