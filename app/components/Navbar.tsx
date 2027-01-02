"use client";
import Image from "next/image";
import CloseButton from "./CloseButton";
import { lockOverlayScroll } from "../lib/overlayScrollLock";


import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Flag, Heart, Home, Menu, MessageCircle, Settings, Users } from "lucide-react";
import { auth } from "../lib/firebase";
import { onAuthStateChanged } from "firebase/auth";
import { cachedNotificationCount, clearNotificationCount, loadNotificationCount, NOTIFICATION_REFRESH_MS, rememberNotificationCount } from "../lib/notificationCount";
import { FRESH_REACTION } from "../lib/freshReactionSignal";
import { notificationTarget } from "../lib/notifications/target";
import { cloudinaryImageUrl } from "../lib/imageUrl";

type NavbarProps = {
  onMenuClick?: () => void;
  onHomeClick?: () => void;
  showHome?: boolean;
  title?: string;
};

export default function Navbar({
  onMenuClick,
  onHomeClick,
  showHome = true,
  title = "Dolní Lhota v pohybu",
}: NavbarProps) {
  const [visible, setVisible] = useState(true);
  const lastScrollY = useRef(0);

  useEffect(() => {
    const handleScroll = () => {
      const currentY = window.scrollY;
      const previousY = lastScrollY.current;
      const scrollingDown = currentY > previousY && currentY > 72;
      setVisible(!scrollingDown);
      lastScrollY.current = currentY;
    };

    lastScrollY.current = window.scrollY;
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  return (
    <header className={`site-navbar ${visible ? "is-visible" : "is-hidden"}`} onFocusCapture={()=>setVisible(true)}>
      <div className="site-navbar-inner">
        {showHome ? (
          <button type="button" className="site-navbar-button" onClick={onHomeClick} aria-label="Domů">
            <Home size={21} strokeWidth={2.2} aria-hidden="true" />
          </button>
        ) : (
          <span className="site-navbar-spacer" aria-hidden="true" />
        )}
        <div className="site-navbar-title" title={title}>{title}</div>
        <NotificationsBell />
        {onMenuClick ? <button type="button" className="site-navbar-button" onClick={onMenuClick} aria-label="Otevřít navigaci">
          <Menu size={25} strokeWidth={2.1} aria-hidden="true" />
        </button> : <span className="site-navbar-spacer" aria-hidden="true"/>}
      </div>
    </header>
  );
}


type AppNotification = {
  id: string; type: string; title: string; body: string; runId?: string; teamId?: string; challengeId?: string;
  actorNickname?: string; actorAvatarUrl?: string; read: boolean; createdAt?: string | null;
};

function NotificationsBell() {
  const router = useRouter();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [open, setOpen] = useState(false);

  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const requestVersion = useRef(0);
  const mutationBusy = useRef(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelOpen = useRef(false);
  const detailPending = useRef(false);

  const load = useCallback(async () => {
    const user = auth.currentUser;
    if (!user || mutationBusy.current || detailPending.current) return;
    const version = ++requestVersion.current;
    detailPending.current = true;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/notifications", { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
      if (!response.ok) throw new Error("Upozornění se nepodařilo načíst.");
      const data = await response.json();
      if (version !== requestVersion.current || auth.currentUser?.uid !== user.uid) return;
      setNotifications(Array.isArray(data.notifications) ? data.notifications : []);
      const count = Number(data.unreadCount) || 0;
      rememberNotificationCount(user.uid, count);
      setUnreadCount(count);
      setError("");
    } catch {
      if (version === requestVersion.current && auth.currentUser?.uid === user.uid) setError("Upozornění se nepodařilo načíst. Zkus to znovu.");
    } finally {
      detailPending.current = false;
      if (version === requestVersion.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    let checking = false;
    let urgent = false;

    const freshReaction = (event: Event) => {
      if ((event as CustomEvent<{ uid: string }>).detail?.uid !== auth.currentUser?.uid) return;
      urgent = true;
      clearTimeout(timer);
      timer = setTimeout(refresh, 150);
    };

    async function refresh() {
      clearTimeout(timer);
      const user = auth.currentUser;
      if (!active || !user || checking || document.visibilityState !== "visible") return;
      if (mutationBusy.current || (urgent && panelOpen.current && detailPending.current)) {
        timer = setTimeout(refresh, urgent ? 500 : 60_000);
        return;
      }
      const version = requestVersion.current;
      const immediate = urgent;
      urgent = false;
      checking = true;
      try {
        if (immediate && panelOpen.current) {
          await load();
          return;
        }
        const count = await loadNotificationCount(user, immediate);
        if (active && !urgent && auth.currentUser?.uid === user.uid && version === requestVersion.current && !mutationBusy.current) {
          setUnreadCount(count);
          if (!count) setNotifications(previous => previous.some(item => !item.read) ? previous.filter(item => item.read) : previous);
        }
      } catch {
        // Leave the last successful value visible until the next check.
      } finally {
        checking = false;
        if (active && auth.currentUser) {
          const checkedAt = cachedNotificationCount(auth.currentUser.uid)?.checkedAt;
          const remaining = checkedAt === undefined ? 60_000 : checkedAt + NOTIFICATION_REFRESH_MS - Date.now();
          timer = setTimeout(refresh, urgent ? 150 : Math.max(60_000, remaining));
        }
      }
    }

    const unsubscribe = onAuthStateChanged(auth, user => {
      ++requestVersion.current;
      clearTimeout(timer);
      if (!user) clearNotificationCount();
      panelOpen.current = false;
      urgent = false;
      setNotifications([]); setUnreadCount(user ? cachedNotificationCount(user.uid)?.count ?? 0 : 0);
      setOpen(false); setError(""); setLoading(false);
      void refresh();
    });
    window.addEventListener("online", refresh);
    window.addEventListener(FRESH_REACTION, freshReaction);
    document.addEventListener("visibilitychange", refresh);
    function invalidate() { ++requestVersion.current; }
    return () => {
      active = false;
      invalidate();
      unsubscribe(); clearTimeout(timer);
      window.removeEventListener("online", refresh);
      window.removeEventListener(FRESH_REACTION, freshReaction);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [load]);

  const dialogRef = useRef<HTMLDialogElement>(null);
  const close = () => {
    dialogRef.current?.close();
    panelOpen.current = false;
    setOpen(false);
    bellRef.current?.focus();
  };
  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    if (!dialog.open) dialog.showModal();
    const unlock = lockOverlayScroll();
    const viewport=window.visualViewport;
    const fit=()=>dialog.style.setProperty('--overlay-height',`${viewport?.height??window.innerHeight}px`);
    fit();window.addEventListener('resize',fit);viewport?.addEventListener('resize',fit);
    return () => { if (dialog.open) dialog.close(); unlock();window.removeEventListener('resize',fit);viewport?.removeEventListener('resize',fit); };
  }, [open]);

  const markRead = async (notification?: AppNotification) => {
    const user = auth.currentUser;
    if (!user || mutationBusy.current) return false;
    mutationBusy.current = true;
    ++requestVersion.current;
    setLoading(false); setBusy(true); setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch("/api/notifications", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(notification ? { notificationId: notification.id } : { markAll: true }),
      });
      if (!response.ok) throw new Error("Upozornění se nepodařilo označit. Zkus to znovu.");
      if (auth.currentUser?.uid !== user.uid) return false;
      setNotifications(previous => previous.map(item =>
        !notification || item.id === notification.id ? { ...item, read: true } : item));
      const count = notification ? Math.max(0, unreadCount - (notification.read ? 0 : 1)) : 0;
      rememberNotificationCount(user.uid, count);
      setUnreadCount(count);
      return true;
    } catch {
      if (auth.currentUser?.uid === user.uid) setError("Upozornění se nepodařilo označit. Zkus to znovu.");
      return false;
    } finally {
      ++requestVersion.current;
      mutationBusy.current = false;
      setBusy(false);
    }
  };

  const openNotification = async (notification: AppNotification) => {
    if (!(await markRead(notification))) return;
    close();
    const target = notificationTarget(notification);
    if (target) router.push(target);
  };



  if (!open && unreadCount === 0) return null;

  return <div className="notification-wrap">
    <button type="button" ref={bellRef} className="site-navbar-button notification-button" aria-haspopup="dialog" aria-expanded={open} aria-controls="notifications-panel" onClick={() => { panelOpen.current = !open; setOpen(!open); if (!open) void load(); }} aria-label={unreadCount ? `Upozornění, ${unreadCount} nepřečtených` : "Upozornění, žádná nepřečtená"}>
      <Bell size={21} strokeWidth={2.2} aria-hidden="true" />
      {unreadCount > 0 && <span className="notification-badge" aria-hidden="true">{unreadCount > 99 ? "99+" : unreadCount}</span>}
    </button>
    {open && <dialog ref={dialogRef} id="notifications-panel" className="notification-panel"
      aria-labelledby="notification-panel-title" aria-busy={busy || loading}
      onCancel={event => { event.preventDefault(); close(); }}
      onClick={event => { if (event.target === event.currentTarget) {const bounds=event.currentTarget.getBoundingClientRect();if(event.clientX<bounds.left||event.clientX>bounds.right||event.clientY<bounds.top||event.clientY>bounds.bottom)close();} }}>
      <header className="notification-panel-header">
        <div><h2 id="notification-panel-title">Upozornění</h2><small>{unreadCount===1?"1 nepřečtené upozornění":unreadCount>1?`${unreadCount} ${unreadCount<5?"nepřečtená upozornění":"nepřečtených upozornění"}`:"Žádná nepřečtená upozornění"}</small></div>
        <CloseButton onClick={close} label="Zavřít upozornění"/>
      </header>
      {unreadCount > 0 && <button type="button" className="notification-mark-all" disabled={busy} onClick={() => void markRead()}><CheckCheck size={18} aria-hidden="true" /><span>Označit vše jako přečtené</span></button>}
      {error && <div className="notification-error" role="alert">{error}<button type="button" disabled={busy || loading} onClick={() => void load()}>Zkusit znovu</button></div>}
      <div className="notification-list" onClick={event => {
        const button = (event.target as HTMLElement).closest<HTMLButtonElement>("button[data-notification-id]");
        if (!button || button.disabled || !event.currentTarget.contains(button)) return;
        const item = notifications.find(notification => notification.id === button.dataset.notificationId);
        if (item) void openNotification(item);
      }}>
        {notifications.length ? [false, true].map(read => {
          const items = notifications.filter(notification => notification.read === read);
          if (!items.length) return null;
          return <section key={String(read)} className="notification-group" aria-label={read ? "Přečtené" : "Nepřečtené"}>
            <h3 className="notification-group-title">{read ? "Přečtené" : "Nepřečtené"}</h3>
            {items.map(notification => <button type="button" key={notification.id} className={`notification-item${read ? "" : " is-unread"}`} disabled={busy} data-notification-id={notification.id}>
              <span className="notification-avatar" data-notification-type={notification.type}>{notification.actorAvatarUrl ? <Image unoptimized width={64} height={64} src={cloudinaryImageUrl(notification.actorAvatarUrl, 64)} alt="" loading="lazy" decoding="async" /> : notification.teamId ? <Users size={18} /> : notification.challengeId ? <Flag size={18} /> : notification.type === "social_like" ? <Heart size={18} /> : <MessageCircle size={18} />}</span>
              <span className="notification-copy"><strong>{notification.title}</strong><span>{notification.body}</span>{notification.createdAt && <time dateTime={notification.createdAt}>{new Date(notification.createdAt).toLocaleString("cs-CZ", { day: "numeric", month: "numeric", hour: "2-digit", minute: "2-digit" })}</time>}</span>
            </button>)}
          </section>;
        }) : !error && <p className="notification-empty">{loading ? "Načítám upozornění…" : "Zatím žádná upozornění."}</p>}
      </div>
      <button type="button" className="notification-settings" onClick={() => { close(); router.push("/settings#notifications"); }}><Settings size={18} aria-hidden="true" /><span>Nastavení upozornění</span></button>
    </dialog>}
  </div>;
}

