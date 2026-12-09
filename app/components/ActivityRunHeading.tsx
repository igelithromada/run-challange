"use client";

import { useEffect, useMemo, useRef, useState, type ComponentProps } from "react";
import { activityPoints, type ActivityPoints } from "../lib/activityPoints";
import { personalHistoryQuery } from "../lib/services/runs";
import { useRunningPointsRules } from "../lib/useRunningPointsRules";
import { useScoringDay } from "../lib/useScoringDay";
import { auth } from "../lib/firebase";
import { useSharedFirestoreQuery } from "../lib/useSharedFirestoreQuery";
import type { RunData } from "../types";
import ActivityLevelButton from "./ActivityLevelButton";
import { ActivityCardHeading } from "./ActivityCardContent";
import { LevelShield } from "./ActivityPointSummary";

const summaryCache = new WeakMap<RunData[], { day: number; score: ActivityPoints }>();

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

  const query = useMemo(() => personalHistoryQuery(uid), [uid]);
  const shouldListen = !score && (nearViewport || typeof IntersectionObserver === "undefined");
  const { data, loading, error } = useSharedFirestoreQuery<RunData>("personal-history:v2:" + uid, query, shouldListen);
  const [lastScore, setLastScore] = useState<{ uid: string; viewer: string; score: ActivityPoints } | null>(null);
  const day = useScoringDay();
  const { rules } = useRunningPointsRules();
  let current = score;
  if (!current && rules && !loading && (!error || data.length)) {
    let cached = summaryCache.get(data);
    if (cached?.day !== day || cached.score.rules !== rules) {
      cached = { day, score: activityPoints(data, undefined, rules) };
      summaryCache.set(data, cached);
    }
    current = cached.score;
  }
  const viewer = auth.currentUser?.uid;
  const freshScore = current;
  useEffect(() => {
    if (freshScore && viewer) setLastScore(previous => previous?.score === freshScore && previous.viewer === viewer && previous.uid === uid ? previous : { uid, viewer, score: freshScore });
  }, [freshScore, viewer, uid]);
  if (!current && viewer && lastScore?.viewer === viewer && lastScore.uid === uid && lastScore.score.rules === rules) current = lastScore.score;

  const level = current && <span className="activity-level-indicator" role="img" aria-label={`Úroveň ${current.level}`}>
    <LevelShield level={current.level} tone={current.rank.tone}/>
  </span>;
  const points = current?.records.has(recordId) &&
    <ActivityLevelButton score={current} nickname={heading.nickname} recordId={recordId} activityType={heading.activityType}/>;

  return <ActivityCardHeading {...heading} headingRef={headingRef} badge={level} points={points}/>;
}
