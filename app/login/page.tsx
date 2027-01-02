"use client";

import { type FormEvent, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Eye, EyeOff, KeyRound, LogIn, UserPlus } from "lucide-react";
import { useRouter } from "next/navigation";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../lib/firebase";
import PrivacyLink from "../components/PrivacyLink";
import RouteLogo from "../components/RouteLogo";
import Link from "next/link";
import { PRIVACY_CONTACT_EMAIL } from "../lib/privacyContact";
import { REGISTRATION_CONTACT_HREF } from "../lib/registrationContact";
import { safeAppDestination } from "../lib/entryNavigation";
import {TERMS_VERSION,PRIVACY_VERSION} from "../lib/legalVersions";

type View = "login" | "reset" | "question" | "register";

const RESET_DEFAULT_SENDER = PRIVACY_CONTACT_EMAIL;

function authCode(error: unknown) {
  return error && typeof error === "object" && "code" in error ? error.code : undefined;
}


export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [heslo, setHeslo] = useState("");
  const [potvrzeniHesla, setPotvrzeniHesla] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmation, setShowConfirmation] = useState(false);
  const [existingAccount, setExistingAccount] = useState(false);
  const [answer, setAnswer] = useState("");
  const [question, setQuestion] = useState("");
  const [questionFailed, setQuestionFailed] = useState(false);
  const [questionReload, setQuestionReload] = useState(0);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [resetAddress, setResetAddress] = useState("");
  const [view, setView] = useState<View>(() => {
    if(typeof window==="undefined")return "login";
    const query=new URLSearchParams(window.location?.search||"");
    return query.get("register")==="1"?"question":query.get("reset")==="1"?"reset":"login";
  });
  const [busy, setBusy] = useState(false);
  const [legalAccepted,setLegalAccepted]=useState(false);
  const router = useRouter();
  const inFlight = useRef(false);

  useEffect(() => {
    try {
      if (sessionStorage.getItem("dolni-lhota-registration-required") === "true") {
        sessionStorage.removeItem("dolni-lhota-registration-required");
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume the one-time session storage redirect message after hydration.
        setError("Účet nemá dokončenou registraci v aplikaci. Obrať se na správce.");
      }
      if (sessionStorage.getItem("dolni-lhota-blocked") === "true") {
        sessionStorage.removeItem("dolni-lhota-blocked");
        setError("Tento účet je zablokovaný. Obrať se na správce aplikace.");
      }
    } catch {}
  }, []);

  const requestScopeKey = JSON.stringify([view,questionReload]);
  const [requestScope, setRequestScope] = useState(requestScopeKey);
  if (requestScope !== requestScopeKey) {
    setRequestScope(requestScopeKey);
    setQuestion("");
    setQuestionFailed(false);
  }
  useEffect(() => {
    if (view !== "question") return;
    let active = true;
    void (async () => {
      try {
        const response = await fetch("/api/registration-code", { cache: "no-store" });
        const result = await response.json();
        if (!response.ok || typeof result.question !== "string" || !result.question.trim()) throw new Error("Question unavailable");
        if (active) setQuestion(result.question);
      } catch {
        if (active) setQuestionFailed(true);
      }
    })();
    return () => { active = false; };
  }, [view, questionReload]);

  function switchView(next: View) {
    if (inFlight.current) return;
    setError("");
    setMessage("");
    setResetAddress("");
    setExistingAccount(false);
    setShowPassword(false);
    setShowConfirmation(false);
    setHeslo("");
    setPotvrzeniHesla("");
    setLegalAccepted(false);
    if (next === "login" || next === "question") { setAnswer(""); setQuestion(""); setQuestionFailed(false); }
    setView(next);
  }

  async function submit(event: FormEvent, action: () => Promise<void>) {
    event.preventDefault();
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError("");
    setMessage("");
    setExistingAccount(false);
    setShowPassword(false);
    setShowConfirmation(false);
    try {
      await action();
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const handleLogin = (event: FormEvent) => submit(event, async () => {
    try {
      await signInWithEmailAndPassword(auth, email.trim(), heslo);
      router.replace(safeAppDestination(typeof window === "undefined" ? null : new URLSearchParams(window.location?.search || "").get("next")));
    } catch (error) {
      switch (authCode(error)) {
        case "auth/invalid-credential":
        case "auth/invalid-login-credentials":
        case "auth/wrong-password":
        case "auth/user-not-found":
          setError("Nesprávný e-mail nebo heslo.");
          break;
        case "auth/invalid-email":
          setError("E-mail nemá platný formát.");
          break;
        case "auth/network-request-failed":
          setError("Zkontroluj připojení a zkus se přihlásit znovu.");
          break;
        case "auth/too-many-requests":
          setError("Příliš mnoho pokusů o přihlášení. Zkus to později.");
          break;
        case "auth/user-disabled":
          setError("Tento účet je zablokovaný. Obrať se na správce aplikace.");
          break;
        default:
          setError("Přihlášení se nepodařilo. Zkus to později.");
      }
    }
  });

  const handleForgotPassword = (event: FormEvent) => submit(event, async () => {
    const address = email.trim().toLowerCase();
    try {
      const response=await fetch("/api/password-reset",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({email:address})}).catch(()=>{throw {code:"auth/network-request-failed"};});
      const result=await response.json().catch(()=>({}));
      if(response.status===429)throw {code:"auth/too-many-requests"};
      if(response.status===400)throw {code:"auth/invalid-email"};
      if(response.status===503)throw {code:"reset/unavailable"};
      if(!response.ok||result.ok!==true||result.delivery!=="resend")throw new Error("Reset request failed");
      setResetAddress(address);
    } catch (error) {
      switch (authCode(error)) {
        case "reset/unavailable":
          setError("Obnovení hesla je dočasně nedostupné. Zkus to později nebo kontaktuj správce.");
          break;
        case "auth/invalid-email":
          setError("E-mail nemá platný formát.");
          break;
        case "auth/too-many-requests":
          setError("Příliš mnoho pokusů o obnovení hesla. Zkus to později.");
          break;
        case "auth/network-request-failed":
          setError("Zkontroluj připojení a požádej o odkaz znovu.");
          break;
        default:
          setError("Odkaz pro obnovení se nepodařilo odeslat. Zkus to znovu.");
      }
    }
  });

  const handleCheckAnswer = (event: FormEvent) => submit(event, async () => {
    const submitted = answer.trim();
    if (!submitted || submitted.length > 128) {
      setError("Napiš prosím odpověď na otázku.");
      return;
    }
    try {
      const response = await fetch("/api/registration-code", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ answer: submitted }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.ok && result.valid === true) {
        setView("register");
      } else if (response.status === 429) {
        setError("Příliš mnoho pokusů. Zkus to později.");
      } else if (response.status === 503) {
        setError("Registrace je dočasně nedostupná. Zkus to později.");
      } else if (response.status === 403 || response.status === 400) {
        if (typeof result.question === "string" && result.question !== question) {
          setQuestion(result.question);
          setAnswer("");
          setError("Otázka se změnila. Odpověz prosím znovu.");
        } else {
          setError("To není správná odpověď. Zkus to ještě jednou.");
        }
      } else {
        setError("Odpověď se nepodařilo ověřit. Zkus to prosím znovu.");
      }
    } catch {
      setError("Odpověď se nepodařilo ověřit. Zkontroluj připojení k internetu.");
    }
  });

  const handleRegister = (event: FormEvent) => submit(event, async () => {
    if(!legalAccepted){setError("Nejprve potvrď podmínky používání a seznámení s ochranou osobních údajů.");return;}
    if (heslo.length < 6 || heslo.length > 128) {
      setError("Heslo musí mít 6 až 128 znaků.");
      return;
    }
    if (heslo !== potvrzeniHesla) {
      setError("Hesla se neshodují.");
      return;
    }
    const address = email.trim();
    try {
      const response = await fetch("/api/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: address, password: heslo, answer: answer.trim(), signIn: "password", legalAcceptance:{termsAccepted:true,privacyAcknowledged:true,termsVersion:TERMS_VERSION,privacyVersion:PRIVACY_VERSION} }),
      });
      const result = await response.json().catch(() => ({}));
      if (response.status === 403) {
        setAnswer("");
        setHeslo("");
        setPotvrzeniHesla("");
        setQuestion("");
        setView("question");
        setLegalAccepted(false);
        setError("Otázka nebo odpověď se změnila. Odpověz prosím znovu.");
        return;
      }
      if (response.status === 409) {
        setExistingAccount(true);
        setError("Účet s tímto e-mailem už existuje. Přihlas se nebo si obnov heslo.");
        return;
      }
      if (!response.ok || result.ok !== true) {
        setError(typeof result.error === "string" ? result.error : "Registrace se nepodařila. Zkus to prosím znovu.");
        return;
      }
    } catch {
      setError("Výsledek registrace se nepodařilo ověřit. Zkontroluj připojení. Pokud byl účet vytvořen, můžeš se rovnou přihlásit.");
      return;
    }

    setAnswer("");
    setHeslo("");
    setPotvrzeniHesla("");
    try {
      await signInWithEmailAndPassword(auth, address, heslo);
      router.replace(safeAppDestination(typeof window === "undefined" ? null : new URLSearchParams(window.location?.search || "").get("next")));
    } catch {
      setView("login");
      setMessage("Účet je vytvořený. Přihlas se svým e-mailem a heslem.");
    }
  });

  return (
    <main className="auth-page">
      <section className="auth-card" aria-labelledby="auth-title">
        <Link href="/" className="auth-to-landing"><ArrowLeft size={17} aria-hidden="true"/> Zpět na úvod</Link>
        <div className="auth-brand">
          <RouteLogo className="auth-brand-mark"/>
          <div>
            <strong>Dolní Lhota</strong>
            <span className="auth-brand-tagline">v pohybu</span>
          </div>
        </div>

        <div className="auth-heading">
          <h1 id="auth-title">
            {view === "login" ? "Vítej zpět" : view === "reset" ? (resetAddress ? "Zkontroluj e-mail" : "Obnovení hesla") : view === "question" ? "Přidej se k nám" : "Vytvořit účet"}
          </h1>
          <p>
            {view === "login"
              ? "Přihlas se a pokračuj ve svých aktivitách."
              : view === "reset"
                ? (resetAddress ? "Žádost o obnovení hesla byla přijata." : busy ? "Odesílám žádost o obnovení hesla…" : "Zadej e-mail, se kterým ses registroval/a.")
              : view === "question"
                ? "Projekt je určený hlavně pro občany Dolní Lhoty. Proto tě před registrací čeká krátká otázka o naší obci."
                : "Už jen pár údajů a můžeš se přidat k nám."}
          </p>
        </div>

        {error && <p className="auth-feedback auth-feedback-error" role="alert">{error}</p>}
        {message && <p className="auth-feedback" role="status">{message}</p>}
        {existingAccount && <div className="auth-form"><button type="button" className="auth-secondary" onClick={() => switchView("login")}>Přejít na přihlášení</button><button type="button" className="auth-secondary" onClick={() => switchView("reset")}>Obnovit heslo</button></div>}

        {view === "login" && (
          <form className="auth-form" onSubmit={handleLogin}>
            <label><span>E-mail</span><input name="email" type="email" maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
            <div className="auth-password-field"><label htmlFor="auth-password"><span>Heslo</span></label><div className="auth-password-control"><input name="password" id="auth-password" type={showPassword ? "text" : "password"} autoComplete="current-password" value={heslo} onChange={e => setHeslo(e.target.value)} required /><button type="button" aria-label={showPassword ? "Skrýt heslo" : "Zobrazit heslo"} aria-pressed={showPassword} onClick={()=>setShowPassword(value=>!value)} className="auth-password-toggle">{showPassword ? <EyeOff size={20}/> : <Eye size={20}/>}</button></div></div>
            <button type="submit" className="auth-primary" disabled={busy}><LogIn size={18} /> {busy ? "Přihlašuji…" : "Přihlásit"}</button>
            <button type="button" className="auth-secondary auth-quiet-action" onClick={() => switchView("reset")} disabled={busy}>Zapomněl jsem heslo</button>
            <button type="button" className="auth-link-button" disabled={busy} onClick={() => switchView("question")}>Nemáš účet? <strong>Přidat se k nám</strong></button>
          </form>
        )}

        {view === "reset" && (resetAddress ? (
          <div className="auth-form">
            <div className="auth-feedback" role="status" style={{overflowWrap:"anywhere"}}>
              Odkaz pro nastavení nového hesla hledej ve schránce <strong>{resetAddress}</strong>.
              <p>Odesílatel: <strong>{RESET_DEFAULT_SENDER}</strong></p>
              Pokud zpráva nepřijde, zkontroluj složku Spam a správnost e-mailu.
            </div>
            <button type="button" className="auth-primary" onClick={() => switchView("login")}><ArrowLeft size={16} /> Zpět na přihlášení</button>
            <button type="button" className="auth-secondary auth-quiet-action" onClick={() => switchView("reset")}>Zkusit znovu nebo změnit e-mail</button>
          </div>
        ) : (
          <form className="auth-form" onSubmit={handleForgotPassword}>
            <label><span>E-mail</span><input name="email" type="email" maxLength={254} autoComplete="email" autoCapitalize="none" disabled={busy} value={email} onChange={e => { setEmail(e.target.value); setError(""); }} required /></label>
            <button type="submit" className="auth-primary" disabled={busy}><KeyRound size={18} /> {busy ? "Odesílám…" : "Poslat odkaz pro obnovení"}</button>
            <button type="button" className="auth-link-button" disabled={busy} onClick={() => switchView("login")}><ArrowLeft size={16} /> Zpět na přihlášení</button>
          </form>
        ))}

        {view === "question" && (
          <form className="auth-form" onSubmit={handleCheckAnswer}>
            {question ? <p className="auth-registration-question" id="registration-question">{question}</p> : questionFailed ? <div role="status">Otázku se nepodařilo načíst. <button type="button" className="auth-link-button" onClick={() => setQuestionReload(value => value + 1)}>Zkusit znovu</button></div> : <p role="status">Načítám otázku…</p>}
            <label><span>Odpověď</span><input name="registrationAnswer" type="text" autoComplete="off" maxLength={128} value={answer} onChange={e => { setAnswer(e.target.value); setError(""); }} aria-describedby={question ? "registration-question" : undefined} disabled={busy || !question} required /></label>
            <button type="submit" className="auth-primary" disabled={busy || !question || !answer.trim()}> {busy ? "Ověřuji…" : "Pokračovat"} <ArrowRight size={18}/></button>
            <p className="auth-registration-help">Potřebuješ poradit? Napiš nám na <a href={REGISTRATION_CONTACT_HREF}>{PRIVACY_CONTACT_EMAIL}</a>.</p>
            <button type="button" className="auth-link-button" disabled={busy} onClick={() => switchView("login")}><ArrowLeft size={16} /> Zpět na přihlášení</button>
          </form>
        )}

        {view === "register" && (
          <form className="auth-form" onSubmit={handleRegister}>
            <p>Tvoje aktivity a přiložené fotky uvidí ostatní přihlášení členové komunity. Výchozí přezdívka vzniká z části e-mailu před zavináčem; později ji lze změnit.</p>
            <label><span>E-mail</span><input name="email" type="email" maxLength={254} autoComplete="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
            <div className="auth-password-field"><label htmlFor="auth-password"><span>Heslo</span></label><div className="auth-password-control"><input name="password" id="auth-password" type={showPassword ? "text" : "password"} autoComplete="new-password" minLength={6} maxLength={128} value={heslo} onChange={e => setHeslo(e.target.value)} required /><button type="button" aria-label={showPassword ? "Skrýt heslo" : "Zobrazit heslo"} aria-pressed={showPassword} onClick={()=>setShowPassword(value=>!value)} className="auth-password-toggle">{showPassword ? <EyeOff size={20}/> : <Eye size={20}/>}</button></div></div>
            <div className="auth-password-field"><label htmlFor="auth-confirmation"><span>Potvrzení hesla</span></label><div className="auth-password-control"><input name="passwordConfirmation" id="auth-confirmation" type={showConfirmation ? "text" : "password"} autoComplete="new-password" minLength={6} maxLength={128} value={potvrzeniHesla} onChange={e => setPotvrzeniHesla(e.target.value)} required /><button type="button" aria-label={showConfirmation ? "Skrýt potvrzení hesla" : "Zobrazit potvrzení hesla"} aria-pressed={showConfirmation} onClick={()=>setShowConfirmation(value=>!value)} className="auth-password-toggle">{showConfirmation ? <EyeOff size={20}/> : <Eye size={20}/>}</button></div></div>
            <div className="auth-legal-acceptance"><input id="legal-acceptance" name="legalAcceptance" type="checkbox" required checked={legalAccepted} disabled={busy} onChange={e=>setLegalAccepted(e.target.checked)}/><div><label htmlFor="legal-acceptance">Souhlasím s podmínkami používání a potvrzuji, že jsem se seznámil/a s informacemi o ochraně osobních údajů.</label><div className="auth-legal-links"><a href="/terms?from=login" target="_blank" rel="noopener noreferrer">Podmínky používání</a><a href="/privacy?from=login" target="_blank" rel="noopener noreferrer">Ochrana osobních údajů</a></div></div></div>
            <button type="submit" className="auth-primary" disabled={busy||!legalAccepted}><UserPlus size={18} /> {busy ? "Vytvářím účet…" : "Vytvořit účet"}</button>
            <button type="button" className="auth-link-button" disabled={busy} onClick={() => switchView("login")}><ArrowLeft size={16} /> Zpět na přihlášení</button>
          </form>
        )}



        {view!=="register"&&<footer className="privacy-auth-footer"><a className="privacy-auth-link" href="/android">Stáhnout pro Android</a><PrivacyLink auth/><a className="privacy-auth-link" href="/terms?from=login" target="_blank" rel="noopener noreferrer">Podmínky používání</a></footer>}
      </section>
    </main>
  );
}


