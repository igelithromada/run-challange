import {ACTIVITY_TYPES,activityLabel,isStrengthActivity} from "./activity";
import {activityMetrics,formatMetricNumber,activityRateMetric,activityRateLabel,activityRateUnit,paceFromDistance} from "./activityMetrics";
import {resultPeople,formatResultDuration} from "./results";
import {parseActivityDate} from "./runData";
import {challengeUnit,sharedChallenge} from "./challengeMeasurement";
import {communityEventResults,type EventWindow,type EventRun} from "./communityEventResults";
import type {ChallengeData,ChallengeParticipant,RunData,PublicProfileData} from "../types";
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
export type ReportChallenge=ChallengeData & {participants:ChallengeParticipant[]};
export type ReportEvent=EventWindow & {id:string;name:string;place:string};
export type ReportCommunity={challenges:ReportChallenge[];events:ReportEvent[];eventRuns:EventRun[]};
export function overlapsPeriod(start:string,end:string,from:string,to:string){return (!from||end>=from)&&(!to||start<=to);}
export function eventInReport(event:EventWindow,from:string,to:string){
 if(!Number.isFinite(event.startsAt)||!Number.isFinite(event.endsAt??event.startsAt))return false;
 return overlapsPeriod(dateKey.format(new Date(event.startsAt)),dateKey.format(new Date(event.endsAt??event.startsAt)),from,to);
}
function communitySections(data:ReportCommunity,profiles:Record<string,PublicProfileData>,from:string,to:string,now:Date){
 const date=(v:string)=>dateFormatter.format(new Date(v+"T12:00:00Z"));
 const eventDate=new Intl.DateTimeFormat("cs-CZ",{timeZone:"Europe/Prague",day:"numeric",month:"numeric",year:"numeric",hour:"2-digit",minute:"2-digit"});
 const number=(n:unknown)=>formatMetricNumber(Number(n)||0);
 const challenges=data.challenges.filter(c=>!c.deleting&&validReportDate(c.startDate)&&validReportDate(c.endDate)&&c.startDate&&c.endDate&&overlapsPeriod(c.startDate,c.endDate,from,to)).sort((a,b)=>a.startDate.localeCompare(b.startDate));
 const challengeHtml=challenges.map(c=>{
  const shared=sharedChallenge(c.kind),unit=challengeUnit(c.kind),completed=c.state==="completed";
  const status=completed?"Dokončená":c.state==="planned"?"Plánovaná":"Probíhá";
  if (c.scope === "teams") {
   const teams = c.teamStandings || [];
   const rows = teams.map(team => `<tr><td>${number(team.rank)}</td><th scope="row">${escape(team.name)}</th><td>${number(team.result)} ${escape(unit)}</td></tr>`).join("");
   return `<section class="community-item"><h3>${escape(c.name)}</h3><p class="meta">Týmová výzva · ${escape(activityLabel(c.activityType))} · ${status} · ${escape(date(c.startDate))} – ${escape(date(c.endDate))}</p>${rows ? `<table class="challenge-table"><thead><tr><th>Pořadí</th><th>Tým</th><th>Výsledek</th></tr></thead><tbody>${rows}</tbody></table>` : "<p>Bez přihlášených týmů.</p>"}</section>`;
  }
  const members=c.participants.filter(p=>p.active===true);
  const result=(p:ChallengeParticipant)=>Number(completed?(p.finalResult??p.result??0):(p.result??0));
  const ordered=[...members].sort((a,b)=>completed&&!shared?(a.finalRank||Number.MAX_SAFE_INTEGER)-(b.finalRank||Number.MAX_SAFE_INTEGER):result(b)-result(a)||a.id.localeCompare(b.id));
  const rows=ordered.map((p,i)=>`<tr><td>${shared||!completed?"—":p.finalRank||i+1}</td><th scope="row">${escape(profiles[p.userId||p.id]?.nickname||p.nickname||"Uživatel")}</th><td>${number(result(p))} ${escape(unit)}</td><td>${shared||c.state==="planned"?"—":result(p)>=Number(c.goal)?"Splněno":"Nesplněno"}</td></tr>`).join("");
  const winner=completed&&!shared?members.find(p=>p.id===c.winnerId):undefined;
  return `<section class="community-item"><h3>${escape(c.name)}</h3><p class="meta">${escape(shared?"Společný cíl":"Soutěž")} · ${escape(activityLabel(c.activityType))} · ${status} · ${escape(date(c.startDate))} – ${escape(date(c.endDate))}</p><p>Cíl: <b>${number(c.goal)} ${escape(unit)}</b> · Přihlášení: <b>${members.length}</b>${shared?` · Společný výsledek: <b>${number(c.sharedProgress)} ${escape(unit)} (${Number(c.goal)>0?Math.round(Number(c.sharedProgress||0)/Number(c.goal)*100):0} %)</b>`:""}${winner?` · Vítěz: <b>${escape(profiles[winner.userId||winner.id]?.nickname||winner.nickname||"Uživatel")}</b>`:""}</p>${!completed?"<p class='meta'>Průběžné uložené výsledky, nikoli konečné pořadí.</p>":""}${rows?`<table class="challenge-table"><colgroup><col style="width:12%"><col style="width:44%"><col style="width:23%"><col style="width:21%"></colgroup><thead><tr><th>Pořadí</th><th>Účastník</th><th>Výsledek</th><th>Osobní cíl</th></tr></thead><tbody>${rows}</tbody></table>`:"<p>Bez účastníků.</p>"}</section>`;
 }).join("");
 const events=data.events.filter(e=>eventInReport(e,from,to)).sort((a,b)=>a.startsAt-b.startsAt);
 const eventsHtml=events.map(e=>{
  const results=communityEventResults(e,data.eventRuns,+now),members=Object.entries(e.members||{}),values=Object.values(results),strength=isStrengthActivity(e.type);
  const amount=values.reduce((s,r)=>s+r.amount,0),minutes=values.reduce((s,r)=>s+r.minutes,0),unit=strength?"opakování":"km";
  const rate=activityRateMetric(e.type,paceFromDistance(amount,minutes),"average");
  const status=e.startsAt>+now?"Plánovaná":(e.endsAt??e.startsAt)>+now?"Probíhá":"Dokončená";
  const rows=members.sort((a,b)=>(profiles[a[0]]?.nickname||a[1]).localeCompare(profiles[b[0]]?.nickname||b[1],"cs")).map(([id,name])=>`<tr><th scope="row">${escape(profiles[id]?.nickname||name)}</th><td>${results[id]?number(results[id].amount)+" "+unit:"Bez záznamu"}</td><td>${results[id]?escape(formatResultDuration(results[id].minutes)):"—"}</td></tr>`).join("");
  return `<section class="community-item"><h3>${escape(e.name)}</h3><p class="meta">${escape(activityLabel(e.type))} · ${status} · ${escape(eventDate.format(e.startsAt))}${e.endsAt?" – "+escape(eventDate.format(e.endsAt)):""}</p><p>Místo: ${escape(e.place)} · Přihlášení: <b>${members.length}</b></p>${e.startsAt<=+now?`<p>Se záznamem: <b>${values.length}</b> · Společný výkon: <b>${number(amount)} ${unit}</b> · Čas: <b>${escape(formatResultDuration(minutes))}</b>${!strength&&amount>0?" · "+escape(rate.label)+": "+escape(rate.value)+(rate.unit?" "+escape(rate.unit):""):""}</p><p class="meta">Záznamy lze doplnit do 48 hodin po konci. Účast znamená přihlášení, nikoli potvrzenou fyzickou přítomnost.</p>`:""}${rows?`<table class="event-table"><colgroup><col style="width:50%"><col style="width:25%"><col style="width:25%"></colgroup><thead><tr><th>Účastník</th><th>Výkon</th><th>Čas</th></tr></thead><tbody>${rows}</tbody></table>`:"<p>Bez účastníků.</p>"}</section>`;
 }).join("");
 return `<section class="community-report"><h2>Výzvy a společné cíle</h2><p class="meta">Výzvy zasahující do zvoleného období: ${challenges.length}. Výsledky za celý termín výzvy.</p>${challengeHtml||"<p>Žádné výzvy v tomto období.</p>"}</section><section class="community-report"><h2>Společné aktivity</h2><p class="meta">Akce zasahující do zvoleného období: ${events.length}. Výsledky za celý termín akce.</p>${eventsHtml||"<p>Žádné společné aktivity v tomto období.</p>"}</section>`;
}
export function resultsReport(runs:RunData[],profiles:Record<string,PublicProfileData>,from:string,to:string,now:Date,community?:ReportCommunity){
 const filtered=reportRuns(runs,from,to,now);
 const dateLabel=(v:string)=>dateFormatter.format(new Date(v+"T12:00:00Z"));
 const period=from||to?(from?dateLabel(from):"Od začátku")+" – "+(to?dateLabel(to):"dnes"):"Celé období";
 const sections=ACTIVITY_TYPES.map(type=>{
  const items=filtered.filter(r=>(r.type||r.activityType||"běh")===type);
  const strength=isStrengthActivity(type),total=activityMetrics(items);
  const people=resultPeople(items,profiles,strength?"repetitions":"km");
  const rate=activityRateMetric(type,total.pace,"average");
  const paceRanks=new Map(resultPeople(items,profiles,"tempo").filter(p=>p.pace>0).map(p=>[p.uid,p.rank]));
  const rows=people.map(p=>`<tr><td class="rank">${p.rank}.</td><th scope="row">${escape(p.name)}</th><td>${formatMetricNumber(strength?p.repetitions:p.km,strength?0:2)}</td>${strength?"":`<td>${escape(activityRateMetric(type,p.pace).value)}</td><td>${paceRanks.get(p.uid)??"—"}</td>`}<td>${p.count}</td><td>${escape(p.minutes>0?formatResultDuration(p.minutes):"—")}</td></tr>`).join("");
  return `<section class="sport"><h2>${escape(activityLabel(type))}</h2><div class="metrics"><div><span>${strength?"Opakování":"Vzdálenost"}</span><b>${formatMetricNumber(strength?total.repetitions:total.km,strength?0:2)} ${strength?"":"km"}</b></div><div><span>Aktivity</span><b>${total.count}</b></div><div><span>Účastníci</span><b>${people.length}</b></div><div><span>Čas</span><b>${escape(formatResultDuration(total.minutes))}</b></div>${strength?"":`<div><span>${escape(rate.label)}</span><b>${escape(rate.value)}${rate.unit?" "+escape(rate.unit):""}</b></div>`}</div>${rows?`<table class="sport-table ${strength?"strength-table":"distance-table"}"><colgroup>${(strength?[10,40,18,12,20]:[9,28,13,12,13,10,15]).map(width=>`<col style="width:${width}%">`).join("")}</colgroup><thead><tr><th>Pořadí</th><th>Účastník</th><th>${strength?"Opakování":"km"}</th>${strength?"":`<th>${escape(activityRateLabel(type))} ${escape(activityRateUnit(type))}</th><th>Pořadí ${type==="chůze"?"rychlosti":"tempa"}</th>`}<th>Aktivity</th><th>Čas</th></tr></thead><tbody>${rows}</tbody></table>`:"<p>V tomto období nejsou žádné aktivity.</p>"}</section>`;
 }).join("");
 return `<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Dolní Lhota v pohybu – celkové výsledky</title><style>

 @page{size:A4 portrait;margin:14mm}
 *{box-sizing:border-box}
 body{font:13px/1.5 Arial,sans-serif;color:#142938;background:#edf1f3;margin:0}
 main{width:100%;max-width:210mm;margin:20px auto;padding:15mm;background:#fff;overflow-wrap:anywhere}
 header{border-bottom:3px solid #197b83;padding-bottom:12px;margin-bottom:20px;break-inside:avoid}
 h1{font-size:27px;margin:6px 0;color:#163d50}
 h2,h3{color:#163d50;break-after:avoid;page-break-after:avoid}
 h2{font-size:19px;margin:22px 0 8px}h3{font-size:15px;margin:16px 0 4px}
 .community-report{break-before:page}
 .community-item{margin:0 0 22px;padding-bottom:10px;border-bottom:1px solid #d5e0e4}
 .community-item p{margin:6px 0}
 .brand{font-weight:bold;text-transform:uppercase;letter-spacing:1.5px;color:#197b83;font-size:12px}
 .meta{color:#526774;margin:4px 0}
 p{orphans:2;widows:2}
 .metrics{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:0;padding:10px 0;border-block:1px solid #d5e0e4;break-inside:avoid;page-break-inside:avoid;break-after:avoid}
 .metrics:has(>div:nth-child(4):last-child){grid-template-columns:repeat(4,minmax(0,1fr))}
 .metrics div{min-width:0;padding:4px 8px;border-right:1px solid #d5e0e4}
 .metrics div:first-child{padding-left:0}.metrics div:last-child{border-right:0}
 .metrics span{display:block;color:#526774;font-size:10px;line-height:1.4;margin-bottom:4px}
 .metrics b{display:block;font-size:14px;line-height:1.4;overflow-wrap:anywhere}
 table{border-collapse:collapse;width:100%;max-width:100%;margin-top:12px;font-size:11px;table-layout:fixed}
 thead{display:table-header-group}
 thead th{background:#e5edf0;color:#163d50;font-size:10px;line-height:1.35}
 th,td{padding:7px 5px;border-bottom:1px solid #d5e0e4;text-align:right;vertical-align:top;overflow-wrap:anywhere;white-space:normal;line-height:1.45}
 th+th,td+td,th+td,td+th{border-left:1px solid #e4ebee}
 th[scope="row"],thead th:nth-child(2){text-align:left}
 .event-table thead th:first-child{text-align:left}.event-table thead th:nth-child(2){text-align:right}
 tbody th{font-weight:normal}tbody tr:nth-child(even){background:#f6f8f9}
 tr{break-inside:avoid;page-break-inside:avoid}.rank{font-weight:bold}
 footer{margin-top:24px;padding-top:10px;border-top:1px solid #d5e0e4;font-size:10px;color:#526774;break-inside:avoid}
 .toolbar{display:flex;justify-content:center;gap:12px;margin:15px auto}
 .toolbar button{font:inherit;font-weight:bold;background:#197b83;color:white;border:0;border-radius:8px;padding:12px 20px;cursor:pointer}
 @media screen and (max-width:600px){main{margin:0;padding:16px}.metrics{grid-template-columns:repeat(2,minmax(0,1fr))}.metrics:has(>div:nth-child(4):last-child){grid-template-columns:repeat(2,minmax(0,1fr))}table{font-size:10px}th,td{padding:5px 3px}}
 @media print{body{background:#fff;font-size:10pt}main{margin:0;padding:0;max-width:none;width:100%}.toolbar{display:none}table{font-size:9pt}thead th{font-size:8pt}th,td{padding:2mm 1.5mm}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}}

 </style></head><body><div class="toolbar"><button onclick="window.print()">Uložit jako PDF / vytisknout</button></div><main><header><div class="brand">Dolní Lhota v pohybu</div><h1>Celkové výsledky</h1><p class="meta">Období: ${escape(period)}</p><p class="meta">Vytvořeno: ${escape(dateFormatter.format(now))} · ${filtered.length} aktivit · ${new Set(filtered.map(r=>r.uid)).size} účastníků</p></header>${sections}${community?communitySections(community,profiles,from,to,now):""}<footer>Pořadí podle vzdálenosti nebo počtu opakování; tempo běhu a rychlost chůze mají samostatné pořadí. Průměrné tempo běhu je celkový čas dělený vzdáleností; průměrná rychlost chůze je celková vzdálenost dělená časem v hodinách. Zahrnuty jsou dokončené záznamy ve zvoleném období (časové pásmo Europe/Prague).<br>Výsledky výzev a společných aktivit jsou samostatné pohledy na stejné záznamy; nepřičítají se k individuálním souhrnům.<br>Interní přehled komunity · Dolní Lhota v pohybu</footer></main></body></html>`;
}
