import { ActivityTypeIcon } from "./ActivityTypeSelector";
import { formatPoints } from "./ActivityPointSummary";
import { isStrengthActivity } from "../lib/activity";
import { MapPin, CalendarDays, Clock } from "lucide-react";
import { activityPoints, repetitionPoints, levelThreshold, runningDistancePoints, runningDayBonus } from "../lib/activityPoints";
import { RUN_POINTS, type RunningPointsConfig } from "../lib/runningPointsConfig";

function example(days: readonly number[], rules: RunningPointsConfig) {
  // Start on a Monday and fix the evaluation date to the last example day.
  const runs = days.map((km, index) => ({ id: String(index), km, timestamp: new Date(Date.UTC(2026, 10, 23 + index, 12)) }));
  return activityPoints(runs, runs.at(-1)?.timestamp.getTime(), rules);
}

export default function RunningPointsRules({ detailed = false, rules = RUN_POINTS, activityType }: { activityType?: string; detailed?: boolean; rules?: RunningPointsConfig }) {
  const strength = isStrengthActivity(activityType);
  const walk = activityType === "chůze";
  const exercise = activityType === "kliky" ? "Kliky" : "Dřepy";
  const first = example([5], rules).records.get("0");
  const second = example([5, 5], rules).records.get("1");
  const hasBonus = rules.weeklyBonuses.some(bonus => bonus > 0);
  return <details className="running-points-rules">
    <summary>{detailed ? "Přesný výpočet a příklady" : "Pravidla bodování"}</summary>
    <div className="running-rules-tables">
      {!strength && <section>
        <h4 data-point-tone="distance"><MapPin size={18} aria-hidden="true"/> {activityType ? walk ? "Chůze" : "Běh" : "Běh a chůze"} · vzdálenost</h4>
        <small>Body se počítají od {rules.minimumKm} km.</small>
        <table aria-label="Body za vzdálenost"><tbody>
          {Array.from(new Set([rules.minimumKm, 2, 3, 5, 10, 15, 20].filter(km => km >= rules.minimumKm))).sort((a,b) => a-b).map(km => <tr key={km}><th scope="row">{km.toLocaleString("cs-CZ")} km</th><td>{runningDistancePoints(km, rules)} bodů</td></tr>)}
        </tbody></table>
        {rules.distanceBonusCapKm > 0 && <small>Bonus za délku roste do {rules.distanceBonusCapKm} km.</small>}
      </section>}
      {(strength || !activityType) && <section>
        <h4 data-point-tone="distance">
          {(!activityType || activityType === "kliky") && <ActivityTypeIcon type="kliky"/>}
          {(!activityType || activityType === "dřepy") && <ActivityTypeIcon type="dřepy"/>}
          {activityType ? exercise : "Kliky a dřepy"} · opakování</h4>
        <small>Jeden bod za každých započatých 10 opakování v záznamu.</small>
        <table aria-label="Body za opakování"><tbody>
          {[1, 11, 21, 31, 41].map(start => <tr key={start}><th scope="row">{start}–{start + 9} opakování</th><td>{formatPoints(repetitionPoints(start))}</td></tr>)}
        </tbody></table>
      </section>}
      <section>
        <h4 data-point-tone="consistency"><CalendarDays size={18} aria-hidden="true"/> Pravidelnost</h4>
        {strength && hasBonus ? <small>Aktivita se započítá do počtu aktivních dní v týdnu. Výši denního bonusu určuje vzdálenost z běhu a chůze.</small> : hasBonus ? <>
          <small>Aktivní dny v jednom týdnu (po–ne).</small>
          <table aria-label="Denní bonus za pravidelnost"><tbody>
            {rules.weeklyBonuses.map((_, i) => <tr key={i}><th scope="row">{i+1}. aktivní den</th><td>+{runningDayBonus(Math.max(rules.minimumKm, rules.fullDayBonusKm), i+1, rules)} bodů</td></tr>)}
          </tbody></table>
          <small>Výši denního bonusu určuje vzdálenost. Plný bonus od {Math.max(rules.minimumKm, rules.fullDayBonusKm)} km za den. Při kratší vzdálenosti je nižší. Nejvýše jeden denní bonus.</small>
        </> : <small>Bonus je vypnutý.</small>}
      </section>
      {rules.inactivityPercent > 0 && <section>
        <h4 data-point-tone="inactivity"><Clock size={18} aria-hidden="true"/> Neaktivita</h4>
        <table aria-label="Odečet za neaktivitu"><tbody><tr><th scope="row">Každých {rules.inactivityDays} dní bez bodované aktivity</th><td className="running-rules-deduction">−{rules.inactivityPercent} %</td></tr></tbody></table>
      </section>}
      {!strength && first && second && <section><h4>Příklad {walk ? "chůze" : "běhu"} na 5 km</h4><table aria-label="Příklad bodování"><tbody>
        <tr><th scope="row">První den</th><td>{first.distancePoints + first.consistencyPoints} bodů</td></tr>
        <tr><th scope="row">Druhý den</th><td>{second.distancePoints + second.consistencyPoints} bodů</td></tr>
      </tbody></table></section>}
    </div>
    {detailed && <>
      <dl>
        <dt>Body za jeden běh</dt>
        <dd>Zaokrouhli({rules.perKm} × km × (1 + min(km, {rules.distanceBonusCapKm}) / {rules.distanceDivisor})).</dd>
        <dt>Denní bonus</dt>
        <dd>Základ za první až sedmý aktivní den je {rules.weeklyBonuses.join(", ")} bodů. Denní bonus = zaokrouhli(základ × min(1, (denní km / {rules.fullDayBonusKm})²)), nejméně 1 bod při kladné sazbě. Denní kilometry jsou součet bodovaných běhů a chůze. Druhý běh téhož dne dostane pouze rozdíl proti už započtenému bonusu.</dd>
        <dt>Odečet a čas</dt>
        <dd>Za každé ukončené období bez bodované aktivity se stav násobí {((100 - rules.inactivityPercent) / 100).toLocaleString("cs-CZ")}. Běhy a odečty se počítají časově od nejstaršího záznamu. Zůstatek se zaokrouhlí až pro zobrazení a úroveň. Dny i týdny se počítají v pásmu Europe/Prague.</dd>
        <dt>Úrovně</dt>
        <dd>Úroveň n začíná na {rules.levelFactor} × n × (n − 1) bodech. Úroveň 2 je od {levelThreshold(2, rules)} bodů, úroveň 3 od {levelThreshold(3, rules)} a úroveň 5 od {levelThreshold(5, rules)}.</dd>
      </dl>
      <ul>
        <li>Jeden běh na 10 km získá {example([10], rules).total} bodů. Pět běhů po 2 km v různých dnech získá {example(Array(5).fill(2), rules).total} bodů.</li>
        <li>Dva běhy po 20 km v různých dnech získají {example([20, 20], rules).total} bodů. Sedm běhů po 5 km získá {example(Array(7).fill(5), rules).total} bodů.</li>
      </ul>
    </>}
  </details>;
}
