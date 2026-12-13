export const WEEKDAYS = ["Po", "Út", "St", "Čt", "Pá", "So", "Ne"];

export function localDateKey(date: Date) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

export function addDays(date: Date, days: number) {
  const result = new Date(date);
  result.setDate(result.getDate() + days);
  return result;
}

export const weekStart = (date: Date) => addDays(date, -((date.getDay() + 6) % 7));

export function calendarMonthWeeks(month: Date) {
  const first = new Date(month.getFullYear(), month.getMonth(), 1, 12);
  const last = new Date(month.getFullYear(), month.getMonth() + 1, 0, 12);
  const weeks = [];
  for (let start = weekStart(first); start <= last; start = addDays(start, 7)) {
    weeks.push(WEEKDAYS.map((_, offset) => addDays(start, offset)));
  }
  return weeks;
}


// Community statistics use Prague calendar days regardless of device timezone.
// Resolve each midnight independently so DST transition days span 23/25 hours.
const pragueParts = new Intl.DateTimeFormat("en-GB", {
  timeZone:"Europe/Prague", year:"numeric", month:"2-digit", day:"2-digit",
  hour:"2-digit", minute:"2-digit", second:"2-digit", hourCycle:"h23",
});
export function pragueMidnight(day:string, nextDay=false):Date {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day)) return new Date(NaN);
  const target=new Date(day+"T00:00:00Z");
  if(!Number.isFinite(+target)||target.toISOString().slice(0,10)!==day) return new Date(NaN);
  if(nextDay) target.setUTCDate(target.getUTCDate()+1);
  let candidate=+target;
  for(let i=0;i<4;i++){
    const parts=Object.fromEntries(pragueParts.formatToParts(new Date(candidate)).map(p=>[p.type,p.value]));
    const wall=Date.UTC(Number(parts.year),Number(parts.month)-1,Number(parts.day),Number(parts.hour),Number(parts.minute),Number(parts.second));
    const correction=+target-wall;
    if(!correction)break;
    candidate+=correction;
  }
  return new Date(candidate);
}
