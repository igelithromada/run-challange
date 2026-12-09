import {ACTIVITY_TYPES,activityLabel,isStrengthActivity} from "./activity";
import {activityMetrics,formatMetricNumber,formatCompactActivityTime} from "./activityMetrics";
import {resultPeople,formatResultDuration} from "./results";
import {parseActivityDate} from "./runData";
import type {RunData,PublicProfileData} from "../types";
const escape=(value:unknown)=>String(value??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]!));
const dateFormatter=new Intl.DateTimeFormat("cs-CZ",{timeZone:"Europe/Prague",day:"numeric",month:"long",year:"numeric"});
const dateKey=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Prague",year:"numeric",month:"2-digit",day:"2-digit"});
export function validReportDate(value:string){
 if(!value)return true;
 return /^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
}
export function reportRuns(runs:RunData[],from:string,to:string,now:Date){
 return runs.filter(run=>{const time=parseActivityDate(run.timestamp);if(!run.uid||run.deleting||!time||time>now)return false;const day=dateKey.format(time);return (!from||day>=from)&&(!to||day<=to);});
}
export function resultsReport(runs:RunData[],profiles:Record<string,PublicProfileData>,from:string,to:string,now:Date){
 const filtered=reportRuns(runs,from,to,now);
 const dateLabel=(v:string)=>dateFormatter.format(new Date(v+"T12:00:00Z"));
 const period=from||to?(from?dateLabel(from):"Od začátku")+" – "+(to?dateLabel(to):"dnes"):"Celé období";
 const sections=ACTIVITY_TYPES.map(type=>{
  const items=filtered.filter(r=>(r.type||r.activityType||"běh")===type);
  const strength=isStrengthActivity(type),total=activityMetrics(items);
  const people=resultPeople(items,profiles,strength?"repetitions":"km");
  const paceRanks=new Map(resultPeople(items,profiles,"tempo").filter(p=>p.pace>0).map(p=>[p.uid,p.rank]));
  const rows=people.map(p=>`<tr><td class="rank">${p.rank}.</td><th scope="row">${escape(p.name)}</th><td>${formatMetricNumber(strength?p.repetitions:p.km,strength?0:2)}</td>${strength?"":`<td>${p.pace>0?escape(formatCompactActivityTime(p.pace)):"—"}</td><td>${paceRanks.get(p.uid)??"—"}</td>`}<td>${p.count}</td><td>${escape(p.minutes>0?formatResultDuration(p.minutes):"—")}</td></tr>`).join("");
  return `<section class="sport"><h2>${escape(activityLabel(type))}</h2><div class="metrics"><div><span>${strength?"Opakování":"Vzdálenost"}</span><b>${formatMetricNumber(strength?total.repetitions:total.km,strength?0:2)} ${strength?"":"km"}</b></div><div><span>Aktivity</span><b>${total.count}</b></div><div><span>Účastníci</span><b>${people.length}</b></div><div><span>Čas</span><b>${escape(formatResultDuration(total.minutes))}</b></div>${strength?"":`<div><span>Průměrné tempo</span><b>${total.pace>0?escape(formatCompactActivityTime(total.pace))+" /km":"—"}</b></div>`}</div>${rows?`<table><thead><tr><th>Pořadí</th><th>Účastník</th><th>${strength?"Opakování":"km"}</th>${strength?"":"<th>Tempo /km</th><th>Pořadí tempa</th>"}<th>Aktivity</th><th>Čas</th></tr></thead><tbody>${rows}</tbody></table>`:"<p>V tomto období nejsou žádné aktivity.</p>"}</section>`;
 }).join("");
 return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Dolní Lhota v pohybu – celkové výsledky</title><style>
 @page{size:A4 portrait;margin:14mm}*{box-sizing:border-box}body{font:13px/1.5 Arial,sans-serif;color:#142938;background:#edf1f3;margin:0}main{max-width:210mm;margin:20px auto;padding:15mm;background:#fff}header{border-bottom:3px solid #197b83;padding-bottom:12px;margin-bottom:20px}h1{font-size:27px;margin:6px 0;color:#163d50}h2{font-size:19px;color:#163d50;margin:22px 0 8px;break-after:avoid}.brand{font-weight:bold;text-transform:uppercase;letter-spacing:1.5px;color:#197b83;font-size:12px}.meta{color:#526774;margin:4px 0}.metrics{display:flex;flex-wrap:wrap;gap:12px;padding:12px 0;border-top:1px solid #d5e0e4;border-bottom:1px solid #d5e0e4;break-inside:avoid}.metrics div{flex:1;min-width:85px}.metrics span{display:block;color:#526774;font-size:10px}.metrics b{font-size:15px}table{border-collapse:collapse;width:100%;margin-top:12px;font-size:11px;table-layout:auto}thead{display:table-header-group}thead th{background:#e5edf0;color:#163d50;text-align:right;font-size:10px}th,td{padding:7px 5px;border-bottom:1px solid #d5e0e4;text-align:right;vertical-align:top}th:nth-child(2){text-align:left;overflow-wrap:anywhere;max-width:70mm}tbody th{font-weight:normal}tbody tr:nth-child(even){background:#f6f8f9}tr{break-inside:avoid}.rank{font-weight:bold}footer{margin-top:24px;padding-top:10px;border-top:1px solid #d5e0e4;font-size:10px;color:#526774}.toolbar{display:flex;justify-content:center;gap:12px;margin:15px auto}.toolbar button{font:inherit;font-weight:bold;background:#197b83;color:white;border:0;border-radius:8px;padding:12px 20px;cursor:pointer}@media(max-width:600px){main{margin:0;padding:16px}table{font-size:10px}th,td{padding:5px 3px}}@media print{body{background:#fff}main{margin:0;padding:0;max-width:none}.toolbar{display:none}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}
 </style></head><body><div class="toolbar"><button onclick="window.print()">Uložit jako PDF / vytisknout</button></div><main><header><div class="brand">Dolní Lhota v pohybu</div><h1>Celkové výsledky</h1><p class="meta">Období: ${escape(period)}</p><p class="meta">Vytvořeno: ${escape(dateFormatter.format(now))} · ${filtered.length} aktivit · ${new Set(filtered.map(r=>r.uid)).size} účastníků</p></header>${sections}<footer>Pořadí podle vzdálenosti nebo počtu opakování; tempo má samostatné pořadí. Průměrné tempo je celkový čas dělený vzdáleností. Zahrnuty jsou dokončené záznamy ve zvoleném období (časové pásmo Europe/Prague).<br>Interní přehled komunity · Dolní Lhota v pohybu</footer></main></body></html>`;
}
