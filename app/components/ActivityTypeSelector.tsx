"use client";

import { useEffect, useMemo, useRef } from "react";
import { Footprints } from "lucide-react";
import { ACTIVITY_TYPES, activityLabel, recordActivityType } from "../lib/activity";
import type { ActivityType } from "../types";

import { useRunningPointsRules } from "../lib/useRunningPointsRules";

export type { ActivityType } from "../types";


export function ActivityTypeIcon({ type, size = 25 }: { type: ActivityType; size?: number }) {
  if (type === "běh") {
    return (
      <span data-sport={type} className="activity-type-icon activity-type-icon-run" style={{ width: size, height: size }} aria-hidden="true" />
    );
  }
  // Workout Squats: Hugeicons (MIT). Push Up: Icon Pantry (free app use).
  // Shared by forms, results, profiles, galleries, teams and challenges.
  if (type === "dřepy" || type === "kliky") {
    return (
      <svg data-sport={type} className="activity-type-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
        {type === "dřepy" ? <>
          <circle cx="11.5" cy="4.5" r="1.5" />
          <path d="m10.948 21 1.13-3.41c.404-1.215.606-1.823.304-2.244-.301-.42-.94-.42-2.215-.42H8.933m0 0H7.925c-.948 0-1.423 0-1.725-.373-.302-.374-.216-.793-.043-1.633.29-1.406.872-3.153 1.935-4.341.294-.328.44-.492.763-.56s.581.05 1.097.286l1.862.85.783.358c.92.42 1.38.63 1.865.608s.924-.275 1.802-.779L18 8.345m-9.067 6.58c.241-1.315 1.155-4.312 2.88-5.77" />
        </> : <>
          <circle cx="19.5" cy="9.5" r="1.8" />
          <path d="M17 12.5 3 18m13.5-5.2V18M2 21h20" />
        </>}
      </svg>
    );
  }
  return <Footprints data-sport={type} className="activity-type-icon" size={size} strokeWidth={2.7} aria-hidden="true" />;
}

export default function ActivityTypeSelector({
  value,
  onChange,
  ariaLabel = "Typ aktivity",
  disabled = false,
  history,
  types,
}: {
  value: ActivityType;
  onChange: (value: ActivityType) => void;
  ariaLabel?: string;
  disabled?: boolean;
  types?: readonly ActivityType[];
  history?: readonly { type?: string; activityType?: string }[];
}) {
  const { rules } = useRunningPointsRules();
  const available = useMemo(() => {
    if (types) return ACTIVITY_TYPES.filter(type => types.includes(type));
    const historicalTypes = new Set(history?.map(recordActivityType));
    return ACTIVITY_TYPES.filter(type => rules?.activeTypes.includes(type) || historicalTypes.has(type));
  }, [rules, history, types]);
  const first = available[0];
  const valid = available.includes(value);
  useEffect(() => {
    if ((types || rules) && first && !valid && !disabled) onChange(first);
  }, [rules, types, first, valid, disabled, onChange]);
  const rowRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = rowRef.current;
    const track = trackRef.current;
    if (!row || !track) return;
    function sync() {
      if (!row || !track) return;
      const width = row.scrollWidth;
      track.hidden = width <= row.clientWidth;
      if (!track.hidden) {
        track.style.setProperty("--thumb-width", (100 * row.clientWidth / width) + "%");
        track.style.setProperty("--thumb-left", (100 * row.scrollLeft / width) + "%");
      }
    }
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(row);
    for (const button of row.children) observer.observe(button);
    row.addEventListener("scroll", sync, { passive: true });
    return () => {
      observer.disconnect();
      row.removeEventListener("scroll", sync);
    };
  }, [available]);

  const availableKey = available.join("|");
  // Restore a previously selected sport without moving the entire page.
  useEffect(() => {
    const row = rowRef.current;
    const selected = row?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]');
    if (!row || !selected) return;
    const outer = row.getBoundingClientRect(), inner = selected.getBoundingClientRect();
    if (inner.left < outer.left) row.scrollLeft -= outer.left - inner.left;
    else if (inner.right > outer.right) row.scrollLeft += inner.right - outer.right;
  }, [value, availableKey]);

  return (
    <div className="activity-picker">
    <div ref={rowRef} className="activity-type-selector" role="group" aria-label={ariaLabel}>
      {available.map((type) => (
        <button
          key={type}
          type="button"
          className={value === type ? "active" : ""}
          disabled={disabled}
          aria-pressed={value === type}
          onClick={() => onChange(type)}
        >
          <ActivityTypeIcon type={type} />
          <span>{activityLabel(type)}</span>
        </button>
      ))}
    </div>
    <div ref={trackRef} className="activity-scroll-track" hidden aria-hidden="true"><span /></div>
    </div>
  );
}
