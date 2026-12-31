"use client";
import UserAvatar from "../components/UserAvatar";
import OverlayDialog from "../components/OverlayDialog";
import {createPortal} from "react-dom";
import { uploadPhoto } from "../lib/uploadPhoto";

import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signOut, signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "../lib/firebase";
import AvatarCropper from "../components/AvatarCropper";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import PrivacyLink, {TermsLink} from "../components/PrivacyLink";
import { UserRound, Mail, KeyRound, LogOut, Trash2, AlertTriangle, Eye, EyeOff, ChevronDown, Camera } from "lucide-react";
import { useRouter } from "next/navigation";
import { getUserProfile, invalidateUserProfileCache } from "../lib/services/users";
import { invalidatePublicProfileCache } from "../lib/services/publicProfiles";
import { showAppToast } from "../components/AppToast";
import { manualLogoutHref, pendingManualLogout, performManualLogout } from "../lib/entryNavigation";
import { hasNativeGps } from "../lib/nativeGps";

export default function ProfilePage() {
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [nickname, setNickname] = useState("");
  const [savedNickname,setSavedNickname]=useState("");
  const [profileReady,setProfileReady]=useState(false);
  const [profileError,setProfileError]=useState(false);
  const [profileRetry,setProfileRetry]=useState(0);
  const [email, setEmail] = useState("");
  const [avatarUrl, setAvatarUrl] = useState("");
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [showNewPassword,setShowNewPassword]=useState(false);
  const [showConfirmPassword,setShowConfirmPassword]=useState(false);
  const [savingNickname, setSavingNickname] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deletingAccount, setDeletingAccount] = useState(false);
  const [loggingOut,setLoggingOut]=useState(false);

  useEffect(() => {
    let active=true;
    const unsub = onAuthStateChanged(auth, async user => {
      if(!active)return;
      setProfileReady(false);setProfileError(false);
      if (!user) {
        setUserId(null);setNickname("");setSavedNickname("");setEmail("");setAvatarUrl("");
        if (!pendingManualLogout()) router.replace("/login");
        return;
      }
      setUserId(user.uid);
      setEmail(user.email || "");
      try {
        const profile = await getUserProfile(user.uid);
        if(!active||auth.currentUser?.uid!==user.uid)return;
        if(!profile)throw new Error("Profil není dostupný.");
        setNickname(profile.nickname || "");setSavedNickname(profile.nickname || "");
        setProfileReady(true);
        setAvatarUrl(typeof profile?.avatarUrl === "string" ? profile.avatarUrl : "");
      } catch (error) {
        if(active&&auth.currentUser?.uid===user.uid)setProfileError(true);
      }
    });
    return () => {active=false;unsub();};
  }, [router,profileRetry]);

  const flash = (message: string, type: "success" | "error" = "success") => showAppToast(message, type);

  const handleNicknameSave = async () => {
    if(!profileReady||savingNickname)return;
    const value = nickname.trim().replace(/\s+/g, " ");
    if(value===savedNickname)return;
    if (!value) {
      flash("Přezdívka nesmí být prázdná.", "error");
      return;
    }
    if (value.length > 40) {
      flash("Přezdívka může mít nejvýše 40 znaků.", "error");
      return;
    }
    const user = auth.currentUser;
    if (!user || user.uid!==userId) {
      flash("Nejsi přihlášen.", "error");
      return;
    }
    setSavingNickname(true);
    try {
      const token = await user.getIdToken(true);
      const response = await fetch("/api/settings/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ nickname: value }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Přezdívku se nepodařilo uložit.");
      if(auth.currentUser?.uid!==user.uid)return;
      const saved=typeof result.nickname === "string" ? result.nickname : value;
      setNickname(saved);setSavedNickname(saved);
      invalidatePublicProfileCache(user.uid);
      invalidateUserProfileCache(user.uid);
      flash("Přezdívka uložena.");
    } catch (error) {
      flash(error instanceof Error ? error.message : "Přezdívku se nepodařilo uložit.", "error");
    } finally {
      setSavingNickname(false);
    }
  };

  const handleAvatarChange = async (file: File | null) => {
    if (!file||avatarBusy||!profileReady)return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      throw new Error("Povoleny jsou pouze JPG, PNG a WebP.");
    }
    if (file.size <= 0) {
      throw new Error("Vybraná fotografie je prázdná.");
    }
    const user = auth.currentUser;
    if (!user||user.uid!==userId) throw new Error("Nejsi přihlášen.");

    setAvatarBusy(true);
    try {
      const uploadResult = await uploadPhoto(file, "avatar");
      if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
      const token = await user.getIdToken();
      const profileResponse = await fetch("/api/settings/profile", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ avatarUrl: uploadResult.secureUrl }),
      });
      const profileResult = await profileResponse.json().catch(() => ({}));
      if (!profileResponse.ok) throw new Error(profileResult.error || "Avatar se nepodařilo uložit.");

      if(auth.currentUser?.uid!==user.uid)throw new Error("Přihlášení se změnilo.");
      setAvatarUrl(uploadResult.secureUrl);
      setAvatarFile(null);
      invalidatePublicProfileCache(user.uid);
      invalidateUserProfileCache(user.uid);
      flash("Profilová fotografie byla uložena.");
    } finally {
      setAvatarBusy(false);
      if (avatarInputRef.current) avatarInputRef.current.value = "";
    }
  };

  const handlePasswordChange = async () => {
    if(savingPassword)return;
    if (newPassword.length < 6 || newPassword.length > 128) {
      flash("Nové heslo musí mít 6 až 128 znaků.", "error");
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      flash("Nová hesla se neshodují.", "error");
      return;
    }
    const user = auth.currentUser;
    if (!user || user.uid!==userId || !user.email) {
      flash("Nejsi přihlášen.", "error");
      return;
    }
    setSavingPassword(true);
    try {
      const token=await user.getIdToken();
      const response=await fetch("/api/account/password",{method:"POST",headers:{"Content-Type":"application/json",Authorization:`Bearer ${token}`},body:JSON.stringify({password:newPassword})});
      const result=await response.json().catch(()=>({}));
      if(!response.ok||result.ok!==true){flash(typeof result.error==="string"?result.error:"Heslo se nepodařilo změnit. Zkus to prosím znovu.","error");return;}
      if(auth.currentUser?.uid!==user.uid)return;
      const password=newPassword;
      setNewPassword("");setNewPasswordConfirm("");
      setShowNewPassword(false);setShowConfirmPassword(false);
      // The server performed the Firebase operation; renew this device's session
      // with the new credential, without returning refresh tokens through our API.
      try{await signInWithEmailAndPassword(auth,user.email,password);}
      catch{
        if(auth.currentUser?.uid===user.uid)await signOut(auth).catch(()=>{});
        flash("Heslo bylo změněno. Přihlas se novým heslem.");
        router.replace("/login");return;
      }
      flash("Heslo bylo změněno.");
    } catch {
      flash("Výsledek změny hesla se nepodařilo ověřit. Zkontroluj připojení a případně se přihlas novým heslem.","error");
    } finally {
      setSavingPassword(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmation !== "SMAZAT" || deletingAccount) return;
    const user = auth.currentUser;
    if (!user) { flash("Nejsi přihlášen.", "error"); return; }
    setDeletingAccount(true);
    try {
      const token = await user.getIdToken(true);
      const response = await fetch("/api/account/delete", { method: "POST", headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Účet se nepodařilo smazat.");
      await signOut(auth);
      router.replace("/login");
    } catch (error) {
      setDeletingAccount(false);
      setDeleteOpen(false);
      flash(error instanceof Error ? error.message : "Účet se nepodařilo smazat.", "error");
    }
  };

  const handleLogout = async () => {
    if(loggingOut)return;
    setLoggingOut(true);
    try {
      const target = manualLogoutHref(hasNativeGps(), window.matchMedia("(display-mode: standalone)").matches, (navigator as Navigator & {standalone?:boolean}).standalone === true);
      await performManualLogout(target, () => signOut(auth), href => {
        // If a browser restores this old document from its back-forward cache,
        // start with a fresh auth gate instead of the completed logout intent.
        window.addEventListener("pageshow", event => { if (event.persisted) window.location.reload(); }, { once: true });
        window.location.replace(href);
      });
    } catch {flash("Odhlášení se nezdařilo. Zkus to znovu.","error");setLoggingOut(false);}
  };

  return (
    <>
      <Navbar title="Můj účet" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/app")} />
      <Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} />

      <main className="container profile-page">


        {profileError&&<div className="tile" role="alert">Profil se nepodařilo načíst. <button type="button" className="run-secondary-button" onClick={()=>{if(userId)invalidateUserProfileCache(userId);setProfileRetry(v=>v+1);}}>Zkusit znovu</button></div>}
        {!profileReady&&!profileError&&<p role="status">Načítám profil…</p>}
        <section className="tile profile-card" aria-busy={!profileReady&&!profileError}>
          <div className="settings-section-heading">
            <UserRound size={22} />
            <div>
              <h2>Osobní údaje</h2>
              <p>Tyto údaje se používají u tvých aktivit.</p>
            </div>
          </div>

        <div className="settings-avatar profile-avatar-row">
          <UserAvatar name={savedNickname || email} url={avatarUrl} className="settings-avatar-preview" expandable/>
          <div className="settings-avatar-copy">
            <h3>{savedNickname || "Profilová fotografie"}</h3>
            <label className="avatar-upload-button">
              <Camera size={17} aria-hidden="true"/> {avatarBusy ? "Nahrávám obrázek…" : avatarUrl ? "Změnit fotografii" : "Vybrat fotografii"}
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={e => { const file=e.target.files?.[0];e.target.value="";if(!file)return;if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size<=0){flash("Vyber platnou fotografii JPG, PNG nebo WebP.","error");return;}setAvatarFile(file); }}
                disabled={avatarBusy||!profileReady}
              />
            </label>
          </div>
        </div>


          <label className="settings-field-label">
            Přezdívka
            <input
              value={nickname}
              disabled={!profileReady||savingNickname}
              maxLength={40}
              placeholder="Přezdívka"
              onChange={e => setNickname(e.target.value)}
            />
          </label>
          <button type="button" className="run-primary-button settings-save-button" onClick={() => void handleNicknameSave()} disabled={!profileReady||savingNickname||!nickname.trim()||nickname.trim().replace(/\s+/g," ")===savedNickname}>
            {savingNickname ? "Ukládám…" : "Uložit přezdívku"}
          </button>

          <div className="profile-email-row">
            <Mail size={20} />
            <div>
              <strong>E-mail</strong>
              <span>{email || "—"}</span>
            </div>
          </div>
        </section>

        {avatarFile && <AvatarCropper file={avatarFile} busy={avatarBusy} onCancel={() => setAvatarFile(null)} onSave={handleAvatarChange} />}
        <details className="tile settings-password-section profile-password-disclosure" onToggle={event=>{if(!event.currentTarget.open&&!savingPassword){setNewPassword("");setNewPasswordConfirm("");setShowNewPassword(false);setShowConfirmPassword(false);}}}>
          <summary className="settings-section-heading">
            <KeyRound size={22} />
            <div>
              <h2>Změna hesla</h2>
              <p>Uprav přihlašovací heslo.</p>
            </div><ChevronDown size={18}/>
          </summary>
          <div className="settings-password-grid">
            <div className="auth-password-field">
              <label htmlFor="profile-new-password">Nové heslo</label>
              <div className="auth-password-control"><input id="profile-new-password" type={showNewPassword?"text":"password"} autoComplete="new-password" minLength={6} maxLength={128} value={newPassword} disabled={savingPassword} onChange={e => setNewPassword(e.target.value)} />
              <button type="button" className="auth-password-toggle" onClick={()=>setShowNewPassword(v=>!v)} aria-label={showNewPassword?"Skrýt nové heslo":"Zobrazit nové heslo"} aria-pressed={showNewPassword}>{showNewPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></div>
            </div>
            <div className="auth-password-field">
              <label htmlFor="profile-confirm-password">Potvrzení nového hesla</label>
              <div className="auth-password-control"><input id="profile-confirm-password" type={showConfirmPassword?"text":"password"} autoComplete="new-password" minLength={6} maxLength={128} value={newPasswordConfirm} disabled={savingPassword} onChange={e => setNewPasswordConfirm(e.target.value)} />
              <button type="button" className="auth-password-toggle" onClick={()=>setShowConfirmPassword(v=>!v)} aria-label={showConfirmPassword?"Skrýt potvrzení hesla":"Zobrazit potvrzení hesla"} aria-pressed={showConfirmPassword}>{showConfirmPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></div>
            </div>
          </div>
          {newPassword.length>0&&newPassword.length<6&&<p className="profile-validation" role="status">Heslo musí mít alespoň 6 znaků.</p>}
          {newPasswordConfirm.length>0&&newPassword!==newPasswordConfirm&&<p className="profile-validation" role="status">Hesla se neshodují.</p>}
          <button type="button" className="run-primary-button settings-save-button" onClick={() => void handlePasswordChange()} disabled={!profileReady||savingPassword||newPassword.length<6||newPassword.length>128||newPassword!==newPasswordConfirm}>
            {savingPassword ? "Měním heslo…" : "Změnit heslo"}
          </button>
        </details>

        <nav className="tile legal-links-group" aria-label="Právní informace"><PrivacyLink from="profile"/><TermsLink from="profile"/></nav>
        <section className="profile-account-actions profile-session-actions">
          <button type="button" className="run-secondary-button profile-logout-button" disabled={loggingOut||deletingAccount} onClick={() => void handleLogout()}>
            <LogOut size={21} aria-hidden="true"/>
            {loggingOut?"Odhlašuji…":"Odhlásit se"}
          </button>

        </section>
        <section className="profile-account-actions profile-danger-zone detail-secondary-actions">
          <button type="button" className="profile-delete-account-button detail-quiet-action is-danger" onClick={() => { setDeleteConfirmation(""); setDeleteOpen(true); }} disabled={deletingAccount}>
            <Trash2 size={19} />
            Smazat účet
          </button>

          {deleteOpen && createPortal(<OverlayDialog label="Trvale smazat účet?" className="app-date-time-dialog profile-delete-dialog" onDismiss={()=>{if(!deletingAccount){setDeleteOpen(false);setDeleteConfirmation("");}}}>
            <div className="profile-delete-confirm">
              <div className="profile-delete-confirm-heading">
                <AlertTriangle size={22} />
                <div>
                  <h3>Trvale smazat účet?</h3>
                  <p>Tato akce je nevratná. Smaže se přihlášení, profil, všechny tvoje aktivity, fotografie, komentáře, označení To se mi líbí, upozornění a členství v týmech. Pokud spravuješ tým, správa se předá dalšímu členovi; týmové historické statistiky zůstanou zachované.</p>
                </div>
              </div>
              <label className="settings-field-label">Pro potvrzení napiš SMAZAT<input value={deleteConfirmation} onChange={e => setDeleteConfirmation(e.target.value)} disabled={deletingAccount} autoComplete="off" /></label>
              <div className="profile-delete-confirm-actions">
                <button type="button" className="run-secondary-button profile-delete-cancel" onClick={() => setDeleteOpen(false)} disabled={deletingAccount}>Zrušit</button>
                <button type="button" className="run-danger-button profile-delete-confirm-button" onClick={() => void handleDeleteAccount()} disabled={deletingAccount || deleteConfirmation !== "SMAZAT"}>{deletingAccount ? "Mažu účet…" : "Ano, trvale smazat účet"}</button>
              </div>
            </div>
          </OverlayDialog>,document.body)}
        </section>
      </main>
    </>
  );
}
