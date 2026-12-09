import { useState } from "react";
import { ArrowDown, CalendarDays, MapPin, Shield } from "lucide-react";
import type { ActivityPoints, RecordPoints } from "../lib/activityPoints";

const number = new Intl.NumberFormat("cs-CZ");
const counted = (value: number, forms: readonly [string, string, string]) =>
  `${number.format(value)} ${forms[value === 1 ? 0 : value >= 2 && value <= 4 ? 1 : 2]}`;
export const formatPoints = (value: number) => counted(value, ["bod", "body", "bodů"]);
const gainedPoints = (value: number) => (value > 0 ? "+" : "") + formatPoints(value);

export function LevelShield({ level, tone }: { level: number; tone: ActivityPoints["rank"]["tone"] }) {
  return <span className="level-shield" data-level-tone={tone} aria-hidden="true">
    <Shield strokeWidth={1.6} />
    <b>{number.format(level)}</b>
  </span>;
}

export default function ActivityPointSummary({ score, record, collapsible = false, details }: {
  score: ActivityPoints; record?: RecordPoints | null; collapsible?: boolean; details?: import("react").ReactNode;
}) {
  const { level, levelStart, nextLevelAt, rank, total } = score;
  const amounts = record ?? score;
  const [expanded,setExpanded]=useState(false);
  const showDetails=!collapsible||expanded;
  return <div className="activity-point-summary">
    {showDetails && (record === null ? <p className="activity-point-empty">Body se počítají za běh a chůzi od {score.rules.minimumKm} km a za opakování kliků a dřepů.</p> : <>
      <ul className="activity-point-sources">
        <li className="activity-point-source-card" data-point-tone="distance">
          <div className="activity-point-source-heading"><span className="activity-point-source-icon"><MapPin aria-hidden="true"/></span><strong>Výkon</strong></div>
          <b>{gainedPoints(amounts.distancePoints)}</b>
        </li>
        <li className="activity-point-source-card" data-point-tone="consistency">
          <div className="activity-point-source-heading"><span className="activity-point-source-icon"><CalendarDays aria-hidden="true"/></span><strong>Pravidelnost</strong></div>
          <b>{gainedPoints(amounts.consistencyPoints)}</b>
        </li>
      </ul>
      <div className="activity-point-connector" data-branches="2" aria-hidden="true"><ArrowDown /></div>
      {record && <>
        <div className="activity-point-total"><span>Za tuto aktivitu</span><strong>{gainedPoints(record.distancePoints + record.consistencyPoints)}</strong></div>
        <ArrowDown className="activity-point-arrow" aria-hidden="true" />
      </>}
      <div className="activity-point-level-divider" aria-hidden="true" />
    </>)}
    <div className="activity-point-level">
      <div className="activity-point-level-heading">
        <LevelShield level={level} tone={rank.tone}/>
        <div><strong>Úroveň {number.format(level)}</strong><span>{rank.name}</span></div>
      </div>
      <div className="activity-point-progress-values">
        <strong>{formatPoints(total)}</strong><span>{formatPoints(nextLevelAt)}</span>
      </div>
      <progress value={total - levelStart} max={nextLevelAt - levelStart}
        aria-label={`Postup do úrovně ${level + 1}`} aria-valuetext={`Zbývá ${formatPoints(nextLevelAt - total)}`} />
      <small>Do úrovně {number.format(level + 1)} zbývá {formatPoints(nextLevelAt - total)}.</small>
      {showDetails && score.deducted > 0 &&
        <p className="activity-point-deduction">Za pauzy odečteno <b>−{formatPoints(score.deducted)}</b></p>}
    </div>
    {collapsible&&<button type="button" className="run-secondary-button" aria-expanded={expanded} onClick={()=>setExpanded(v=>!v)}>{expanded?"Skrýt podrobnosti":"Zobrazit podrobnosti"}</button>}
    {showDetails&&details}
  </div>;
}
