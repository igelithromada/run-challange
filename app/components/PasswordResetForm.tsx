"use client";
import {useEffect,useRef,useState,type FormEvent} from "react";
import Link from "next/link";
import {ArrowLeft,CheckCircle2,Eye,EyeOff,KeyRound} from "lucide-react";
import {verifyPasswordResetCode} from "firebase/auth";
import {auth} from "../lib/firebase";
import {resetCodeFromFragment} from "../lib/passwordResetLink";
import RouteLogo from "./RouteLogo";

type State="checking"|"ready"|"invalid"|"success"|"unavailable";
function errorCode(error:unknown){return error&&typeof error==="object"&&"code" in error?error.code:undefined;}
const invalidCode=(error:unknown)=>["auth/expired-action-code","auth/invalid-action-code","auth/user-disabled","auth/user-not-found"].includes(String(errorCode(error)));

export default function PasswordResetForm(){
 const [state,setState]=useState<State>("checking");
 const [email,setEmail]=useState("");
 const [password,setPassword]=useState("");
 const [confirmation,setConfirmation]=useState("");
 const [show,setShow]=useState(false);
 const [showConfirmation,setShowConfirmation]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState("");
 const [attempt,setAttempt]=useState(0);
 const codeRef=useRef<string|null>(null);
 const captured=useRef(false);
 const saving=useRef(false);
 useEffect(()=>{
  let active=true;
  if(!captured.current){
   captured.current=true;
   codeRef.current=resetCodeFromFragment(window.location.hash);
   // No reset token in navigation history after the page reads it.
   window.history.replaceState(window.history.state,"",window.location.pathname);
  }
  const code=codeRef.current;
  if(!code){setState("invalid");return;}
  auth.languageCode="cs";
  verifyPasswordResetCode(auth,code).then(address=>{
   if(active){setEmail(address);setState("ready");}
  }).catch(reason=>{
   if(active)setState(invalidCode(reason)?"invalid":"unavailable");
  });
  return()=>{active=false;};
 },[attempt]);

 async function submit(event:FormEvent){
  event.preventDefault();
  if(saving.current||!codeRef.current||state!=="ready")return;
  setError("");
  if(password.length<6||password.length>128){setError("Heslo musí mít 6 až 128 znaků.");return;}
  if(password!==confirmation){setError("Hesla se neshodují.");return;}
  saving.current=true;setBusy(true);
  try{
   const response=await fetch("/api/password-reset/confirm",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:codeRef.current,password})});
   const result=await response.json().catch(()=>({}));
   if(!response.ok||result.ok!==true){
    if(result.code==="invalid-link"){codeRef.current=null;setPassword("");setConfirmation("");setEmail("");setState("invalid");}
    else setError(typeof result.error==="string"?result.error:"Heslo se nepodařilo změnit. Zkus to znovu.");
    return;
   }
   codeRef.current=null;setPassword("");setConfirmation("");setEmail("");setState("success");
  }catch(reason){
   if(invalidCode(reason)){codeRef.current=null;setPassword("");setConfirmation("");setEmail("");setState("invalid");}
   else if(errorCode(reason)==="auth/weak-password"||errorCode(reason)==="auth/password-does-not-meet-requirements")setError("Zvol silnější heslo.");
   else setError("Heslo se nepodařilo změnit. Zkus to znovu.");
  }finally{saving.current=false;setBusy(false);}
 }

 return <main className="auth-page"><section className="auth-card" aria-labelledby="reset-title">
  <Link href="/login" className="auth-to-landing"><ArrowLeft size={17} aria-hidden="true"/> Zpět na přihlášení</Link>
  <div className="auth-brand"><RouteLogo className="auth-brand-mark"/><div><strong>Dolní Lhota</strong><span className="auth-brand-tagline">v pohybu</span></div></div>
  <div className="auth-heading"><h1 id="reset-title">{state==="success"?"Heslo bylo změněno":"Obnovení hesla"}</h1>
   {state==="checking"?<p role="status">Ověřuji odkaz…</p>:state==="ready"?<p style={{overflowWrap:"anywhere"}}>Nastav nové heslo pro <strong>{email}</strong>.</p>:state==="invalid"?<p role="alert">Odkaz už není platný nebo byl použit. Vyžádej si nový e-mail.</p>:state==="unavailable"?<p role="alert">Odkaz se nepodařilo ověřit. Zkontroluj připojení.</p>:<p role="status"><CheckCircle2 size={20} aria-hidden="true"/> Nyní se můžeš přihlásit novým heslem.</p>}
  </div>
  {state==="ready"&&<form className="auth-form" onSubmit={submit}>
   {error&&<p className="auth-feedback auth-feedback-error" role="alert">{error}</p>}
   <div className="auth-password-field"><label htmlFor="reset-password"><span>Nové heslo</span></label><div className="auth-password-control"><input id="reset-password" name="password" type={show?"text":"password"} autoComplete="new-password" minLength={6} maxLength={128} value={password} onChange={e=>setPassword(e.target.value)} disabled={busy} required/><button type="button" className="auth-password-toggle" onClick={()=>setShow(x=>!x)} aria-label={show?"Skrýt heslo":"Zobrazit heslo"} aria-pressed={show}>{show?<EyeOff size={20}/>:<Eye size={20}/>}</button></div></div>
   <div className="auth-password-field"><label htmlFor="reset-confirmation"><span>Zopakuj nové heslo</span></label><div className="auth-password-control"><input id="reset-confirmation" name="passwordConfirmation" type={showConfirmation?"text":"password"} autoComplete="new-password" minLength={6} maxLength={128} value={confirmation} onChange={e=>setConfirmation(e.target.value)} disabled={busy} required/><button type="button" className="auth-password-toggle" onClick={()=>setShowConfirmation(x=>!x)} aria-label={showConfirmation?"Skrýt potvrzení hesla":"Zobrazit potvrzení hesla"} aria-pressed={showConfirmation}>{showConfirmation?<EyeOff size={20}/>:<Eye size={20}/>}</button></div></div>
   <button type="submit" className="auth-primary" disabled={busy}><KeyRound size={18}/>{busy?"Ukládám…":"Nastavit nové heslo"}</button>
  </form>}
  {state==="invalid"&&<div className="auth-form"><Link href="/login?reset=1" className="auth-primary">Vyžádat nový odkaz</Link></div>}
  {state==="unavailable"&&<div className="auth-form"><button type="button" className="auth-primary" onClick={()=>{setState("checking");setAttempt(n=>n+1);}}>Zkusit znovu</button></div>}
  {state==="success"&&<div className="auth-form"><Link href="/login" className="auth-primary">Přihlásit se</Link></div>}
 </section></main>;
}
