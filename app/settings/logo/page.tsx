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

function BoundaryLogo({mono=false,icon=false,labels=false}:{mono?:boolean;icon?:boolean;labels?:boolean}) {
 const c=mono?"currentColor":"var(--logo-accent, #66e1d8)";
 return <svg viewBox={icon?"0 0 640 640":"0 0 390 145"} role="img" aria-label="Dolní Lhota v pohybu" style={{width:"100%",height:"auto",display:"block",background:"transparent",color:"var(--ui-text)"}}>
 <g transform={icon?"translate(28 118)":"translate(7 13) scale(.26)"}>
 <path d="M185 365 L210 340 232 352 247 338 267 349 287 340 307 347 330 329 349 350 345 379 358 397 385 403 398 368 426 355 461 348 482 342 515 353 535 350 548 311 550 287 530 261 507 250 500 232 465 230 470 207 453 207 506 194 517 169 500 140 528 154 550 111 557 80 569 57 423 27 411 28 407 54 386 49 357 33 283 22 261 26 240 15 222 0 91 164 76 174 62 152 15 213 36 219 72 216 68 232 103 249 107 264 133 268 127 296 149 302 155 273 177 265 200 279 195 333 Z" fill="none" stroke="currentColor" strokeWidth="11" strokeLinejoin="round" strokeLinecap="round"/>
 <g transform="translate(323 188) scale(.30) translate(-448 -486)" fill="none" stroke="currentColor" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round"><path d="M197 205H698L686 531C682 672 574 767 448 767S216 670 210 531Z"/><path d="M209 484H372M572 484H688" strokeWidth="15"/><path d="M333 256Q357 260 380 275C423 249 462 248 501 251Q497 291 482 325Q545 325 602 347C587 505 521 620 361 694C380 574 382 467 348 323L357 327Q350 292 333 256Z"/><path d="M380 275C409 404 410 558 361 694"/></g>
 <circle cx="185" cy="365" r="16" fill="var(--hierarchy-card)" stroke={c} strokeWidth="9"/><circle cx="330" cy="329" r="16" fill={c} stroke="var(--hierarchy-card)" strokeWidth="3"/>
 {(!icon||labels)&&<g fill={c} fontFamily="Arial,sans-serif" fontSize="29" fontWeight="700" textAnchor="middle"><text x="185" y="416">START</text><text x="305" y="394">CÍL</text></g>}
 </g>{!icon&&<g fontFamily="Arial,sans-serif" fontSize="29" fontWeight="700"><text x="175" y="63" fill="currentColor">Dolní Lhota</text><text x="175" y="98" fill={c}>v pohybu</text></g>}</svg>;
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
      <div className={styles.grid}><section className={styles.card}><h2>Hranice obce – dvoubarevné logo</h2><BoundaryLogo /></section><section className={styles.card}><h2>Hranice obce – bílé logo</h2><BoundaryLogo mono /></section><section className={styles.card}><h2>Samostatná ikona</h2><div style={{maxWidth:180,margin:"auto"}}><BoundaryLogo icon /></div></section><section className={styles.card}><h2>Bílá ikona bez textu</h2><div style={{maxWidth:220,margin:'auto'}}><BoundaryLogo mono icon /></div></section><section className={styles.card}><h2>Bílá ikona – START a CÍL</h2><div style={{maxWidth:220,margin:'auto'}}><span className="app-crest brand-preview" role="img" aria-label="Dolní Lhota v pohybu – START a CÍL" /></div></section>{concepts.map(({ id, title, description }) =>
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
