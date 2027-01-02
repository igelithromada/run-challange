"use client";
import {useDefaultActivity} from "../lib/useBrowserPreference";
import DateTimeField from "../components/DateTimeField";
import { localDateKey } from "../lib/calendarDates";
import { ACTIVITY_TYPES, isStrengthActivity } from "../lib/activity";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { useRouter } from "next/navigation";
import { Search, SlidersHorizontal, FileDown, Trophy, RefreshCw } from "lucide-react";
import useAdminGuard from "../lib/useAdminGuard";
import { showAppToast } from "../components/AppToast";
import { activityRateLabel, activityRateGap, formatMetricNumber } from "../lib/activityMetrics";
import RecordCard from "../components/RecordCard";
import ResultsSummary from "../components/ResultsSummary";
import ResultsPersonRow from "../components/ResultsPersonRow";
import { auth } from "../lib/firebase";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import ActivityTypeSelector from "../components/ActivityTypeSelector";
import LoadingSkeleton from "../components/LoadingSkeleton";
import { useCommunityResults } from "../lib/useCommunityResults";
import { mergeSportMetrics } from "../lib/resultsLedger";
import { useSharedFirestoreQuery } from "../lib/useSharedFirestoreQuery";
import { filteredRunsQuery } from "../lib/services/runs";
import { readCommunity } from "../lib/services/community";
import { getPublicProfiles } from "../lib/services/publicProfiles";
import {
  RESULT_ALPHABET,
  resultLetter,
  aggregateResultPeople,
  rankResultPeople,
  resultRuns,
  visiblePeople,
  type ResultPerson,
} from "../lib/results";
import type { ActivityType, PublicProfileData, RunData } from "../types";
const RESULTS_DATE_FILTER_KEY = "dolni-lhota-results-date-filter-v1";
export default function StatisticsPage() {
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false),
    [uid, setUid] = useState(""),
    [selectedType, setSelectedType] = useDefaultActivity(),
    [view, setView] = useState<"já" | "jednotlivci" | "týmy">("jednotlivci"),
    [metric, setMetric] = useState<"km" | "tempo" | "repetitions">("km"),
    [sort, setSort] = useState<"rank" | "alpha">("rank"),
    [startDate, setStartDate] = useState(""),
    [endDate, setEndDate] = useState(""),
    [search, setSearch] = useState(""),
    [profiles, setProfiles] = useState<Record<string, PublicProfileData>>({}),
    [activeLetter, setActiveLetter] = useState("");
  const [teamData,setTeamData] = useState<{bySport:Record<ActivityType,ResultPerson[]>;joinedIds:string[];key:string} | null>(null);
  const [teamError,setTeamError] = useState(false);
  const [datesReady,setDatesReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const adminAccess=useAdminGuard(false);
  const [exporting,setExporting]=useState(false);
  const [draftFrom,setDraftFrom]=useState("");
  const [draftTo,setDraftTo]=useState("");
  const listRef = useRef<HTMLElement>(null);
  const applyDates = (from: string, to: string) => {
    setStartDate(from);
    setEndDate(to);
    try { localStorage.setItem(RESULTS_DATE_FILTER_KEY, JSON.stringify({ from, to })); } catch {}
  };
  const closeFilters = () => {
    applyDates(draftFrom,draftTo);
    setFiltersOpen(false);
  };
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(RESULTS_DATE_FILTER_KEY) || "null");
      const today = localDateKey(new Date());
      const valid = (value: unknown): value is string => typeof value === "string" && (value === "" || (/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) && value <= today && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value));
      if (saved && valid(saved.from) && valid(saved.to) && (!saved.from || !saved.to || saved.from <= saved.to)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect -- Restore stored date filters after hydration before issuing a Firestore query.
        setStartDate(saved.from);
        setEndDate(saved.to);
      }
    } catch {}
    setDatesReady(true);
  }, []);
  useEffect(() => {
    return onAuthStateChanged(auth, (user) => {
      if (!user) {
        setUid("");
        setProfiles({});
        router.push("/login");
      } else setUid(user.uid);
    });
  }, [router]);
  const invalidDates = !!startDate && !!endDate && startDate > endDate;
  const query = useMemo(
    () =>
      filteredRunsQuery(
        invalidDates ? undefined : startDate || undefined,
        invalidDates ? undefined : endDate || undefined,
      ),
    [startDate, endDate, invalidDates],
  );
  const individual = useCommunityResults(uid,startDate,endDate,attempt,datesReady&&!invalidDates&&view!=="týmy");
  const fallback = individual.status==="fallback";
  const individualPeople = individual.bySport?.[selectedType];
  const state = useSharedFirestoreQuery<RunData>(
    `runs:statistics:${attempt}:${invalidDates ? "invalid" : startDate || "all"}:${endDate || "all"}`,
    query,
    datesReady && !invalidDates && view!=="týmy" && fallback,
  );
  const filtered = useMemo(
    () => resultRuns(state.data, selectedType, startDate, endDate),
    [state.data, selectedType, startDate, endDate],
  );
  useEffect(() => {
    if(view==="týmy" || !datesReady) return;
    let active = true;
    const ids = [...new Set(individualPeople?.map(person=>person.uid) ?? filtered.map(run=>run.uid))];
    if (!ids.length) return;
    void getPublicProfiles(ids).then((next) => {
      if (active) setProfiles(next);
    });
    return () => {
      active = false;
    };
  }, [filtered,individualPeople,view,datesReady,uid]);
  const teamKey = JSON.stringify([uid,startDate,endDate,attempt]);
  const teamScopeKey = JSON.stringify([view,teamKey,datesReady,invalidDates]);
  const [teamScope, setTeamScope] = useState(teamScopeKey);
  if (teamScope !== teamScopeKey) {
    setTeamScope(teamScopeKey);
    setTeamError(false);
  }
  useEffect(()=>{
    if(view!=="týmy" || !uid || invalidDates || !datesReady) return;
    const controller=new AbortController();
    void readCommunity<{bySport:Record<ActivityType,ResultPerson[]>;joinedIds:string[]}>("teamResults",undefined,{signal:controller.signal,filters:{activityType:"all",from:startDate,to:endDate}}).then(data=>{
      if(!controller.signal.aborted) setTeamData({...data,key:teamKey});
    }).catch(()=>{if(!controller.signal.aborted)setTeamError(true);});
    return ()=>controller.abort();
  },[view,uid,invalidDates,datesReady,startDate,endDate,teamKey]);
  const strength = isStrengthActivity(selectedType);
  const effectiveMetric = strength ? "repetitions" : metric === "repetitions" ? "km" : metric;
  const aggregated = useMemo(() => individualPeople ? individualPeople.map(person=>({...person,name:profiles[person.uid]?.nickname?.trim()||person.name,avatarUrl:profiles[person.uid]?.avatarUrl||person.avatarUrl})) : aggregateResultPeople(filtered, profiles), [filtered, profiles,individualPeople]);
  const people = useMemo(() => rankResultPeople(view==="týmy" ? (teamData?.key===teamKey ? teamData.bySport[selectedType] || [] : []) : aggregated, effectiveMetric), [aggregated, effectiveMetric, view, teamData, teamKey, selectedType]);
  const scope = useMemo(() => view === "já" ? filtered.filter((run) => run.uid === uid) : filtered, [view, filtered, uid]);
  const individualTotals = useMemo(()=>individual.status==="ready" ? mergeSportMetrics(view==="já"?aggregated.filter(p=>p.uid===uid):aggregated,selectedType):undefined,[individual.status,aggregated,view,uid,selectedType]);
  const historyTypes = useMemo(()=>individual.bySport?ACTIVITY_TYPES.filter(type=>individual.bySport?.[type]?.length).map(type=>({type})):state.data,[individual.bySport,state.data]);
  const filterCount = Number(!!(startDate || endDate));
  const periodLabel =
    startDate || endDate
      ? `${startDate ? new Date(startDate + "T12:00:00").toLocaleDateString("cs-CZ") : "Od začátku"} – ${endDate ? new Date(endDate + "T12:00:00").toLocaleDateString("cs-CZ") : "dnes"}`
      : "Celé období";
  const visible = useMemo(() => visiblePeople(view === "já" ? people.filter(p => p.uid === uid) : people, view === "já" ? "" : search, sort === "alpha"), [people, view, uid, search, sort]);
  const letters = new Set(visible.map((p) => resultLetter(p.name)));
  const showPodium =
    view !== "já" && sort === "rank" && !search.trim();
  const ranked = people.filter((p) =>
    effectiveMetric === "km"
        ? p.km > 0
        : effectiveMetric === "repetitions" ? p.repetitions > 0 : p.pace > 0,
  );
  const myRankIndex = ranked.findIndex(p => p.uid === uid);
  const myRank = ranked[myRankIndex];
  const leader = ranked[0];
  const gap = myRank && leader ? Math.max(0, effectiveMetric === "repetitions" ? leader.repetitions - myRank.repetitions : leader.km - myRank.km) : 0;
  const podium = showPodium ? ranked.slice(0, 3) : [];
  const podiumIds = new Set(podium.map((p) => p.uid));
  const rows = visible.filter((p) => !podiumIds.has(p.uid));
  const jump = (letter: string) => {
    if (!letters.has(letter)) return;
    setActiveLetter(letter);
    const element = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>("[data-letter]") || [],
    ).find((node) => node.dataset.letter === letter);
    element?.scrollIntoView({ block: "start", behavior: "instant" });
  };
  const personRow = (person: ResultPerson, winner = false) => (
    <ResultsPersonRow type={selectedType}
      key={person.uid}
      person={person}
      alpha={sort === "alpha" || view === "já"}
      mine={view==="týmy" ? !!teamData?.joinedIds.includes(person.uid) : person.uid === uid}
      team={view==="týmy"}
      winner={winner}
      onOpen={() => router.push((view==="týmy" ? "/teams/" : "/user/") + encodeURIComponent(person.uid))}
    />
  );
  return (
    <>
      <Navbar
        title="Výsledky"
        onMenuClick={() => setMenuVisible(true)}
        onHomeClick={() => router.push("/app")}
      />
      <Sidebar
        visible={menuVisible}
        onClose={() => setMenuVisible(false)}
      />
      <main
        className="container statistics-page unified-results"
      >
        <ActivityTypeSelector value={selectedType} onChange={setSelectedType} history={historyTypes} types={view==="týmy" ? ACTIVITY_TYPES : undefined}/>
        <div className="results-main-tabs results-scope-tabs" style={{gridTemplateColumns:"repeat(3,minmax(0,1fr))"}} role="group" aria-label="Rozsah výsledků">
          <button type="button" aria-pressed={view==="jednotlivci"} onClick={()=>{setView("jednotlivci");setSearch("");}}>Jednotlivci</button>
          <button type="button" aria-pressed={view==="já"} onClick={()=>{setView("já");setSearch("");}}>Já</button>
          <button type="button" aria-pressed={view==="týmy"} onClick={()=>{setView("týmy");setSearch("");}}>Týmy</button>
        </div>
        <div
          className="results-main-tabs results-ranking-tabs"
          role="group"
          aria-label="Řazení výsledků"
        >
          {(
            [
              ...(strength ? [{ id: "repetitions", label: "Opakování" }] as const : [{ id: "km", label: "Kilometry" }, { id: "tempo", label: activityRateLabel(selectedType) }] as const),
            ] as const
          ).map((item) => (
            <button
              type="button"
              key={item.id}
              aria-pressed={(view==="já" || sort==="rank") && effectiveMetric === item.id}
              onClick={() => {setMetric(item.id);setSort("rank");}}
            >
              {item.label}
            </button>
          ))}
          {view!=="já" && <button type="button" aria-pressed={sort==="alpha"} onClick={()=>setSort("alpha")}>Abecedně</button>}
        </div>
        <div className="results-tools">
          {view!=="já" && <label className="results-search">
            <Search size={18} />
            <input
              type="search"
              value={search}
              placeholder={view==="týmy" ? "Najít tým…" : "Najít účastníka…"}
              aria-label={view==="týmy" ? "Hledat tým podle názvu" : "Hledat uživatele podle přezdívky"}
              onChange={(event) => {
                setSearch(event.target.value);
              }}
            />
          </label>}
          <button
            type="button"
            className="results-filter-toggle ui-quiet-action app-period-filter-button"
            data-filtered={filterCount>0}
            aria-expanded={!!filtersOpen}
            aria-controls="results-filters"
            onClick={() => {
              if(filtersOpen) closeFilters();
              else {setDraftFrom(startDate);setDraftTo(endDate);setFiltersOpen(true);}
            }}
          >
            <SlidersHorizontal size={18} />
            Filtry{filterCount > 0 && <span>{filterCount}</span>}
          </button>
        </div>
        <section
          id="results-filters"
          className="results-filter-panel app-period-fields"
          hidden={!filtersOpen}
          aria-label="Filtry výsledků"
        >
          <label>
            Od data
            <DateTimeField
              type="date" label="Od data" clearable
              value={filtersOpen ? draftFrom : startDate}
              max={draftTo || localDateKey(new Date())}
              onChange={(value) => {if(value>localDateKey(new Date()))return;setDraftFrom(value);if(value&&draftTo&&value>draftTo)setDraftTo("");}}
            />
          </label>
          <label>
            Do data
            <DateTimeField
              type="date" label="Do data" clearable
              value={filtersOpen ? draftTo : endDate}
              min={draftFrom || undefined}
              max={localDateKey(new Date())}
              onChange={(value) => {if(value>localDateKey(new Date()))return;setDraftTo(value);if(value&&draftFrom&&value<draftFrom)setDraftFrom("");}}
            />
          </label>
          <div className="results-filter-actions app-period-actions">
            <button
              type="button"
              onClick={() => {
                setDraftFrom("");setDraftTo("");
              }}
            >
              Zrušit filtry
            </button>
            <button type="button" className="run-primary-button app-period-apply" onClick={closeFilters}>
              Hotovo
            </button>
          </div>
        </section>
        <div className="results-context-row"><p className="results-context">
          {view === "já" ? "Moje výsledky" : view==="týmy" ? "Výsledky týmů" : "Všichni účastníci"} ·{" "}
          {periodLabel}
          {sort === "alpha" && view !== "já" ? " · Abecedně" : ""}
        </p>
        <div className="results-inline-actions">
        {adminAccess==="allowed" && <button className="run-secondary-button results-pdf-button ui-quiet-action" type="button" disabled={exporting||invalidDates} onClick={async()=>{
          if(exporting)return;
          const user=auth.currentUser;if(!user)return;
          const popup=window.open("","_blank");
          if(!popup){showAppToast("Povol otevření nového okna pro PDF.","error");return;}
          popup.opener=null;
          popup.document.title="Připravuji výsledky";
          popup.document.body.textContent="Připravuji přehled výsledků…";
          setExporting(true);
          try{
            const token=await user.getIdToken();
            if(auth.currentUser?.uid!==user.uid)throw new Error("Přihlášení se změnilo.");
            const response=await fetch("/api/admin/results-report?"+new URLSearchParams({from:startDate,to:endDate}),{headers:{Authorization:"Bearer "+token},cache:"no-store"});
            if(!response.ok)throw new Error("Přehled se nepodařilo vytvořit.");
            const html=await response.text();
            if(auth.currentUser?.uid!==user.uid||popup.closed)throw new Error("Export byl přerušen.");
            popup.document.open();popup.document.write(html);popup.document.close();
          }catch(error){popup.close();showAppToast(error instanceof Error?error.message:"Export se nezdařil.","error");}
          finally{setExporting(false);}
        }}><FileDown size={18}/>{exporting?"Připravuji PDF…":"PDF celkových výsledků"}</button>}
        {!invalidDates && (view==="týmy" ? teamData?.key===teamKey : individual.status==="ready") && <button type="button" className="ui-icon-button results-refresh-button" aria-label="Obnovit výsledky" title="Obnovit výsledky" onClick={()=>setAttempt(v=>v+1)}><RefreshCw size={18} aria-hidden="true"/></button>}</div></div>
        {invalidDates && (
          <p className="app-period-error" role="alert">Začátek nesmí být po konci období.</p>
        )}
        {view!=="týmy" && fallback && state.error && (
          <p role="status">
            Výsledky se nepodařilo obnovit.
            {state.data.length
              ? " Zobrazuji poslední načtené údaje."
              : ""}
            <button className="run-secondary-button" onClick={() => setAttempt(value => value + 1)}>Zkusit znovu</button>
          </p>
        )}
        {!invalidDates && (view==="týmy" && teamError ? <p role="alert">Výsledky týmů se nepodařilo načíst. <button className="run-secondary-button" onClick={()=>{setTeamError(false);setAttempt(v=>v+1);}}>Zkusit znovu</button></p> : (view==="týmy" ? teamData?.key!==teamKey : (individual.status==="loading" || (fallback && state.loading && !state.data.length))) ? (
          <LoadingSkeleton count={3} />
        ) : (
          <>
            {view!=="týmy" && <ResultsSummary runs={scope} type={selectedType} mine={view==="já"} totals={individualTotals} participants={individualTotals?aggregated.length:undefined}/>}
            {search.trim() && (
              <p className="chart-hint">
                Nalezeno: {visible.length}.{view!=="týmy" && " Souhrn nahoře platí pro celé zvolené období."}
              </p>
            )}
            {!!podium.length && (
              <section className="results-section results-leaders">
                <h2>Stupně vítězů</h2>
                <div className="unified-results-list results-compact-list">
                  {podium.map((p) => personRow(p, true))}
                </div>
              </section>
            )}
            {sort==="alpha" && view!=="já" && visible.length>0 && <nav className="results-alphabet" aria-label="Abecední navigace">
              {RESULT_ALPHABET.map(letter=><button type="button" key={letter} disabled={!letters.has(letter)} aria-label={`Přejít na ${letter}`} aria-current={letters.has(letter)&&activeLetter===letter?"location":undefined} onClick={()=>jump(letter)}>{letter}</button>)}
            </nav>}
            {view === "já" ? <RecordCard className="results-my-ranking">
              <h2><Trophy size={20} aria-hidden="true"/> Moje umístění</h2>
              {myRank ? <>
                <div className="results-my-position"><strong>{myRankIndex + 1}. místo</strong><small>z {ranked.length} účastníků · {effectiveMetric === "tempo" ? (selectedType==="chůze"?"podle rychlosti":"podle tempa") : effectiveMetric === "repetitions" ? "podle opakování" : "podle kilometrů"}</small></div>
                {myRankIndex === 0 ? <p>Jsi na prvním místě.</p> : <div className="results-my-gap"><span>Ztráta na první místo</span><strong>{effectiveMetric === "tempo" ? activityRateGap(selectedType,myRank.pace,leader.pace) : formatMetricNumber(gap, effectiveMetric === "repetitions" ? 0 : 2) + (effectiveMetric === "km" ? " km" : " opak.")}</strong></div>}
              </> : <p>V tomto období zatím nemáš výsledek.</p>}
            </RecordCard> : <section
              ref={listRef}
              className="unified-results-list results-compact-list"
              aria-label="Seznam účastníků a výsledků"
            >
              {!visible.length ? (
                <p>{view==="týmy" ? "Žádný tým neodpovídá výběru." : "Žádný účastník neodpovídá výběru."}</p>
              ) : (
                rows.map((person, index) => (
                  <React.Fragment key={person.uid}>
                    {sort === "alpha" &&
                      (index === 0 ||
                        resultLetter(rows[index - 1].name) !==
                          resultLetter(person.name)) && (
                        <h3
                          className="results-letter-heading"
                          data-letter={resultLetter(person.name)}
                        >
                          {resultLetter(person.name)}
                        </h3>
                      )}
                    {personRow(person)}
                  </React.Fragment>
                ))
              )}
            </section>}
          </>
        ))}
      </main>
    </>
  );
}

