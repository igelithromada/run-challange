"use client";
import {useEffect,useState} from "react";
import {Download, RefreshCw} from "lucide-react";
import {useRouter} from "next/navigation";
import {onAuthStateChanged} from "firebase/auth";
import {auth} from "../lib/firebase";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";

type Release={version:string;versionCode:number;bytes:number;url:string;stableSigning:boolean};
const releasesPage="https://github.com/igelithromada/run-challange/releases/tag/android-test";

export default function AndroidDownload(){
 const router=useRouter();
 const [signedIn,setSignedIn]=useState(false);
 const [menu,setMenu]=useState(false);
 useEffect(()=>onAuthStateChanged(auth,user=>{setSignedIn(!!user);if(!user)setMenu(false);}),[]);
 const [release,setRelease]=useState<Release|null>(null);
 const [loading,setLoading]=useState(true);
 const [failed,setFailed]=useState(false);
 const [revision,setRevision]=useState(0);
 useEffect(()=>{
   let active=true;const ctrl=new AbortController();
   void fetch("/api/android/latest",{signal:ctrl.signal}).then(async res=>{
     if(!res.ok)throw new Error("Release unavailable");
     const data=await res.json() as Release;
     if(!data.url||!data.version)throw new Error("Bad response");
     if(active)setRelease(data);
   }).catch(()=>{if(active)setFailed(true);}).finally(()=>{if(active)setLoading(false);});
   return()=>{active=false;ctrl.abort();};
 },[revision]);
 return <>
   <Navbar title="Aplikace pro Android" onHomeClick={()=>router.push(signedIn?"/app":"/")} onMenuClick={signedIn?()=>setMenu(true):undefined}/>
   {signedIn&&<Sidebar visible={menu} onClose={()=>setMenu(false)}/>}
   <main className="container about-page android-page">
     <section className="tile android-install-card" aria-labelledby="android-install-title">
       <h1 id="android-install-title">Instalace aplikace</h1>
       {release&&<>
         <p className="android-release"><strong>{release.version}</strong> · {(release.bytes/1_000_000).toLocaleString("cs-CZ",{maximumFractionDigits:1})} MB</p>
         <a className="run-primary-button" href={release.url}><Download size={19}/> Stáhnout APK</a>
       </>}
       {loading&&!release&&<p role="status">Zjišťuji aktuální verzi…</p>}
       {failed&&<><p role="status">Informace o nejnovější verzi se nepodařilo načíst.</p><a className="run-secondary-button" href={releasesPage}>Otevřít stránku se stažením</a><button type="button" className="run-secondary-button" onClick={()=>{setLoading(true);setFailed(false);setRevision(i=>i+1);}}><RefreshCw size={17}/> Zkusit znovu</button></>}
       <ol className="android-install-steps">
         <li>Stáhni soubor APK a otevři ho.</li>
         <li>Pokud Android požádá o povolení instalace z tohoto zdroje, povol ji pro tuto instalaci. Po dokončení můžeš povolení zase vypnout.</li>
         <li>Nainstaluj nebo aktualizuj aplikaci.</li>
       </ol>
       <p className="android-install-note">Pokud aktualizace vyžaduje odinstalování staré verze, nejdřív ulož rozpracované aktivity.</p>
     </section>
   </main>
 </>;
}

