"use client";
import UserAvatar from "../components/UserAvatar";
import { uploadPhoto } from "../lib/uploadPhoto";

import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged, signOut, updatePassword } from "firebase/auth";
import { auth } from "../lib/firebase";
import AvatarCropper from "../components/AvatarCropper";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import { UserRound, Mail, KeyRound, LogOut, Trash2, AlertTriangle, Eye, EyeOff } from "lucide-react";
import { useRouter } from "next/navigation";
import { getUserProfile, invalidateUserProfileCache } from "../lib/services/users";
import { invalidatePublicProfileCache } from "../lib/services/publicProfiles";
import { showAppToast } from "../components/AppToast";

export default function ProfilePage() {
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [nickname, setNickname] = useState("");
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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async user => {
      if (!user) {
        router.replace("/login");
        return;
      }
      setUserId(user.uid);
      setEmail(user.email || "");
      try {
        const profile = await getUserProfile(user.uid);
        setNickname(profile?.nickname || "");
        setAvatarUrl(typeof profile?.avatarUrl === "string" ? profile.avatarUrl : "");
      } catch (error) {
        console.error("Nepodařilo se načíst profil:", error);
      }
    });
    return () => unsub();
  }, [router]);

  const flash = (message: string, type: "success" | "error" = "success") => showAppToast(message, type);

  const handleNicknameSave = async () => {
    const value = nickname.trim().replace(/\s+/g, " ");
    if (!value) {
      flash("Přezdívka nesmí být prázdná.", "error");
      return;
    }
    if (value.length > 40) {
      flash("Přezdívka může mít nejvýše 40 znaků.", "error");
      return;
    }
    const user = auth.currentUser;
    if (!user || !userId) {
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
      setNickname(typeof result.nickname === "string" ? result.nickname : value);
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
    if (!file) return;
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      flash("Povoleny jsou pouze JPG, PNG a WebP.", "error");
      return;
    }
    if (file.size <= 0) {
      flash("Vybraná fotografie je prázdná.", "error");
      return;
    }
    const user = auth.currentUser;
    if (!user) {
      flash("Nejsi přihlášen.", "error");
      return;
    }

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
    if (newPassword.length < 6) {
      flash("Nové heslo musí mít alespoň 6 znaků.", "error");
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      flash("Nová hesla se neshodují.", "error");
      return;
    }
    const user = auth.currentUser;
    if (!user) {
      flash("Nejsi přihlášen.", "error");
      return;
    }
    setSavingPassword(true);
    try {
      await updatePassword(user, newPassword);
      setNewPassword("");
      setNewPasswordConfirm("");
      setShowNewPassword(false);setShowConfirmPassword(false);
      flash("Heslo bylo změněno.");
    } catch (error) {
      const code = error && typeof error === "object" && "code" in error
        ? String((error as { code?: unknown }).code || "")
        : "";
      flash(
        code.includes("requires-recent-login")
          ? "Z bezpečnostních důvodů se nejprve odhlaš a znovu přihlas. Potom změnu hesla zopakuj."
          : "Heslo se nepodařilo změnit. Zkus to prosím znovu.",
        "error"
      );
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
    await signOut(auth);
    router.replace("/login");
  };

  return (
    <>
      <Navbar title="Můj účet" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/")} />
      <Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} />

      <main className="container profile-page">


        <section className="tile profile-card">
          <div className="settings-section-heading">
            <UserRound size={22} />
            <div>
              <h2>Osobní údaje</h2>
              <p>Tyto údaje se používají u tvých aktivit.</p>
            </div>
          </div>

          <label className="settings-field-label">
            Přezdívka
            <input
              value={nickname}
              maxLength={40}
              placeholder="Přezdívka"
              onChange={e => setNickname(e.target.value)}
            />
          </label>
          <button type="button" className="tile-button settings-save-button" onClick={() => void handleNicknameSave()} disabled={savingNickname}>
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
        <section className="tile settings-avatar">
          <UserAvatar name={nickname || email} url={avatarUrl} className="settings-avatar-preview" expandable/>
          <div className="settings-avatar-copy">
            <h3>Profilová fotografie</h3>
            <p>Fotografie se zobrazuje u tvých aktivit.</p>
            <label className="avatar-upload-button">
              {avatarBusy ? "Nahrávám obrázek…" : avatarUrl ? "Změnit fotografii" : "Vybrat fotografii"}
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                onChange={e => { const file = e.target.files?.[0]; if (file) setAvatarFile(file); e.target.value = ""; }}
                disabled={avatarBusy}
              />
            </label>
            <small>Před uložením uprav výřez.</small>
          </div>
        </section>

        <section className="tile settings-password-section">
          <div className="settings-section-heading">
            <KeyRound size={22} />
            <div>
              <h2>Změna hesla</h2>
              <p>Nové heslo musí mít alespoň 6 znaků.</p>
            </div>
          </div>
          <div className="settings-password-grid">
            <div className="auth-password-field">
              <label htmlFor="profile-new-password">Nové heslo</label>
              <div className="auth-password-control"><input id="profile-new-password" type={showNewPassword?"text":"password"} autoComplete="new-password" minLength={6} value={newPassword} disabled={savingPassword} onChange={e => setNewPassword(e.target.value)} />
              <button type="button" className="auth-password-toggle" onClick={()=>setShowNewPassword(v=>!v)} aria-label={showNewPassword?"Skrýt nové heslo":"Zobrazit nové heslo"} aria-pressed={showNewPassword}>{showNewPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></div>
            </div>
            <div className="auth-password-field">
              <label htmlFor="profile-confirm-password">Potvrzení nového hesla</label>
              <div className="auth-password-control"><input id="profile-confirm-password" type={showConfirmPassword?"text":"password"} autoComplete="new-password" minLength={6} value={newPasswordConfirm} disabled={savingPassword} onChange={e => setNewPasswordConfirm(e.target.value)} />
              <button type="button" className="auth-password-toggle" onClick={()=>setShowConfirmPassword(v=>!v)} aria-label={showConfirmPassword?"Skrýt potvrzení hesla":"Zobrazit potvrzení hesla"} aria-pressed={showConfirmPassword}>{showConfirmPassword?<EyeOff size={20}/>:<Eye size={20}/>}</button></div>
            </div>
          </div>
          <button type="button" className="tile-button settings-save-button" onClick={() => void handlePasswordChange()} disabled={savingPassword}>
            {savingPassword ? "Měním heslo…" : "Změnit heslo"}
          </button>
        </section>

        <section className="profile-account-actions detail-secondary-actions">
          <button type="button" className="profile-logout-button detail-quiet-action" onClick={() => void handleLogout()}>
            <LogOut size={19} />
            Odhlásit se
          </button>

        </section>
        <section className="profile-account-actions profile-danger-zone detail-secondary-actions">
          <button type="button" className="profile-delete-account-button detail-quiet-action is-danger" onClick={() => { setDeleteConfirmation(""); setDeleteOpen(true); }} disabled={deletingAccount}>
            <Trash2 size={19} />
            Smazat účet
          </button>

          {deleteOpen && (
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
                <button type="button" className="tile-button profile-delete-cancel" onClick={() => setDeleteOpen(false)} disabled={deletingAccount}>Zrušit</button>
                <button type="button" className="tile-button profile-delete-confirm-button" onClick={() => void handleDeleteAccount()} disabled={deletingAccount || deleteConfirmation !== "SMAZAT"}>{deletingAccount ? "Mažu účet…" : "Ano, trvale smazat účet"}</button>
              </div>
            </div>
          )}
        </section>
      </main>
    </>
  );
}
