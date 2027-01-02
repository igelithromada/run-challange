"use client";
import Image from "next/image";

import { useState } from "react";
import { useRouter } from "next/navigation";
import BackButton from "../../components/BackButton";
import Navbar from "../../components/Navbar";
import Sidebar from "../../components/Sidebar";
import RouteLogo from "../../components/RouteLogo";
import useAdminGuard from "../../lib/useAdminGuard";
import styles from "./logo.module.css";

export default function AdminLogoPage() {
  const [menu, setMenu] = useState(false);
  const router = useRouter();
  const access = useAdminGuard();

  return <>
    <Navbar title="Logo" onMenuClick={() => setMenu(true)} onHomeClick={() => router.push("/app")} />
    <Sidebar visible={menu} onClose={() => setMenu(false)} />
    <main className="container">
      {access !== "allowed" ? <div className="tile" role="status">{access === "loading" ? "Ověřuji administrátorská oprávnění…" : "Přístup je pouze pro administrátory."}</div> : <>
        <h1 className="sr-only">Logo</h1>
        <BackButton href="/admin?section=settings">Zpět do administrace</BackButton>
        <div className={styles.grid}>
          <section className={`tile ${styles.card} ${styles.mainCard}`}>
            <h2>Logo aplikace</h2>
            <div className={styles.lockup} aria-label="Dolní Lhota v pohybu">
              <RouteLogo className={styles.mark}/>
              <div><strong>Dolní Lhota</strong><span>v pohybu</span></div>
            </div>
          </section>
          <section className={`tile ${styles.card}`}>
            <h2>Ikona na ploše</h2>
            {/* Same generated image as the install manifest, without a separate mockup. */}
            <Image unoptimized className={styles.appIcon} src="/lhota-launch-512.png" alt="Ikona aplikace Dolní Lhota v pohybu" width={160} height={160}/>
          </section>
          <section className={`tile ${styles.card}`}>
            <h2>Logo v e-mailech</h2>
            <div className={styles.emailBrand}>
              <Image unoptimized src="/lhota-email-logo-mono.png" alt="Logo Dolní Lhota v pohybu" width={110} height={84}/>
              <strong>Dolní Lhota</strong><span>v pohybu</span>
            </div>
          </section>
        </div>
      </>}
    </main>
  </>;
}

