"use client";
import RouteDetailDialog from "../components/RouteDetailDialog";

import { requestConfirmation } from "../components/AppConfirmation";

import React, { useState, useRef } from "react";
import { Map, Download, MapPinned, FileUp, Upload, ChevronDown, Settings2, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import LoadingSkeleton from "../components/LoadingSkeleton";
import RouteMap from "../components/RouteMap";
import RouteOpenButton from "../components/RouteOpenButton";
import {gpxDownloadUrl} from "../lib/gpxSharing";
import FormField from "../components/FormField";
import EntryFormPanel from "../components/EntryFormPanel";
import { parseDistanceKm, type RouteGroup, type RouteItem } from "../lib/routes";
import { analyzeGpx, formatGpxDistance, gpxWarnings, MAX_GPX_SIZE, type GpxSummary } from "../lib/gpx";
import {isRouteDifficulty,resolveRouteDifficulty,ROUTE_DIFFICULTY_LABELS,type RouteDifficultyChoice} from "../lib/routeDifficulty";
import { getRecommendedRouteGroups } from "../lib/recommendedRoutes";
import { auth } from "../lib/firebase";
import useAdminGuard from "../lib/useAdminGuard";
import { showAppToast } from "../components/AppToast";

type AdminRouteItem={id:string;name:string;activity:string;description?:string;gpxUrl?:string;isStatic?:boolean;disabled?:boolean;deleted?:boolean;difficulty?:RouteDifficultyChoice;gpxSummary?:GpxSummary};

export default function RoutesPage() {
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [allGroups, setAllGroups] = useState<RouteGroup[]>([]);
  const [routesLoading, setRoutesLoading] = useState(true);
  const [routesError, setRoutesError] = useState(false);
  const [reloadRoutes, setReloadRoutes] = useState(0);
  const [selectedRoute, setSelectedRoute] = useState<{ route: RouteItem; groupTitle: string } | null>(null);
  const [routeFile, setRouteFile] = useState<File | null>(null);
  const [routeName, setRouteName] = useState("");
  const [routeDescription, setRouteDescription] = useState("");
  const [routeDifficulty,setRouteDifficulty]=useState<RouteDifficultyChoice>("auto");
  const [routeGpxSummary,setRouteGpxSummary]=useState<GpxSummary|null>(null);
  const [fileChecking,setFileChecking]=useState(false);
  const [fileError,setFileError]=useState("");
  const fileVersion=useRef(0);
  const [routeBusy, setRouteBusy] = useState(false);
  const [adminRoutes, setAdminRoutes] = useState<AdminRouteItem[]>([]);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [showRouteForm, setShowRouteForm] = useState(false);
  const [routeSort, setRouteSort] = useState<"shortest" | "longest">("shortest");
  const adminAccess = useAdminGuard(false);

  React.useEffect(() => {
    const controller = new AbortController();
    void getRecommendedRouteGroups(controller.signal).then(groups => {
      if (!controller.signal.aborted) setAllGroups(groups);
    }).catch(() => {
      if (!controller.signal.aborted) setRoutesError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setRoutesLoading(false);
    });
    return () => controller.abort();
  }, [reloadRoutes]);

  const refreshRoutes=()=>{setRoutesLoading(true);setRoutesError(false);setReloadRoutes(value=>value+1);};

  const closeRouteDetail = () => {
    setSelectedRoute(null);
  };

  const loadAdminRoutes = React.useCallback(async () => {
    const currentUser = auth.currentUser;
    if (!currentUser) return;
    try {
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/admin/routes", { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json().catch(() => ({}));
      if(!response.ok)throw new Error(result.error||"Správu tras se nepodařilo načíst.");
      if(auth.currentUser?.uid===currentUser.uid)setAdminRoutes(Array.isArray(result.routes) ? result.routes : []);
    } catch (e) {
      if(auth.currentUser?.uid===currentUser.uid)showAppToast(e instanceof Error ? e.message : "Trasy se nepodařilo načíst.", "error");
    }
  }, []);

  React.useEffect(() => {
    if(adminAccess!=="allowed")return;
    let active=true;
    // Schedule this I/O after the commit and skip a discarded mount.
    queueMicrotask(()=>{if(active)void loadAdminRoutes();});
    return()=>{active=false;};
  }, [adminAccess,loadAdminRoutes]);

  const resetRouteForm = () => {
    setEditingRouteId(null); setShowRouteForm(false); setRouteFile(null); setRouteName("");
    setRouteDescription("");
    fileVersion.current++;setFileChecking(false);setFileError("");setRouteGpxSummary(null);setRouteDifficulty("auto");
    const input = document.getElementById("routes-admin-gpx") as HTMLInputElement | null;
    if (input) input.value = "";
  };

  const startEditRoute = (route: AdminRouteItem) => {
    setEditingRouteId(route.id);
    setShowRouteForm(true);
    setRouteName(route.name || "");
    setRouteDescription(route.description || "");
    fileVersion.current++;setFileChecking(false);setFileError("");setRouteGpxSummary(route.gpxSummary??null);setRouteDifficulty(isRouteDifficulty(route.difficulty)?route.difficulty:"auto");
    setRouteFile(null);
    const input = document.getElementById("routes-admin-gpx") as HTMLInputElement | null;
    if (input) input.value = "";
  };

  const checkRouteFile=async(file:File|null)=>{
    const version=++fileVersion.current;
    setRouteFile(file);setFileError("");setFileChecking(false);
    if(!file){setRouteGpxSummary(adminRoutes.find(r=>r.id===editingRouteId)?.gpxSummary??null);return;}
    setRouteGpxSummary(null);
    if(!file.name.toLowerCase().endsWith(".gpx")||file.size<=0||file.size>MAX_GPX_SIZE){setFileError("Vyber platný GPX soubor do 15 MB.");return;}
    setFileChecking(true);
    try{
      const text=await file.text();
      if(version!==fileVersion.current)return;
      const analysis=analyzeGpx(text);
      if(!analysis||new DOMParser().parseFromString(text,"application/xml").querySelector("parsererror"))throw new Error("GPX soubor je neplatný nebo neobsahuje trasu.");
      setRouteGpxSummary(analysis.summary);
      if(analysis.summary.invalidCoordinates)setFileError("GPX obsahuje neplatné souřadnice. Oprav soubor a nahraj jej znovu.");
    }catch(error){if(version===fileVersion.current)setFileError(error instanceof Error?error.message:"Soubor se nepodařilo zkontrolovat.");}
    finally{if(version===fileVersion.current)setFileChecking(false);}
  };

  const saveRoute = async () => {
    if(routeBusy||fileChecking)return;
    if(fileError||(routeFile&&!routeGpxSummary)){showAppToast(fileError||"GPX se nepodařilo zkontrolovat.","error");return;}
    if (!routeName.trim()) { showAppToast("Zadej název trasy.", "error"); return; }
    if (!editingRouteId && !routeFile) { showAppToast("Vyber GPX soubor.", "error"); return; }
    setRouteBusy(true);
    const wasEditing = Boolean(editingRouteId);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const token = await currentUser.getIdToken(true);
      const form = new FormData();
      form.append("name", routeName);
      form.append("description", routeDescription);
      form.append("difficulty",routeDifficulty);
      if (routeFile) form.append("file", routeFile);
      let response: Response;
      if (editingRouteId) {
        form.append("id", editingRouteId);
        response = await fetch("/api/admin/routes", { method:"PUT", headers:{Authorization:`Bearer ${token}`}, body:form });
      } else {
        form.append("groupId","vlastni-trasy"); form.append("groupTitle","Vlastní doporučené trasy"); form.append("groupSubtitle","");
        response = await fetch("/api/admin/routes", { method:"POST", headers:{Authorization:`Bearer ${token}`}, body:form });
      }
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Trasu se nepodařilo uložit.");
      resetRouteForm();
      await loadAdminRoutes();
      refreshRoutes();
      showAppToast(wasEditing ? "Trasa byla upravena." : "Trasa byla přidána.", "success");
    } catch (e) {
      showAppToast(e instanceof Error ? e.message : "Trasu se nepodařilo uložit.", "error");
    } finally { setRouteBusy(false); }
  };

  const changeRouteState = async (id: string, name: string, action: "activate" | "deactivate" | "delete") => {
    if(routeBusy)return;
    const message =
      action === "deactivate"
        ? `Deaktivovat trasu „${name}“? Přestane se zobrazovat uživatelům, ale později ji můžeš znovu aktivovat.`
        : action === "delete"
          ? `Opravdu trvale smazat trasu „${name}“? Tuto akci už nepůjde vrátit.`
          : `Znovu aktivovat trasu „${name}“?`;
    if (!(await requestConfirmation(message,action==="delete"?"Smazat trasu":action==="deactivate"?"Deaktivovat trasu":"Aktivovat trasu",action==="delete"))) return;
    setRouteBusy(true);
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const token = await currentUser.getIdToken(true);
      const response = await fetch("/api/admin/routes", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id, action }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Stav trasy se nepodařilo změnit.");

      if (action === "delete") {
        setAdminRoutes(prev => prev.filter(item => item.id !== id));
        if (editingRouteId === id) resetRouteForm();
      } else {
        setAdminRoutes(prev => prev.map(item => item.id === id ? { ...item, disabled: action === "deactivate" } : item));
      }

      refreshRoutes();
      showAppToast(
        action === "delete" ? "Trasa byla trvale smazána." :
        action === "deactivate" ? "Trasa byla deaktivována." : "Trasa byla znovu aktivována.",
        "success"
      );
    } catch (e) {
      showAppToast(e instanceof Error ? e.message : "Stav trasy se nepodařilo změnit.", "error");
    }finally{setRouteBusy(false);}
  };

  const automaticDifficulty=routeGpxSummary?resolveRouteDifficulty("auto",routeGpxSummary.distanceKm,routeGpxSummary.elevationGain,routeGpxSummary.partialElevation):null;
  const visibleRoutes = React.useMemo(()=>allGroups
    .flatMap(group => group.routes.map(route => ({ route, groupTitle: group.title })))
    .sort((a, b) => {
      const left = parseDistanceKm(a.route.distance);
      const right = parseDistanceKm(b.route.distance);
      if (left === null || right === null) {
        if (left !== right) return left === null ? 1 : -1;
      } else if (left !== right) return routeSort === "shortest" ? left - right : right - left;
      return a.route.name.localeCompare(b.route.name, "cs");
    }),[allGroups,routeSort]);

  return (
    <>
      <Navbar title="Doporučené trasy" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/app")} />
      <Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} />

      <main className="container routes-page">
        {adminAccess === "allowed" && showRouteForm && (
          <EntryFormPanel title={editingRouteId ? "Upravit trasu" : "Přidat trasu"} busy={routeBusy} onClose={resetRouteForm}>
            <div className="admin-route-form professional-form">
              <label className="run-form-upload"><span><FileUp size={19} aria-hidden="true"/> {routeFile?routeFile.name:editingRouteId?"Nahradit GPX soubor (volitelné)":"Vybrat GPX soubor"}</span><input aria-label="GPX soubor" disabled={routeBusy} id="routes-admin-gpx" type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" onChange={e => void checkRouteFile(e.target.files?.[0] || null)} /></label>
              {fileChecking&&<p role="status">Kontroluji GPX…</p>}
              {fileError&&<p role="alert" className="route-gpx-warning">{fileError}</p>}
              {routeGpxSummary&&<div className="route-gpx-check"><small>{formatGpxDistance(routeGpxSummary.distanceKm)} · {routeGpxSummary.pointCount} bodů · {routeGpxSummary.elevationGain===null?"Výška neznámá":"+"+Math.round(routeGpxSummary.elevationGain)+" m stoupání"}</small>{gpxWarnings(routeGpxSummary).filter(w=>!w.startsWith("Neplatné souřadnice")).map(w=><p className="route-gpx-warning" key={w}>{w}</p>)}</div>}
              <FormField label="Název trasy"><input aria-label="Název trasy" maxLength={120} disabled={routeBusy} type="text" value={routeName} onChange={e => setRouteName(e.target.value)} placeholder="Název trasy" /></FormField>
              <FormField label="Obtížnost" hint="Automaticky podle délky a stoupání; podle terénu ji můžeš upravit."><select aria-label="Obtížnost trasy" value={routeDifficulty} disabled={routeBusy} onChange={event=>setRouteDifficulty(event.target.value as RouteDifficultyChoice)}><option value="auto">Automaticky{automaticDifficulty?` – ${ROUTE_DIFFICULTY_LABELS[automaticDifficulty.level]}${automaticDifficulty.approximate?" (odhad)":""}`:""}</option><option value="easy">Lehká</option><option value="moderate">Střední</option><option value="hard">Náročná</option></select></FormField>
              <FormField label="Popis trasy"><textarea className="run-form-description" aria-label="Popis trasy" maxLength={500} disabled={routeBusy} value={routeDescription} onChange={e => setRouteDescription(e.target.value)} placeholder="Popis trasy" rows={3} /></FormField>
              <div className="admin-route-form-actions">
                <button type="button" className="run-primary-button route-save-action" onClick={() => void saveRoute()} disabled={routeBusy||fileChecking||!!fileError}>
                  <Upload size={18}/>{routeBusy ? "Ukládám…" : editingRouteId ? "Uložit změny" : "Přidat trasu"}
                </button>
                <button type="button" className="run-secondary-button" onClick={resetRouteForm} disabled={routeBusy}>Zrušit</button>
              </div>
            </div>
          </EntryFormPanel>
        )}

        <style>{`
          .routes-sort-toolbar{display:flex;align-items:center;justify-content:center;gap:.45rem;margin:0 0 1rem;flex-wrap:wrap}
          .routes-sort-toolbar button{min-height:40px;padding:.45rem .8rem;border:1px solid var(--ui-border);border-radius:var(--control-radius,12px);background:var(--ui-bg-soft);color:var(--ui-text);font-weight:700;cursor:pointer}
          .routes-admin-toolbar{display:flex;justify-content:center;margin:0 0 1rem}
          .routes-admin-form-panel{margin-bottom:1rem}
          .route-admin-actions{display:flex;gap:.5rem;margin-top:.8rem}
          .route-admin-actions button{min-width:0;flex:1}
          .routes-disabled-panel{margin-bottom:1rem}
          .routes-disabled-list{display:flex;flex-direction:column;gap:.6rem;margin-top:1rem}
          .routes-disabled-row{display:flex;align-items:center;justify-content:space-between;gap:.7rem;padding:.75rem;border:1px solid rgba(255,255,255,.12);border-radius:14px;background:rgba(0,0,0,.16)}
          .routes-disabled-row>div:first-child{min-width:0}
          .routes-disabled-row strong{display:block;overflow-wrap:anywhere}
          .routes-disabled-row small{display:block;margin-top:.15rem;opacity:.65}
          .routes-disabled-actions{display:flex;gap:.4rem;flex:0 0 auto}
          .routes-disabled-actions button{min-height:44px;padding:.45rem .65rem;border:1px solid rgba(255,255,255,.16);border-radius:11px;background:rgba(255,255,255,.1);color:inherit;font-weight:700;cursor:pointer}
          .routes-disabled-actions .danger{background:rgba(150,60,70,.28);border-color:rgba(255,130,140,.25)}
          .route-admin-actions button{flex:1;min-height:44px;border:1px solid rgba(255,255,255,.16);border-radius:14px;background:rgba(255,255,255,.1);color:inherit;font-weight:700;cursor:pointer}
          .route-admin-actions .danger{background:rgba(150,60,70,.28);border-color:rgba(255,130,140,.25)}
          .route-admin-add{width:100%;min-height:50px;border:1px solid rgba(255,255,255,.2);border-radius:16px;background:rgba(255,255,255,.13);color:inherit;font-size:1rem;font-weight:800;cursor:pointer}
          .route-map-preview-button{display:block;width:100%;padding:0;border:0;background:transparent;color:inherit;text-align:left;cursor:pointer;border-radius:16px;overflow:hidden}
          .route-card-main-button{display:flex;width:100%;box-sizing:border-box;cursor:pointer;border:0;background:transparent;color:inherit;padding:0;text-align:left;font:inherit}
          .route-card-main-button:hover{background:rgba(255,255,255,.04)}
          .route-difficulty-row{display:flex;align-items:center;margin:.15rem 0 .45rem}.route-difficulty{display:inline-flex;align-items:center;border:1px solid currentColor;border-radius:999px;padding:.2rem .55rem;font-size:.78rem;font-weight:650;line-height:1.3}.route-difficulty-easy{color:#16834f;background:#16834f15}.route-difficulty-moderate{color:#a76b00;background:#a76b0015}.route-difficulty-hard{color:#c63d4d;background:#c63d4d15}html:not([data-theme="white"]):not([data-appearance="light"]) .route-difficulty-easy{color:#80dfaf}html:not([data-theme="white"]):not([data-appearance="light"]) .route-difficulty-moderate{color:#ffcb6b}html:not([data-theme="white"]):not([data-appearance="light"]) .route-difficulty-hard{color:#ff9ca6}.route-gpx-check{display:grid;gap:.25rem;font-size:.85rem}.route-gpx-warning{margin:.1rem 0;color:inherit;font-weight:600;line-height:1.4}\n          .route-map-preview-button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
          @media(max-width:620px){.routes-disabled-row{align-items:stretch;flex-direction:column}.routes-disabled-actions{width:100%}.routes-disabled-actions button{flex:1;min-width:0}}
        `}</style>
        {adminAccess === "allowed" && (
          <div className="routes-admin-toolbar">
            <button type="button" className="route-admin-add" aria-haspopup="dialog" aria-expanded={showRouteForm} onClick={() => { resetRouteForm(); setShowRouteForm(true); setRouteName(""); }}>
              <Upload size={18}/> Přidat trasu
            </button>
          </div>
        )}

        <div className="routes-toolbar">
          <div className="routes-sort-toolbar" role="group" aria-label="Řazení tras">
            <button type="button" aria-pressed={routeSort === "shortest"} onClick={() => setRouteSort("shortest")}>Nejkratší</button>
            <button type="button" aria-pressed={routeSort === "longest"} onClick={() => setRouteSort("longest")}>Nejdelší</button>
          </div>
        </div>

        {adminAccess === "allowed" && adminRoutes.some(route => route.disabled) && (
          <details className="tile routes-disabled-panel route-management-disclosure">
            <summary className="admin-section-heading">
              <MapPinned size={21}/>
              <div>
                <h2>Deaktivované trasy ({adminRoutes.filter(route=>route.disabled).length})</h2>
                <span>Tyto trasy jsou skryté uživatelům, ale můžeš je kdykoli znovu aktivovat.</span>
              </div><ChevronDown size={18} aria-hidden="true"/>
            </summary>
            <div className="routes-disabled-list">
              {adminRoutes.filter(route => route.disabled).map(route => (
                <div className="routes-disabled-row" key={route.id}>
                  <div>
                    <strong>{route.name}</strong>
                  </div>
                  <div className="routes-disabled-actions">
                    <button type="button" disabled={routeBusy} onClick={() => startEditRoute(route)}>Upravit</button>
                    <button type="button" disabled={routeBusy} onClick={() => void changeRouteState(route.id, route.name, "activate")}>Aktivovat</button>
                    <button type="button" disabled={routeBusy} className="danger detail-quiet-action is-danger" onClick={() => void changeRouteState(route.id, route.name, "delete")}>Smazat</button>
                  </div>
                </div>
              ))}
            </div>
          </details>
        )}

        {routesLoading ? <LoadingSkeleton count={2} label="Načítám doporučené trasy…"/> : null}
        {routesError && <div className="tile routes-loading" role="alert">
          <p>Trasy se nepodařilo načíst.</p>
          <button type="button" className="tile-button" onClick={() => refreshRoutes()}>Zkusit znovu</button>
        </div>}
        {!routesLoading && !routesError && !visibleRoutes.length ? <div className="tile routes-loading">Zatím nejsou žádné doporučené trasy.</div> : null}

        <div className="routes-groups">
          {visibleRoutes.map(({ route, groupTitle }) => {
            const managed=adminAccess==="allowed"&&route.id?adminRoutes.find(item=>item.id===route.id):undefined;
            return (
            <article className="route-card tile" key={route.id ?? `${groupTitle}:${route.gpxUrl ?? route.mapUrl}`}>
              <button
                type="button"
                className="route-card-main route-card-main-button"
                onClick={() => setSelectedRoute({ route, groupTitle })}
                aria-label={`Otevřít podrobnosti trasy ${route.name}`}
              >
                <div className="route-card-icon">
                  <MapPinned size={23} />
                </div>
                <div className="route-card-info">
                  <div className="route-card-title"><h2>{route.name}</h2></div>
                </div>
              </button>
              {route.gpxUrl ? (
                <RouteMap gpxUrl={route.gpxUrl} mapUrl={route.mapUrl} name={route.name} laps={route.laps} showDifficulty difficulty={route.difficulty} gpxSummary={route.gpxSummary} interactive={false} mapStyle="standard" compact previewDistance={route.distance} previewDescription={route.description} onOpenPreview={()=>setSelectedRoute({route,groupTitle})}/>
              ) : (
                <><dl className="route-compact-stats"><div><dt>Vzdálenost</dt><dd>{route.distance}</dd></div><div><dt>Stoupání</dt><dd>—</dd></div><div><dt>Nadm. výška</dt><dd>—</dd></div></dl>
                {route.description&&<p className="route-compact-description">{route.description}</p>}</>
              )}
              <button type="button" className="route-compact-detail" aria-label={`Otevřít detail trasy ${route.name}`} onClick={()=>setSelectedRoute({route,groupTitle})}>Detail trasy <ChevronRight size={18} aria-hidden="true"/></button>
              {managed && (
                  <>
                    <details className="route-management-disclosure route-card-management"><summary><Settings2 size={17} aria-hidden="true"/> Správa trasy <ChevronDown size={17} aria-hidden="true"/></summary><div className="route-admin-actions">
                      <button type="button" disabled={routeBusy} onClick={() => startEditRoute(managed)}>Upravit</button>
                      <button type="button" disabled={routeBusy} className="detail-quiet-action" onClick={() => void changeRouteState(managed.id, managed.name, "deactivate")}>Deaktivovat</button>
                      <button type="button" disabled={routeBusy} className="danger detail-quiet-action is-danger" onClick={() => void changeRouteState(managed.id, managed.name, "delete")}>Smazat</button>
                    </div></details>
                  </>
              )}
            </article>
            );
          })}
        </div>

        {selectedRoute && (
          <RouteDetailDialog title={selectedRoute.route.name} onDismiss={closeRouteDetail}>
              {selectedRoute.route.gpxUrl ? (
                <div className="route-detail-map recommended-route-detail-map">
                  <RouteMap gpxUrl={selectedRoute.route.gpxUrl} mapUrl={selectedRoute.route.mapUrl} name={selectedRoute.route.name} laps={selectedRoute.route.laps} showDifficulty difficulty={selectedRoute.route.difficulty} gpxSummary={selectedRoute.route.gpxSummary} interactive mapStyle="standard" previewDistance={selectedRoute.route.distance} previewDescription={selectedRoute.route.description}/>
                </div>
              ) : <><dl className="route-compact-stats"><div><dt>Vzdálenost</dt><dd>{selectedRoute.route.distance}</dd></div><div><dt>Stoupání</dt><dd>—</dd></div><div><dt>Nadm. výška</dt><dd>—</dd></div></dl><p className="route-detail-description">{selectedRoute.route.description}</p></>}
              <div className="route-card-actions route-detail-actions">
                <a className="route-primary-action run-primary-button" href={selectedRoute.route.mapUrl} target="_blank" rel="noopener noreferrer" aria-label="Otevřít trasu v Mapy.com (nové okno)">
                  <Map size={19} aria-hidden="true"/> <span>Mapy.com</span>
                </a>
                {selectedRoute.route.gpxUrl && (
                  <a className="route-secondary-action run-secondary-button" href={gpxDownloadUrl(selectedRoute.route.gpxUrl,selectedRoute.route.name)} download>
                    <Download size={19} aria-hidden="true"/> <span>Stáhnout GPX</span>
                  </a>
                )}
                {selectedRoute.route.gpxUrl && <RouteOpenButton key={selectedRoute.route.gpxUrl} url={selectedRoute.route.gpxUrl} name={selectedRoute.route.name}/>}
              </div>
          </RouteDetailDialog>
        )}
      </main>
    </>
  );
}


