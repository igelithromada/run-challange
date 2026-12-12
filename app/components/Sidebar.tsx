"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import WeatherVisual from "./WeatherVisual";
import { UserRound, X } from "lucide-react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "../lib/firebase";
import { getUserProfile } from "../lib/services/users";
import { NAVIGATION_GROUPS, NAVIGATION_ITEMS } from "../lib/navigation";
import { usePathname, useRouter } from "next/navigation";

type SidebarProps = { visible: boolean; onClose: () => void };

export default function Sidebar({ visible, onClose }: SidebarProps) {
  const [isAdmin, setIsAdmin] = useState(false);
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const router = useRouter();
  const pathname = usePathname();
  const panel = useRef<HTMLElement>(null);

  const handleNavigation = (id: string) => {
    const item = NAVIGATION_ITEMS.find(entry => entry.id === id);
    if (!item || (item.adminOnly && !isAdmin)) return;
    onClose();
    if (pathname !== item.route) router.push(item.route);
  };

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async user => {
      if (!active) return;
      setIsAdmin(false);
      setNickname("");
      setEmail(user?.email || "");
      if (!user) return;
      try {
        const profile = await getUserProfile(user.uid);
        if (active && auth.currentUser?.uid === user.uid) {
          setIsAdmin(profile?.role === "admin");
          setNickname(profile?.nickname || "");
        }
      } catch { /* The account link stays available with the email as its label. */ }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (!visible) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
      if (event.key !== "Tab" || !panel.current) return;
      const buttons = [...panel.current.querySelectorAll<HTMLElement>("button:not(:disabled), a[href]")];
      const first = buttons[0], last = buttons.at(-1);
      if (!first || !last) return;
      const focused = document.activeElement;
      if (!panel.current.contains(focused) || (event.shiftKey ? focused === first : focused === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [visible, onClose]);

  useEffect(() => {
    if (!visible) return;
    const previous = document.activeElement;
    panel.current?.querySelector<HTMLButtonElement>(".site-sidebar-icon-button")?.focus();
    return () => {
      if (previous instanceof HTMLElement && previous.isConnected) previous.focus({ preventScroll: true });
    };
  }, [visible]);

  // Measure the tallest label across every navigation group, not just one row.
  useEffect(() => {
    const root = panel.current;
    if (!visible || !root) return;
    const tiles = Array.from(root.querySelectorAll<HTMLButtonElement>(".site-sidebar-grid > .site-sidebar-item"));
    const measure = () => {
      let tallest = 0;
      for (const tile of tiles) {
        const label = tile.querySelector<HTMLElement>(":scope > .sidebar-item-label");
        const icon = tile.querySelector<HTMLElement>(":scope > svg, :scope > .sidebar-weather-symbol");
        if (!label) continue;
        const style = getComputedStyle(tile);
        const px = (value: string) => parseFloat(value) || 0;
        const height = label.scrollHeight + (icon?.getBoundingClientRect().height || 22) + px(style.rowGap) + px(style.paddingTop) + px(style.paddingBottom) + px(style.borderTopWidth) + px(style.borderBottomWidth);
        tallest = Math.max(tallest, Math.ceil(height) + 2);
      }
      const next = `${tallest}px`;
      if (root.style.getPropertyValue("--sidebar-measured-height") !== next) root.style.setProperty("--sidebar-measured-height", next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    tiles.forEach(tile => {const label=tile.querySelector<HTMLElement>(":scope > span");if(label)observer.observe(label);});
    measure();
    return () => {observer.disconnect();root.style.removeProperty("--sidebar-measured-height");};
  }, [visible, isAdmin]);

  if (!visible) return null;

  return createPortal(
    <div className="site-sidebar-overlay" onClick={onClose} role="dialog" aria-modal="true" aria-label="Navigační nabídka">
      <nav ref={panel} className="site-sidebar-panel" onClick={event => event.stopPropagation()} aria-label="Hlavní navigace">
        <div className="site-sidebar-header">
          <div className="site-sidebar-identity">
            <span className="app-crest" aria-hidden="true" />
            <div>
              <span className="site-sidebar-name">Dolní Lhota v pohybu</span>
              {(nickname || email) && <small className="site-sidebar-subtitle">{nickname || email}</small>}
            </div>
          </div>
          <button type="button" className="site-sidebar-icon-button" onClick={onClose} aria-label="Zavřít navigaci">
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        <button type="button" className={`site-sidebar-profile${pathname === "/profile" ? " is-active" : ""}`} aria-current={pathname === "/profile" ? "page" : undefined} onClick={() => { onClose(); router.push("/profile"); }}>
          <span className="site-sidebar-profile-icon"><UserRound size={22} aria-hidden="true" /></span>
          <span className="site-sidebar-profile-copy">
            <strong>Můj účet</strong>
            <small>Profil a heslo</small>
          </span>
        </button>

        <div className="site-sidebar-groups">
          {NAVIGATION_GROUPS.map(group => {
            const items = NAVIGATION_ITEMS.filter(item =>
              item.group === group.id && (!item.adminOnly || isAdmin)
            );
            if (!items.length) return null;

            return (
              <section
                className="site-sidebar-section"
                key={group.id}
                aria-labelledby={`sidebar-group-${group.id}`}
              >
                <h2 id={`sidebar-group-${group.id}`}>{group.label}</h2>
                <div className="site-sidebar-grid">
                  {items.map(item => {
                    const { id, label, Icon, route } = item;
                    const isActive = pathname === route || (route !== "/" && pathname.startsWith(route + "/"));

                    return (
                      <button
                        key={id}
                        type="button"
                        className={`site-sidebar-item${isActive ? " is-active" : ""}`}
                        onClick={() => handleNavigation(id)}
                        aria-current={isActive ? "page" : undefined}
                      >
                        {id === "weather" && isActive ? <WeatherVisual type="PARTLY_CLOUDY" size={22} className="sidebar-weather-symbol"/> : <Icon size={22} strokeWidth={2} aria-hidden="true" />}
                        <span className="sidebar-item-label">{label}</span>
                      </button>
                    );
                  })}
                </div>
              </section>
            );
          })}
        </div>

        <button type="button" className="site-sidebar-item sidebar-close" onClick={onClose}>
          <X size={20} aria-hidden="true" />
          <span>Zavřít</span>
        </button>
      </nav>
    </div>,
    document.body
  );
}
