"use client";
import Image from "next/image";
import { sharedChallenge, quantityChallenge, challengeUnit } from "../lib/challengeMeasurement";
import typeStyles from "./EventType.module.css";
import { activityLabel } from "../lib/activity";

import RecordCard, { RecordMetrics } from "./RecordCard";
import Metric from "./Metric";
import ChallengeCountdown from "./ChallengeCountdown";
import timingStyles from "./ChallengeCountdown.module.css";
import { RecordCardHeading } from "./ActivityCardContent";
import { formatMetricNumber } from "../lib/activityMetrics";
import Link from "next/link";
import { CalendarDays, ChevronRight, Target, Users, Trophy, Flag } from "lucide-react";
import { ActivityTypeIcon } from "./ActivityTypeSelector";
import { cloudinaryImageUrl } from "../lib/imageUrl";
import type { ChallengeData } from "../types";

type Props = { challenge: ChallengeData; joined: boolean; authorName?: string; detail?: boolean; displayOnly?: boolean; participantsHref?: string; personalResult?: number };

const kindLabel = (kind: ChallengeData["kind"]) => kind === "repetitions" ? "Počet opakování" : kind === "distance" ? "Vzdálenost" : kind === "activities" ? "Počet aktivit" : kind === "activeDays" ? "Aktivní dny" : "Společný cíl";
const dateLabel = (value: string, year = false) => new Date(value + "T12:00:00").toLocaleDateString("cs-CZ", { day: "numeric", month: "numeric", ...(year ? { year: "numeric" as const } : {}) });

export default function ChallengeSummaryCard({ challenge, joined, authorName, detail = false, displayOnly = false, participantsHref, personalResult }: Props) {
  const Heading = detail ? "h1" : "h3";
  const teams = challenge.scope === "teams";
  const shared = sharedChallenge(challenge.kind);
  const distance = quantityChallenge(challenge.kind);
  const unit = challengeUnit(challenge.kind);
  const goal = Number(challenge.goal);
  const total = Number(challenge.sharedProgress || 0);
  const state = challenge.state === "active" ? "Probíhá" : challenge.state === "planned" ? "Plánovaná" : "Dokončená";
  return <RecordCard className={`record-summary-card ${typeStyles.card}`} data-event-type={teams?"team":shared?"goal":"competition"}>
    <RecordCardHeading title={<Heading>{challenge.name}</Heading>}
      avatar={<span className="activity-avatar" aria-hidden="true">
        {challenge.avatarUrl ? <Image unoptimized width={96} height={96} src={cloudinaryImageUrl(challenge.avatarUrl, 96)} alt="" loading="lazy" decoding="async"/> : teams ? <Flag size={22}/> : shared ? <Target size={22}/> : <Trophy size={22}/>}
      </span>}
      meta={<span className="challenge-state-label">{state}</span>}
    >
      <small className={`challenge-activity-label activity-kind-label ${typeStyles.label}`}><ActivityTypeIcon type={challenge.activityType} size={16}/>{teams?"Týmová výzva":shared?"Společný cíl":"Soutěž"} · {activityLabel(challenge.activityType)}</small>
    </RecordCardHeading>
    {challenge.description && <div className={detail ? "activity-description" : "activity-description challenge-summary-description"}>{challenge.description}</div>}
    {(detail || teams) && <RecordMetrics>
      {!teams && <Metric icon={<Target size={19}/>} label="Cíl" tone="target" value={formatMetricNumber(goal, distance ? 1 : 0)} unit={unit}/>}
      <Metric icon={<Users size={19}/>} label={teams ? "Týmy" : "Účastníci"} tone="count" href={participantsHref} value={Number(challenge.participantCount || 0)}/>
    </RecordMetrics>}
    <div className={`activity-metrics ${timingStyles.timing}`} data-metric-layout="row">
      <Metric icon={<CalendarDays/>} label="Termín" tone="time" className={timingStyles.period} value={<span className={timingStyles.dates}><span><small>Od</small> {dateLabel(challenge.startDate, true)}</span><span><small>Do</small> {dateLabel(challenge.endDate, true)}</span></span>}/>
      <ChallengeCountdown startDate={challenge.startDate} endDate={challenge.endDate} completed={challenge.state === "completed"}/>
    </div>
    {sharedChallenge(challenge.kind) && <div className="challenge-shared-progress">
      <span>Společně {total.toLocaleString("cs-CZ", { maximumFractionDigits: 1 })} z {goal.toLocaleString("cs-CZ")} {unit}</span>
      <progress max={goal > 0 ? goal : 1} value={Math.min(Math.max(0, total), goal > 0 ? goal : 1)} aria-label="Plnění společného cíle" />
    </div>}
    {!detail && !teams && !shared && joined && personalResult !== undefined && <div className="challenge-shared-progress"><span>Tvůj výsledek: {formatMetricNumber(personalResult,distance?1:0)} / {formatMetricNumber(goal,distance?1:0)} {unit}</span><progress max={goal>0?goal:1} value={Math.min(Math.max(0,personalResult),goal>0?goal:1)} aria-label="Plnění tvého cíle"/></div>}
    <footer className="activity-card-actions record-summary-footer">
      <span>{joined ? teams ? "Tvůj tým je přihlášený · " : "Účastníš se · " : ""}{kindLabel(challenge.kind)}{!detail && !teams && !shared && !(joined && personalResult!==undefined) ? ` · ${formatMetricNumber(goal,distance?1:0)} ${unit}` : ""}</span>
      {detail || displayOnly ? (authorName && <span>Autor: {authorName}</span>) : <Link href={`/challenges/${encodeURIComponent(challenge.id)}`} className="record-detail-link" aria-label={`Detail výzvy ${challenge.name}`}>Detail výzvy <ChevronRight size={16} aria-hidden="true" /></Link>}
    </footer>
  </RecordCard>;
}

