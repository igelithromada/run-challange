"use client";
import {useEffect,useState} from "react";
import {Download, Smartphone, RefreshCw} from "lucide-react";
import BackButton from "../components/BackButton";
import RouteLogo from "../components/RouteLogo";

type Release={version:string;versionCode:number;bytes:number;url:string;stableSigning:boolean};
const releasesPage="https://github.com/igelithromada/run-challange/releases/tag/android-test";

export default function AndroidDownload(){
 const [release,setRelease]=useState<Release|null>(null);
 const [loading,setLoading]=useState(true);
 const [failed,setFailed]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
   let active=true;const ctrl=new AbortController();
   setLoading(true);setFailed(false);
   void fetch("/api/android/latest",{signal:ctrl.signal}).then(async res=>{
     if(!res.ok)throw new Error("Release unavailable");
     const data=await res.json() as Release;
     if(!data.url||!data.version)throw new Error("Bad response");
     if(active)setRelease(data);
   }).catch(()=>{if(active)setFailed(true);}).finally(()=>{if(active)setLoading(false);});
   return()=>{active=false;ctrl.abort();};
 },[revision]);
 return <main className="container about-page">
   <BackButton href="/app">Zpět do aplikace</BackButton>
   <section className="tile about-project">
     <header className="about-project-header"><RouteLogo className="project-brand"/><h1>Aplikace pro Android</h1><p>Dolní Lhota v pohybu</p></header>
     <section className="about-project-section">
       <h2><Smartphone size={21} aria-hidden="true"/> Nejnovější verze</h2>
       {release&&<>
         <p><strong>{release.version}</strong> · { (release.bytes/1_000_000).toLocaleString("cs-CZ",{maximumFractionDigits:1}) } MB</p>
         <a className="run-primary-button" href={release.url}><Download size={19}/> Stáhnout APK</a>
         {!release.stableSigning&&<p>Testovací verze může při aktualizaci vyžadovat odinstalování předchozí aplikace. Nejdříve ulož rozpracované aktivity.</p>}
         {release.stableSigning&&<p>Při první instalaci verze s novým podpisem může být nutné odinstalovat starou testovací aplikaci. Další verze se stejným podpisem lze aktualizovat přímo.</p>}
       </>}
       {loading&&!release&&<p role="status">Zjišťuji aktuální verzi…</p>}
       {failed&&<><p role="status">Informace o nejnovější verzi se nepodařilo načíst.</p><a className="run-secondary-button" href={releasesPage}>Otevřít stránku se stažením</a><button type="button" className="run-secondary-button" onClick={()=>setRevision(i=>i+1)}><RefreshCw size={17}/> Zkusit znovu</button></>}
     </section>
     <section className="about-project-section">
       <h2>Instalace</h2>
       <p>Stáhni soubor APK a otevři ho. Pokud Android požádá o povolení instalace z tohoto zdroje, potvrď ho pouze pro toto stažení. Poté aplikaci nainstaluj nebo aktualizuj.</p>
       <p>Na této stránce je vždy poslední zveřejněná verze. Účet i uložené aktivity zůstávají v aplikaci.</p>
     </section>
   </section>
 </main>;
}
