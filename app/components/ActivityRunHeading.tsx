"use client";

import { useEffect, useRef, useState, type ComponentProps } from "react";
import { type ActivityPoints } from "../lib/activityPoints";
import { usePointScore } from "../lib/usePointScore";
import { useRunningPointsRules } from "../lib/useRunningPointsRules";
import { useScoringDay } from "../lib/useScoringDay";
import ActivityLevelButton from "./ActivityLevelButton";
import { ActivityCardHeading } from "./ActivityCardContent";
import { LevelShield } from "./ActivityPointSummary";

type Props = Omit<ComponentProps<typeof ActivityCardHeading>, "badge" | "points" | "headingRef"> & {
  uid: string;
  recordId: string;
  score?: ActivityPoints;
};

export default function ActivityRunHeading({ uid, recordId, score, ...heading }: Props) {
  const headingRef = useRef<HTMLElement>(null);
  const [nearViewport, setNearViewport] = useState(false);
  useEffect(() => {
    const target = headingRef.current;
    if (score || !target || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(entries => {
      setNearViewport(entries.some(entry => entry.isIntersecting));
    }, { rootMargin: "160px" });
    observer.observe(target);
    return () => observer.disconnect();
  }, [score]);

  const day = useScoringDay();
  const { rules } = useRunningPointsRules();
  const remote = usePointScore(uid,recordId,!score && (nearViewport || typeof IntersectionObserver === "undefined"),day,rules);
  const current = score ?? remote;

  const level = current && <span className="activity-level-indicator" role="img" aria-label={`Úroveň ${current.level}`}>
    <LevelShield level={current.level} tone={current.rank.tone}/>
  </span>;
  const points = current?.records.has(recordId) &&
    <ActivityLevelButton score={current} nickname={heading.nickname} recordId={recordId} activityType={heading.activityType}/>;

  return <ActivityCardHeading {...heading} headingRef={headingRef} badge={level} points={points}/>;
}
