import { ACTIVITY_TYPES, activityAmount, recordActivityType, isStrengthActivity } from "./activity";
import { parseActivityDate } from "./runData";
import type { ActivityType, RunData } from "../types";

const day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
const median = (values: number[]) => {
  const sorted = [...values].sort((a,b)=>a-b);
  const mid = Math.floor(sorted.length/2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid-1]+sorted[mid])/2;
};
export function returnMotivation(runs: readonly RunData[], registeredAt: string | undefined, now: Date, available: readonly ActivityType[], badWeather = false) {
  const entries = runs.flatMap(run => {
    const date = parseActivityDate(run.timestamp), amount = activityAmount(run);
    const type = ACTIVITY_TYPES.find(t=>t===recordActivityType(run));
    return date && date <= now && amount > 0 && type ? [{date, amount, type}] : [];
  }).sort((a,b)=>+b.date-+a.date).slice(0,5);
  if (!available.length) return null;
  if (!entries.length) {
    const registered = registeredAt ? new Date(registeredAt) : null;
    if (!registered || !Number.isFinite(+registered) || day(now)-day(registered)<7) return null;
    return {title:"První krok se počítá", detail:"Zatím nemáš žádný záznam.", advice:"Zkus dnes krátkou aktivitu podle chuti. Nemusíš nic překonávat."};
  }
  const days = [...new Set(entries.map(e=>day(e.date)))];
  const gaps = days.slice(1).map((d,i)=>days[i]-d);
  const threshold = gaps.length ? Math.max(3,Math.ceil(median(gaps)*1.5)) : 14;
  const elapsed = day(now)-days[0];
  if (elapsed < threshold) return null;
  const counts = new Map<ActivityType,number>();
  for (const e of entries) if (available.includes(e.type)) counts.set(e.type,(counts.get(e.type)||0)+1);
  const preferred = [...counts].sort((a,b)=>b[1]-a[1])[0]?.[0];
  const longPause = elapsed >= Math.max(14,threshold*2);
  const title = longPause ? "Každý návrat se počítá" : "Čas na trochu pohybu?";
  const detail = `Od poslední aktivity uplynulo ${elapsed} ${elapsed>=2&&elapsed<=4?"dny":"dní"}.`;
  let advice = "Zkus dnes krátkou aktivitu podle chuti. Stačí malý krok.";
  if (preferred) {
    const typical = median(entries.filter(e=>e.type===preferred).map(e=>e.amount));
    const amount = typical*(longPause?.3:.5);
    const km = Math.min(3,Math.floor(amount*10)/10);
    const reps = Math.min(20,Math.floor(amount));
    if (badWeather && !isStrengthActivity(preferred)) advice = "Venku nejsou ideální podmínky. Zkus lehké rozhýbání doma nebo počkej na lepší počasí.";
    else if (preferred==="běh") advice = km>=.2 ? `Co takhle pohodový běh na ${km.toLocaleString("cs-CZ")} km? Tempo není důležité.` : "Co takhle krátký pohodový běh podle pocitu?";
    else if (preferred==="chůze") advice = km>=.2 ? `Co takhle krátká procházka na ${km.toLocaleString("cs-CZ")} km?` : "Co takhle krátká procházka?";
    else advice = reps>=1 ? `Co takhle zkusit ${reps} ${preferred==="kliky"?"opakování kliků":"opakování dřepů"} v klidném tempu?` : "Zkus se lehce rozhýbat podle svých možností.";
  }
  return {title,detail,advice};
}
