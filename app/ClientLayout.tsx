"use client";
import { ReactNode, useEffect, useState } from "react";
import { auth } from "./lib/firebase";
import { usePathname, useRouter } from "next/navigation";
import { isPublicPath, loginHref, pendingManualLogout, safeAppDestination } from "./lib/entryNavigation";
import {syncNativeGpsOwner} from "./lib/nativeGps";
import { beforeAuthStateChanged, onAuthStateChanged, signOut } from "firebase/auth";
import {createSessionRefresh,SESSION_CHECK_INTERVAL_MS} from "./lib/sessionRefresh";
import useThemeLoader from "./lib/useThemeLoader";
import ActivityOutbox from "./components/ActivityOutbox";
import NetworkStatus from "./components/NetworkStatus";
import RouteLogo from "./components/RouteLogo";
import { setHapticsEnabled, triggerHaptic } from "./lib/haptics";
import { getPublicProfile, mergePublicProfile } from "./lib/services/publicProfiles";
import { getUserProfile, mergeUserProfile } from "./lib/services/users";
import { ChatAvailability, useChatLive } from "./lib/chatLive";
import FloatingChat from "./components/FloatingChat";
import AppToast from "./components/AppToast";
import AppConfirmation from "./components/AppConfirmation";
import WeatherEffects from "./components/WeatherEffects";
import NotificationPermissionOffer from "./components/NotificationPermissionOffer";
import { subscribeToFreshReactions } from "./lib/freshReactionSignal";
import { removeChatPush, removeTrainerPush, removeAdminUsagePush } from "./lib/pushNotifications";

export default function ClientLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  // The public introduction is independent of the authenticated app shell:
  // no weather, notification prompts, member chat or private client effects.
  if (pathname === "/") return <>{children}</>;
  // Password reset is a standalone public screen, with no private app effects.
  if (pathname === "/obnoveni-hesla") return <>{children}</>;
  return <ApplicationLayout>{children}</ApplicationLayout>;
}

function ApplicationLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname() || "/";
  const router = useRouter();
  const [chatUid, setChatUid] = useState("");
  const [authReady, setAuthReady] = useState(false);
  const protectedPage = !isPublicPath(pathname);
  const authPage = pathname === "/login";
  useEffect(() => onAuthStateChanged(auth, user => {
    setChatUid(user?.uid || "");
    syncNativeGpsOwner(user?.uid || "");
    setAuthReady(true);
  }), []);
  useEffect(() => {
    if (!authReady) return;
    if (protectedPage && !chatUid) {
      if (!pendingManualLogout()) router.replace(loginHref(window.location.pathname + window.location.search + window.location.hash));
    } else if (authPage && chatUid) {
      router.replace(safeAppDestination(new URLSearchParams(window.location.search).get("next")));
    }
  }, [authReady, chatUid, protectedPage, authPage, pathname, router]);
  useEffect(()=>{
    if(!chatUid)return;
    const guard=createSessionRefresh({
      current:()=>auth.currentUser?.uid===chatUid?auth.currentUser:null,
      available:()=>navigator.onLine&&!document.hidden,
      signOut:()=>signOut(auth)
    });
    const check=()=>void guard.check();
    check();
    const timer=window.setInterval(check,SESSION_CHECK_INTERVAL_MS);
    window.addEventListener("focus",check);
    window.addEventListener("online",check);
    document.addEventListener("visibilitychange",check);
    return()=>{
      guard.stop();window.clearInterval(timer);
      window.removeEventListener("focus",check);
      window.removeEventListener("online",check);
      document.removeEventListener("visibilitychange",check);
    };
  },[chatUid]);

  const chatEnabled = useChatLive(chatUid);
  useThemeLoader();
  useEffect(subscribeToFreshReactions, []);

  useEffect(() => beforeAuthStateChanged(auth, async nextUser => {
    if (auth.currentUser && nextUser?.uid !== auth.currentUser.uid) {
      await Promise.allSettled([removeChatPush(),removeTrainerPush(),removeAdminUsagePush()]);
      // Remove the local device subscription as well if a server request failed.
      // Prevent notifications belonging to the former account on a shared device.
      if ("serviceWorker" in navigator) {
        try {
          const registration = await navigator.serviceWorker.getRegistration("/sw.js");
          const subscription = await registration?.pushManager.getSubscription();
          await subscription?.unsubscribe();
        } catch { /* The backend cleanup remains the fallback. */ }
      }
    }
  }), []);


  useEffect(() => {
    try {
      const cached = localStorage.getItem("dolni-lhota-haptics-v1");
      if (cached !== null) setHapticsEnabled(cached !== "false");
    } catch {}

    const handleInteraction = (event: Event) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const interactive = target.closest("button, a, [role='button'], input[type='checkbox'], input[type='radio'], select, summary");
      if (!interactive) return;
      if ((interactive as HTMLButtonElement).disabled) return;
      triggerHaptic();
    };

    document.addEventListener("click", handleInteraction, true);
    return () => document.removeEventListener("click", handleInteraction, true);
  }, []);

  // Globální chování formulářů na mobilu: aktivní pole se při otevření
  // klávesnice automaticky přesune do viditelné části obrazovky. Platí
  // pro RunForm i ostatní formuláře v aplikaci.
  useEffect(() => {
    const scrollActiveFieldIntoView = () => {
      const active = document.activeElement as HTMLElement | null;
      if (!active || !active.matches("input, textarea, select")) return;

      const scrollParent = (() => {
        let node = active.parentElement;
        while (node && node !== document.body) {
          const style = window.getComputedStyle(node);
          const canScroll = /(auto|scroll)/.test(style.overflowY) && node.scrollHeight > node.clientHeight + 4;
          if (canScroll) return node;
          node = node.parentElement;
        }
        return null;
      })();

      const viewport = window.visualViewport;
      const topInset = 72;
      const bottomInset = 20;
      const viewportTop = viewport?.offsetTop ?? 0;
      const viewportBottom = viewport
        ? viewport.offsetTop + viewport.height
        : window.innerHeight;

      const rect = active.getBoundingClientRect();
      let delta = 0;
      if (rect.bottom > viewportBottom - bottomInset) {
        delta = rect.bottom - (viewportBottom - bottomInset);
      } else if (rect.top < viewportTop + topInset) {
        delta = rect.top - (viewportTop + topInset);
      }

      if (Math.abs(delta) < 4) return;

      if (scrollParent) {
        scrollParent.scrollBy({ top: delta, behavior: "instant" });
      } else {
        window.scrollBy({ top: delta, behavior: "smooth" });
      }
    };

    let pendingScroll: number | undefined;
    const scheduleScroll = (delay: number) => {
      window.clearTimeout(pendingScroll);
      pendingScroll = window.setTimeout(scrollActiveFieldIntoView, delay);
    };
    const handleFocus = () => scheduleScroll(120);
    const handleViewportChange = () => {
      if (document.activeElement?.matches("input, textarea, select")) scheduleScroll(80);
    };

    document.addEventListener("focusin", handleFocus);
    const viewport = window.visualViewport;
    viewport?.addEventListener("resize", handleViewportChange);
    viewport?.addEventListener("scroll", handleViewportChange);

    return () => {
      window.clearTimeout(pendingScroll);
      document.removeEventListener("focusin", handleFocus);
      viewport?.removeEventListener("resize", handleViewportChange);
      viewport?.removeEventListener("scroll", handleViewportChange);
    };
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) return;

      try {
        const profile = await getUserProfile(user.uid);
        if (auth.currentUser?.uid !== user.uid) return;
        const defaultNickname = user.email?.split("@")[0] || "uživatel";

        if (!profile) {
          try {
          await mergeUserProfile(user.uid, {
            email: user.email || "",
            nickname: defaultNickname,
            avatarUrl: "",
            theme: "default",
            customColor: "#36D1DC",
            gradientEnabled: true,
            hapticsEnabled: true,
            trainerNotifications: { enabled: true, today: true, tomorrow: true, todayTime: "07:00", tomorrowTime: "18:00" },
            socialNotifications: { likes: true, comments: true, teams: true, challenges: true, chat: true }
          });
          } catch (error) {
            if ((error as {code?:string})?.code === "permission-denied" && auth.currentUser?.uid === user.uid) {
              try { sessionStorage.setItem("dolni-lhota-registration-required", "true"); } catch {}
              await auth.signOut();
              return;
            }
            throw error;
          }
          if (auth.currentUser?.uid !== user.uid) return;
          await mergePublicProfile(user.uid, {
            nickname: defaultNickname,
            avatarUrl: "",
            activityType: "běh"
          });
          return;
        }

        const data = profile;
        if (data.blocked === true || data.deleting === true) {
          try { sessionStorage.setItem("dolni-lhota-blocked", "true"); } catch {}
          await auth.signOut();
          return;
        }

        const update: Record<string, unknown> = {};
        if (!data.nickname) update.nickname = defaultNickname;
        if (!data.theme) update.theme = "default";
        if (!data.customColor) update.customColor = "#36D1DC";
        if (data.gradientEnabled === undefined) update.gradientEnabled = true;
        if (data.hapticsEnabled === undefined) update.hapticsEnabled = true;

        if (data.hapticsEnabled !== undefined) {
          setHapticsEnabled(data.hapticsEnabled !== false);
          try {
            localStorage.setItem(
              "dolni-lhota-haptics-v1",
              data.hapticsEnabled === false ? "false" : "true"
            );
          } catch {}
        }

        if (Object.keys(update).length) {
          await mergeUserProfile(user.uid, update);
        }

        if (auth.currentUser?.uid !== user.uid) return;
        const nickname = typeof update.nickname === "string" ? update.nickname : (data.nickname || defaultNickname);
        const activityType = (data.defaultActivity === "dřepy" || data.defaultActivity === "kliky" || data.defaultActivity === "chůze") ? data.defaultActivity : "běh";
        const published = await getPublicProfile(user.uid);
        if (auth.currentUser?.uid !== user.uid) return;
        if (published?.nickname !== nickname || published?.activityType !== activityType) await mergePublicProfile(user.uid, {nickname,activityType});
      } catch (error) {
        // Profilová synchronizace nesmí shodit zbytek aplikace.
        // Například při krátkém výpadku Firestore má uživatel stále
        // používat aplikaci a případný problém řeší konkrétní obrazovka.
        console.error("Nepodařilo se synchronizovat profil:", error);
      }
    });

    return () => unsubscribe();
  }, []);

  // Private children are not mounted until Firebase has restored a valid user.
  // The same neutral screen covers a signed-out redirect and a returning login.
  if ((protectedPage && (!authReady || !chatUid)) || (authPage && (!authReady || !!chatUid))) {
    return <main className={authPage ? "entry-auth-gate entry-auth-gate--public" : "entry-auth-gate"} role="status" aria-live="polite">
      <RouteLogo/>
      <p>{authReady && !chatUid ? pendingManualLogout() === "/" ? "Přecházím na úvod…" : "Přecházím na přihlášení…" : "Ověřuji přihlášení…"}</p>
    </main>;
  }

  return (
    <>
      {!authPage && <WeatherEffects/>}
      <div className="app-content-layer">
        <NetworkStatus />
        <AppToast />
        <AppConfirmation key={`confirmation:${chatUid}`}/>
        <ActivityOutbox />
        <NotificationPermissionOffer key={`permission:${chatUid}`} uid={chatUid} chatEnabled={chatEnabled===true}/>
        <ChatAvailability.Provider value={chatEnabled}>
          {children}
          {chatEnabled && pathname!=="/android" && <FloatingChat/>}
        </ChatAvailability.Provider>
      </div>
    </>
  );
}

