"use client";
import { useEffect, useState } from "react";
import styles from "./ChallengeCountdown.module.css";
import { Clock3 } from "lucide-react";

// Convert a Prague calendar date to its midnight instant, including DST.
const formatter = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Prague", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" });
function midnight(date: string, nextDay = false) {
  const utc = Date.parse(date + "T00:00:00Z") + (nextDay ? 86400000 : 0);
  if (!Number.isFinite(utc)) return NaN;
  let instant = utc;
  for (let i = 0; i < 2; i++) {
    const parts = formatter.formatToParts(instant);
    const get = (type: string) => Number(parts.find(p => p.type === type)?.value);
    const local = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    instant += utc - local;
  }
  return instant;
}

export default function ChallengeCountdown({ startDate, endDate, completed, meetingAt, meetingEnd }: { startDate?: string; endDate?: string; completed: boolean; meetingAt?: number; meetingEnd?: number }) {
  const [now, setNow] = useState<number | null>(null);
  const start = meetingAt !== undefined ? (meetingEnd===undefined?0:meetingAt) : midnight(startDate || "");
  const end = meetingEnd ?? meetingAt ?? midnight(endDate || "", true);
  useEffect(() => {
    if (completed || !Number.isFinite(start) || !Number.isFinite(end) || end <= start) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const stop = () => { if (timer !== undefined) { clearInterval(timer); timer = undefined; } };
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (current >= end) stop();
    };
    const syncVisibility = () => {
      stop();
      if (document.hidden) return;
      tick();
      if (Date.now() < end) timer = setInterval(tick, 1000);
    };
    syncVisibility();
    document.addEventListener("visibilitychange", syncVisibility);
    return () => { stop(); document.removeEventListener("visibilitychange", syncVisibility); };
  }, [start, end, completed]);
  if (completed || now === null || !Number.isFinite(start) || !Number.isFinite(end) || end <= start || now >= end) return null;
  const planned = now < start;
  const label = meetingAt !== undefined ? (meetingEnd === undefined || planned ? "Do srazu" : "Do konce") : planned ? "Do startu" : "Do konce";
  const seconds = Math.ceil(((planned ? start : end) - now) / 1000);
  const values = [Math.floor(seconds / 86400), Math.floor(seconds / 3600) % 24, Math.floor(seconds / 60) % 60, seconds % 60];
  const labels = ["Dny", "Hod", "Min", "Sek"];
  return <div className={`app-metric ${styles.countdown}`} data-metric-tone={planned ? "time" : "success"} aria-label={label}>
    <div className="app-metric-heading"><span className="app-metric-icon" aria-hidden="true"><Clock3/></span><span>{label}</span></div>
    <div className={styles.digits} role="timer" aria-live="off">
      {values.map((value, i) => <div key={i} className={styles.unit}>
        <strong>{String(value).padStart(2, "0")}</strong><small>{labels[i]}</small>
      </div>)}
    </div>
  </div>;
}
