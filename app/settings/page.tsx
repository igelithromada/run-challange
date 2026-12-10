"use client";

import { useEffect, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../lib/firebase";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import { readAppearanceCache, resolveAppearance, saveAppliedAppearance, previewCustomAppearance, clearCustomPreview } from "../lib/useThemeLoader";
import { DEFAULT_APPEARANCE, normalizeAppearance, type Appearance } from "../lib/appearance";
import AppearanceSettings from "../components/AppearanceSettings";
import { useRouter } from "next/navigation";
import { SlidersHorizontal, Smartphone, Bell, Heart, MessageCircle, Users, Flag } from "lucide-react";
import { useChatAvailability } from "../lib/chatLive";
import { getChatPushStatus, registerChatPush, removeChatPush, registerTrainerPush, removeTrainerPush } from "../lib/pushNotifications";
import { showAppToast } from "../components/AppToast";
import ActivityTypeSelector, { ActivityType } from "../components/ActivityTypeSelector";
import { setHapticsEnabled } from "../lib/haptics";
import { invalidatePublicProfileCache } from "../lib/services/publicProfiles";
import { getUserProfile, saveUserSettings, invalidateUserProfileCache } from "../lib/services/users";

const DEFAULT_ACTIVITY_KEY = "dolni-lhota-default-activity-v1";

export default function SettingsPage() {
  const [menuVisible, setMenuVisible] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [appearance, setAppearance] = useState(DEFAULT_APPEARANCE);
  const [appearanceReady, setAppearanceReady] = useState(false);
  const [profileError,setProfileError]=useState(false);
  const [profileRetry,setProfileRetry]=useState(0);
  const [hapticsEnabled, setHapticsEnabledState] = useState(true);
  const [defaultActivity, setDefaultActivity] = useState<import("../types").ActivityType>("běh");
  const [saving, setSaving] = useState(false);
  const [trainerDeliveryReady, setTrainerDeliveryReady] = useState<boolean | null>(null);
  const [trainerNotifications, setTrainerNotifications] = useState({ enabled: false, today: false, tomorrow: false, todayTime: "07:00", tomorrowTime: "18:00" });
  const [socialNotifications, setSocialNotifications] = useState({ likes: true, comments: true, teams: true, challenges: true, chat: true });
  const chatEnabled = useChatAvailability();
  const [chatPush, setChatPush] = useState<{ enabled: boolean; ready: boolean } | null>(null);
  const [chatPushBusy, setChatPushBusy] = useState(false);
  const socialBusyRef = useRef(false);
  const [socialBusy, setSocialBusy] = useState(false);
  const trainerBusyRef = useRef(false);
  const [notificationBusy, setNotificationBusy] = useState(false);

  const router = useRouter();

  useEffect(() => {
    try {
      const cachedActivity = localStorage.getItem(DEFAULT_ACTIVITY_KEY);
      if (cachedActivity === "běh" || cachedActivity === "chůze" || cachedActivity === "dřepy" || cachedActivity === "kliky") setDefaultActivity(cachedActivity);
      const cachedHaptics = localStorage.getItem("dolni-lhota-haptics-v1");
      if (cachedHaptics !== null) setHapticsEnabledState(cachedHaptics !== "false");
    } catch {}
  }, []);

  useEffect(() => {
    let active = true;
    const unsub = onAuthStateChanged(auth, async user => {
      if (!active) return;
      if (!user) { router.replace("/login"); return; }
      setUserId(user.uid);
      setAppearanceReady(false);setProfileError(false);
      const cached = readAppearanceCache();
      setAppearance(cached.uid && cached.uid !== user.uid ? DEFAULT_APPEARANCE : cached);
      try {
        const data = await getUserProfile(user.uid);
        if (active && auth.currentUser?.uid === user.uid && data) {
          const remoteHaptics = data.hapticsEnabled !== false;
          let localHaptics: boolean | null = null;
          try {
            const stored = localStorage.getItem("dolni-lhota-haptics-v1");
            if (stored !== null) localHaptics = stored !== "false";
          } catch {}
          setAppearance(resolveAppearance(data, user.uid));
          const effectiveHaptics = data.hapticsEnabled === undefined ? localHaptics ?? remoteHaptics : remoteHaptics;
          setHapticsEnabledState(effectiveHaptics);
          setHapticsEnabled(effectiveHaptics);
          const remoteDefaultActivity = (data.defaultActivity === "dřepy" || data.defaultActivity === "kliky" || data.defaultActivity === "chůze") ? data.defaultActivity : "běh";
          setDefaultActivity(remoteDefaultActivity);
          const remoteSocial = data.socialNotifications || {};
          setSocialNotifications({ likes: remoteSocial.likes !== false, comments: remoteSocial.comments !== false, teams: remoteSocial.teams !== false, challenges: remoteSocial.challenges !== false, chat: remoteSocial.chat !== false });
          const remoteNotifications = data.trainerNotifications || {};
          const remoteTrainerEnabled = remoteNotifications.enabled === true;
          setTrainerNotifications({
            enabled: remoteTrainerEnabled,
            today: remoteTrainerEnabled && remoteNotifications.today !== false,
            tomorrow: remoteTrainerEnabled && remoteNotifications.tomorrow !== false,
            todayTime: typeof remoteNotifications.todayTime === "string" ? remoteNotifications.todayTime : "07:00",
            tomorrowTime: typeof remoteNotifications.tomorrowTime === "string" ? remoteNotifications.tomorrowTime : "18:00"
          });
          try { localStorage.setItem(DEFAULT_ACTIVITY_KEY, remoteDefaultActivity);localStorage.setItem("dolni-lhota-haptics-v1",String(effectiveHaptics)); } catch {}
          setAppearanceReady(true);
        }else if(active&&auth.currentUser?.uid===user.uid)setProfileError(true);
      } catch (error) {
        console.error("Nepodařilo se načíst nastavení:", error);
        if(active&&auth.currentUser?.uid===user.uid)setProfileError(true);
      }
    });
    return () => { active = false; unsub(); };
  }, [router,profileRetry]);

  const flash = (message: string, type: "success" | "error" | "info" = "success") => {
    showAppToast(message, type);
  };

  const settingsWrite = useRef(false);

  async function runSettingsWrite(action: () => Promise<void>, errorMessage: string) {
    if (settingsWrite.current||!appearanceReady) return;
    settingsWrite.current = true;
    setSaving(true);
    try {
      await action();
    } catch (error) {
      flash(error instanceof Error ? error.message : errorMessage, "error");
    } finally {
      settingsWrite.current = false;
      setSaving(false);
    }
  }

  async function handleAppearanceChange(next: Appearance) {
    let saved = false;
    await runSettingsWrite(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/settings/appearance", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(next),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Vzhled se nepodařilo uložit.");
      invalidateUserProfileCache(currentUser.uid);
      if (auth.currentUser?.uid !== currentUser.uid) return;
      const savedAppearance = normalizeAppearance(result);
      saveAppliedAppearance(savedAppearance, currentUser.uid, result.savedAt ?? Date.now());
      setAppearance(savedAppearance);
      saved = true;
      flash("Vzhled uložen");
    }, "Vzhled se nepodařilo uložit.");
    return saved;
  }

  function handleHapticsChange(enabled: boolean) {
    return runSettingsWrite(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      await saveUserSettings(currentUser.uid, { hapticsEnabled: enabled });
      if (auth.currentUser?.uid !== currentUser.uid) return;
      setHapticsEnabledState(enabled);
      setHapticsEnabled(enabled);
      try { localStorage.setItem("dolni-lhota-haptics-v1", enabled ? "true" : "false"); } catch {}
      flash(enabled ? "Haptická odezva zapnuta" : "Haptická odezva vypnuta");
    }, "Nastavení haptiky se nepodařilo uložit.");
  }

  function handleDefaultActivityChange(value: ActivityType) {
    return runSettingsWrite(async () => {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/settings/default-activity", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ defaultActivity: value }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Výchozí aktivitu se nepodařilo uložit.");
      invalidateUserProfileCache(currentUser.uid);
      invalidatePublicProfileCache(currentUser.uid);
      if (auth.currentUser?.uid !== currentUser.uid) return;
      setDefaultActivity(value);
      try { localStorage.setItem(DEFAULT_ACTIVITY_KEY, value); } catch {}
      flash(`Výchozí aktivita: ${value}`);
    }, "Výchozí aktivitu se nepodařilo uložit.");
  }

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (!user) { setTrainerDeliveryReady(false); return; }
      try {
        const token = await user.getIdToken();
        const response = await fetch("/api/settings/trainer-notifications", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
        const data = await response.json();
        if (active && auth.currentUser?.uid === user.uid) setTrainerDeliveryReady(response.ok && data.deliveryReady === true);
      } catch { if (active && auth.currentUser?.uid === user.uid) setTrainerDeliveryReady(false); }
    });
    return () => { active = false; unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!userId || !chatEnabled) return;
    let current = true;
    setChatPush(null);
    getChatPushStatus().then(status => {
      if (current) setChatPush(status);
    }).catch(() => {
      if (current) setChatPush({ enabled: false, ready: false });
    });
    return () => { current = false; };
  }, [userId, chatEnabled]);

  async function enableDeviceNotifications() {
    if (chatPushBusy || notificationBusy || !appearanceReady || auth.currentUser?.uid !== userId) return;
    setChatPushBusy(true);setNotificationBusy(true);
    try {
      if (!("Notification" in window)) throw new Error("Toto zařízení nepodporuje systémová upozornění.");
      const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
      if (permission !== "granted") throw new Error("Upozornění nebyla povolena. Oprávnění můžeš změnit v nastavení prohlížeče.");
      if (auth.currentUser?.uid !== userId) return;
      const results = await Promise.allSettled([
        ...(chatEnabled && chatPush?.ready ? [registerChatPush().then(()=>{if(auth.currentUser?.uid===userId)setChatPush(current=>current&&({...current,enabled:true}));})] : []),
        ...(trainerNotifications.enabled && trainerDeliveryReady===true ? [registerTrainerPush()] : [])
      ]);
      if (!results.length || results.some(result=>result.status==="rejected")) showAppToast("Oprávnění uděleno, některá upozornění zatím nejsou dostupná.","info");
      else showAppToast("Systémová upozornění na tomto zařízení zapnuta.","success");
    } catch(error) {
      showAppToast(error instanceof Error?error.message:"Upozornění se nepodařilo povolit.","error");
    } finally {setChatPushBusy(false);setNotificationBusy(false);}
  }

  async function toggleChatPush(enabled: boolean) {
    if (chatPushBusy || auth.currentUser?.uid !== userId) return;
    setChatPushBusy(true);
    try {
      if (enabled) await registerChatPush();
      else await removeChatPush();
      if (auth.currentUser?.uid === userId) {
        setChatPush(current => current && { ...current, enabled });
        showAppToast(enabled ? "Upozornění chatu na tomto zařízení zapnuta." : "Upozornění chatu na tomto zařízení vypnuta.");
      }
    } catch (error) {
      showAppToast(error instanceof Error ? error.message : "Nastavení upozornění se nepodařilo uložit.", "error");
    } finally {
      setChatPushBusy(false);
    }
  }

  const updateSocialNotifications = async (patch: Partial<typeof socialNotifications>) => {
    if (socialBusyRef.current||!appearanceReady) return;
    const owner=auth.currentUser?.uid;
    socialBusyRef.current = true;
    setSocialBusy(true);
    const previous = socialNotifications;
    const next = { ...previous, ...patch };
    setSocialNotifications(next);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const token = await currentUser.getIdToken(true);
      const response = await fetch("/api/settings/social-notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ socialNotifications: patch }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Nastavení upozornění se nepodařilo uložit.");
      if(auth.currentUser?.uid!==owner)return;
      setSocialNotifications(result.socialNotifications);
      invalidateUserProfileCache(currentUser.uid);
      showAppToast("Nastavení upozornění uloženo.");
    } catch (error) {
      if(auth.currentUser?.uid===owner)setSocialNotifications(previous);
      showAppToast(error instanceof Error ? error.message : "Nastavení upozornění se nepodařilo uložit.", "error");
    } finally { socialBusyRef.current = false; setSocialBusy(false); }
  };

  const persistTrainerNotifications = async (next: typeof trainerNotifications) => {
    const currentUser = auth.currentUser;
    if (!currentUser) throw new Error("Nejsi přihlášen.");
    const token = await currentUser.getIdToken(true);
    const response = await fetch("/api/settings/trainer-notifications", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ trainerNotifications: next })
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Nastavení notifikací se nepodařilo uložit.");
  };

  const updateTrainerDay = async (mode: "today" | "tomorrow", patch: { enabled?: boolean; time?: string }) => {
    if (trainerBusyRef.current||!appearanceReady) return;
    const owner=auth.currentUser?.uid;
    trainerBusyRef.current = true;
    const previous = trainerNotifications;
    const next = {
      ...previous,
      ...(patch.enabled !== undefined ? { [mode]: patch.enabled } : {}),
      ...(patch.time !== undefined ? { [mode === "today" ? "todayTime" : "tomorrowTime"]: patch.time } : {}),
    } as typeof trainerNotifications;
    const shouldBeEnabled = next.today || next.tomorrow;
    setTrainerNotifications({ ...next, enabled: shouldBeEnabled });
    setNotificationBusy(true);
    try {
      await persistTrainerNotifications({ ...next, enabled: shouldBeEnabled });
      if(auth.currentUser?.uid!==owner)return;
      if(patch.enabled===true&&trainerDeliveryReady===true){try{await registerTrainerPush();}catch{showAppToast("Připomínka uložena. Systémová oznámení na tomto zařízení se nepodařilo zapnout.","info");return;}}
      if (auth.currentUser) invalidateUserProfileCache(auth.currentUser.uid);
      // Once server preferences are saved, a failed local unsubscribe must not restore stale settings.
      if (!shouldBeEnabled && previous.enabled) {
        try { await removeTrainerPush(); }
        catch { showAppToast("Upozornění jsou vypnutá. Odhlášení tohoto zařízení se nepodařilo dokončit.", "error"); return; }
      }
      showAppToast("Nastavení notifikací uloženo.");
    } catch (error) {
      if(auth.currentUser?.uid===owner)setTrainerNotifications(previous);
      showAppToast(error instanceof Error ? error.message : "Nastavení notifikací se nepodařilo uložit.", "error");
    } finally {
      trainerBusyRef.current = false;
      setNotificationBusy(false);
    }
  };

  const socialNotificationSection = (
    <section id="notifications" className="tile settings-notification-section">
      <div className="settings-section-heading"><Bell size={21} /><div><h2>Upozornění</h2><p>Vyber, na co chceš upozornění během používání aplikace.</p></div></div>
      {(chatPush?.ready || trainerDeliveryReady===true) && <div className="settings-notification-row">
        <span className="settings-notification-copy"><strong>Upozornění v telefonu</strong><small>Pro doručování mimo aplikaci je nutné povolení tohoto zařízení.</small></span>
        <button type="button" className="run-secondary-button" disabled={!appearanceReady||chatPushBusy||notificationBusy} onClick={()=>void enableDeviceNotifications()}>Povolit upozornění</button>
      </div>}
      {chatEnabled && <>
      <label className="settings-notification-row">
        <span className="settings-notification-copy"><span className="settings-notification-title"><MessageCircle size={18} /> Chat v aplikaci</span><small>Upozorni mě na nové zprávy během používání aplikace.</small></span>
        <input type="checkbox" disabled={socialBusy||!appearanceReady} checked={socialNotifications.chat} onChange={e => void updateSocialNotifications({ chat: e.target.checked })} />
      </label>
      <label className="settings-notification-row">
        <span className="settings-notification-copy">
          <span className="settings-notification-title"><Smartphone size={18} /> Chat v liště telefonu</span>
          <small>{chatPush?.ready === false
            ? "Systémová upozornění tu momentálně nejsou dostupná."
            : "Na tomto zařízení, i když aplikaci nemáš otevřenou."}</small>
        </span>
        <input type="checkbox" disabled={!appearanceReady || chatPushBusy || !chatPush || (!chatPush.ready && !chatPush.enabled)}
          checked={chatPush?.enabled ?? false} onChange={e => void toggleChatPush(e.target.checked)} />
      </label>
      </>}
      <label className="settings-notification-row">
        <span className="settings-notification-copy"><span className="settings-notification-title"><Heart size={18} /> To se mi líbí</span><small>Upozorni mě, když někdo označí můj záznam.</small></span>
        <input type="checkbox" disabled={socialBusy||!appearanceReady} checked={socialNotifications.likes} onChange={e => void updateSocialNotifications({ likes: e.target.checked })} />
      </label>
      <label className="settings-notification-row">
        <span className="settings-notification-copy"><span className="settings-notification-title"><MessageCircle size={18} /> Komentáře</span><small>Upozorni mě, když někdo okomentuje můj záznam.</small></span>
        <input type="checkbox" disabled={socialBusy||!appearanceReady} checked={socialNotifications.comments} onChange={e => void updateSocialNotifications({ comments: e.target.checked })} />
      </label>
      <label className="settings-notification-row">
        <span className="settings-notification-copy"><span className="settings-notification-title"><Users size={18} /> Týmy</span><small>Změny členství ve spravovaných týmech a předání správy.</small></span>
        <input type="checkbox" disabled={socialBusy||!appearanceReady} checked={socialNotifications.teams} onChange={e => void updateSocialNotifications({ teams: e.target.checked })} />
      </label>
      <label className="settings-notification-row">
        <span className="settings-notification-copy"><span className="settings-notification-title"><Flag size={18} /> Výzvy</span><small>Začátek a výsledky tvých výzev, změny účastníků u výzev, které pořádáš.</small></span>
        <input type="checkbox" disabled={socialBusy||!appearanceReady} checked={socialNotifications.challenges} onChange={e => void updateSocialNotifications({ challenges: e.target.checked })} />
      </label>
    </section>
  );

  return (
    <>
      <Navbar title="Nastavení" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/")} />
      <Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} />

      <main className="container settings-page">
        {profileError&&<div className="tile" role="alert">Nastavení se nepodařilo načíst. <button className="run-secondary-button" onClick={()=>{if(userId)invalidateUserProfileCache(userId);setProfileRetry(v=>v+1);}}>Zkusit znovu</button></div>}
        <AppearanceSettings appearance={appearance} disabled={saving || !appearanceReady} onSave={handleAppearanceChange} onPreview={previewCustomAppearance} onPreviewEnd={clearCustomPreview} />

        <section className="tile">
          <div className="settings-section-heading"><SlidersHorizontal size={21}/><div><h2>Chování aplikace</h2><p>Výchozí typ aktivity pro rychlé přidávání záznamů.</p></div></div>
          <ActivityTypeSelector disabled={saving||!appearanceReady} value={defaultActivity} onChange={(value) => void handleDefaultActivityChange(value)} ariaLabel="Výchozí aktivita" />
        </section>

        <section className="tile settings-notification-section">
          <div className="settings-section-heading"><Bell size={21}/><div><h2>Upozornění tréninkového plánu</h2><p>Zapni jen ty typy upozornění, které chceš dostávat, a nastav jejich čas.</p></div></div>
          {trainerDeliveryReady !== true && <p className="settings-delivery-status" role="status">{trainerDeliveryReady === null ? "Ověřuji dostupnost připomínek…" : "Čas i výběr si můžeš uložit. Odesílání na pozadí zatím není potvrzené."}</p>}
          <div className="settings-notification-row settings-trainer-day-row">
            <span className="settings-notification-copy"><span className="settings-notification-title">Dnešní plán</span><small>Ranní upozornění, pokud máš na dnešek naplánovaný trénink.</small></span>
            <select aria-label="Čas upozornění na dnešní plán" className="settings-time-input" value={trainerNotifications.todayTime} onChange={e => void updateTrainerDay("today", { time: e.target.value })} disabled={notificationBusy || !appearanceReady}>{Array.from({ length: 24 }, (_, hour) => { const time = `${String(hour).padStart(2, "0")}:00`; return <option key={time} value={time}>{time}</option>; })}</select>
            <input type="checkbox" checked={trainerNotifications.today} onChange={e => void updateTrainerDay("today", { enabled: e.target.checked })} disabled={notificationBusy || !appearanceReady} aria-label="Zapnout upozornění na dnešní plán" />
          </div>
          <div className="settings-notification-row settings-trainer-day-row">
            <span className="settings-notification-copy"><span className="settings-notification-title">Zítřejší plán</span><small>Večerní upozornění na trénink naplánovaný na další den.</small></span>
            <select aria-label="Čas upozornění na zítřejší plán" className="settings-time-input" value={trainerNotifications.tomorrowTime} onChange={e => void updateTrainerDay("tomorrow", { time: e.target.value })} disabled={notificationBusy || !appearanceReady}>{Array.from({ length: 24 }, (_, hour) => { const time = `${String(hour).padStart(2, "0")}:00`; return <option key={time} value={time}>{time}</option>; })}</select>
            <input type="checkbox" checked={trainerNotifications.tomorrow} onChange={e => void updateTrainerDay("tomorrow", { enabled: e.target.checked })} disabled={notificationBusy || !appearanceReady} aria-label="Zapnout upozornění na zítřejší plán" />
          </div>
        </section>

        {socialNotificationSection}

        <section className="tile">
          <div className="settings-section-heading"><Smartphone size={21}/><div><h2>Haptická odezva</h2><p>Velmi jemné krátké zavibrování při kliknutí a přepnutí ovládacích prvků.</p></div></div>
          <label className="settings-animation-toggle">
            <span><strong>Haptická odezva</strong><small>Telefon krátce zavibruje při interakci. Nastavení se uloží i pro příště.</small></span>
            <input type="checkbox" disabled={saving||!appearanceReady} checked={hapticsEnabled} onChange={e => void handleHapticsChange(e.target.checked)} />
          </label>
        </section>

      </main>
    </>
  );
}
