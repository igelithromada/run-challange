import { ActivityTypeIcon } from "./ActivityTypeSelector";
import { formatPoints } from "./ActivityPointSummary";
import { ACTIVITY_TYPES, activityLabel, isStrengthActivity } from "../lib/activity";
import { CalendarDays, Clock } from "lucide-react";
import { performancePoints, repsPerPoint, levelThreshold } from "../lib/activityPoints";
import { RUN_POINTS, type RunningPointsConfig } from "../lib/runningPointsConfig";


export default function RunningPointsRules({ detailed = false, rules = RUN_POINTS, activityType }: { activityType?: string; detailed?: boolean; rules?: RunningPointsConfig }) {
  const types = activityType ? ACTIVITY_TYPES.filter(type => type === activityType) : rules.activeTypes;
  const hasBonus = rules.weeklyBonuses.some(bonus => bonus > 0);
  return <details className="running-points-rules">
    <summary>{detailed ? "Přesný výpočet a příklady" : "Pravidla bodování"}</summary>
    <div className="running-rules-tables">
      {types.map(type => {
        const strength = isStrengthActivity(type);
        const amounts = strength ? [1, 2, 5, 10].map(n => n * repsPerPoint(type)) :
          Array.from(new Set([rules.minimumKm, 2, 3, 5, 10, 15, 20].filter(km => km >= rules.minimumKm))).sort((a,b) => a-b);
        return <section key={type}>
          <h4 data-point-tone="distance"><ActivityTypeIcon type={type}/> {activityLabel(type)} · {strength ? "opakování" : "vzdálenost"}</h4>
          <small>{strength ? `1 bod za každých ${repsPerPoint(type)} dokončených opakování. Série se během dne sčítají.` :
            `Body se počítají od ${rules.minimumKm.toLocaleString("cs-CZ")} km v jednom záznamu.`}</small>
          <table aria-label={activityLabel(type)}><tbody>{amounts.map(n => <tr key={n}><th scope="row">{n.toLocaleString("cs-CZ")} {strength ? "opakování" : "km"}</th><td>{formatPoints(performancePoints(type, n, rules))}</td></tr>)}</tbody></table>
          {!strength && <small>{rules.distanceBonusCapKm > 0
            ? `Čím delší trasa, tím více bodů připadá na kilometr. Bonus za délku roste do ${rules.distanceBonusCapKm.toLocaleString("cs-CZ")} km. Každý další kilometr se počítá stejnou zvýšenou sazbou.`
            : "Bonus za délku je vypnutý."}</small>}
        </section>;
      })}
      <section>
        <h4 data-point-tone="consistency"><CalendarDays size={18} aria-hidden="true"/> Pravidelnost</h4>
        {hasBonus ? <>
          <small>Za den stačí celkem {rules.minimumKm} km během či chůzí, 10 kliků nebo 20 dřepů. Den se počítá jednou. Týden začíná v pondělí.</small>
          <table aria-label="Denní bonus za pravidelnost"><tbody>
            {rules.weeklyBonuses.map((_, i) => <tr key={i}><th scope="row">{i+1}. aktivní den</th><td>+{rules.weeklyBonuses[i]} bodů</td></tr>)}
          </tbody></table>
        </> : <small>Bonus je vypnutý.</small>}
      </section>
      {rules.inactivityPercent > 0 && <section>
        <h4 data-point-tone="inactivity"><Clock size={18} aria-hidden="true"/> Neaktivita</h4>
        <table aria-label="Odečet za neaktivitu"><tbody><tr><th scope="row">Každých {rules.inactivityDays} dní bez bodované aktivity</th><td className="running-rules-deduction">−{rules.inactivityPercent} % bodů</td></tr></tbody></table>
        <small>Odečet se počítá z aktuálního zůstatku bodů. Další bodovaná aktivita obnoví odpočet dní.</small>
      </section>}
    </div>
    {detailed && <>
      <dl>
        <dt>Body za jeden běh</dt>
        <dd>Zaokrouhli({rules.perKm} × km × (1 + min(km, {rules.distanceBonusCapKm}) / {rules.distanceDivisor})). U chůze se takto získané body násobí 0,75 a znovu zaokrouhlí.</dd>
        <dt>Odečet a čas</dt>
        <dd>Za každé ukončené období bez bodované aktivity se stav násobí {((100 - rules.inactivityPercent) / 100).toLocaleString("cs-CZ")}. Aktivity a odečty se počítají časově od nejstaršího záznamu. Zůstatek se zaokrouhlí až pro zobrazení a úroveň. Dny i týdny se počítají v pásmu Europe/Prague.</dd>
        <dt>Úrovně</dt>
        <dd>Úroveň n začíná na {rules.levelFactor} × n × (n − 1) bodech. Úroveň 2 je od {levelThreshold(2, rules)} bodů, úroveň 3 od {levelThreshold(3, rules)} a úroveň 5 od {levelThreshold(5, rules)}.</dd>
      </dl>

    </>}
  </details>;
}
