"use client";
import CloseButton from "../components/CloseButton";

import { requestConfirmation } from "../components/AppConfirmation";

import React, { useRef, useState } from "react";
import { Map, Download, MapPinned, FileUp, Upload, ChevronDown, Settings2, ChevronRight } from "lucide-react";
import { useRouter } from "next/navigation";
import Navbar from "../components/Navbar";
import Sidebar from "../components/Sidebar";
import LoadingSkeleton from "../components/LoadingSkeleton";
import RouteMap from "../components/RouteMap";
import RouteOpenButton from "../components/RouteOpenButton";
import {gpxDownloadUrl} from "../lib/gpxSharing";
import FormField from "../components/FormField";
import { parseDistanceKm, type RouteGroup, type RouteItem } from "../lib/routes";
import { getRecommendedRouteGroups } from "../lib/recommendedRoutes";
import { auth } from "../lib/firebase";
import useAdminGuard from "../lib/useAdminGuard";
import { showAppToast } from "../components/AppToast";

export default function RoutesPage() {
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [allGroups, setAllGroups] = useState<RouteGroup[]>([]);
  const [routesLoading, setRoutesLoading] = useState(true);
  const [routesError, setRoutesError] = useState(false);
  const [reloadRoutes, setReloadRoutes] = useState(0);
  const routeDialog = useRef<HTMLDialogElement>(null);
  const [selectedRoute, setSelectedRoute] = useState<{ route: RouteItem; groupTitle: string } | null>(null);
  const [routeFile, setRouteFile] = useState<File | null>(null);
  const [routeName, setRouteName] = useState("");
  const [routeDescription, setRouteDescription] = useState("");
  const [routeBusy, setRouteBusy] = useState(false);
  const [adminRoutes, setAdminRoutes] = useState<Array<{id:string;name:string;activity:string;description?:string;gpxUrl?:string;isStatic?:boolean;disabled?:boolean;deleted?:boolean}>>([]);
  const [editingRouteId, setEditingRouteId] = useState<string | null>(null);
  const [showRouteForm, setShowRouteForm] = useState(false);
  const [routeSort, setRouteSort] = useState<"shortest" | "longest">("shortest");
  const adminAccess = useAdminGuard(false);

  React.useEffect(() => {
    const controller = new AbortController();
    setRoutesLoading(true);
    setRoutesError(false);
    void getRecommendedRouteGroups(controller.signal).then(groups => {
      if (!controller.signal.aborted) setAllGroups(groups);
    }).catch(() => {
      if (!controller.signal.aborted) setRoutesError(true);
    }).finally(() => {
      if (!controller.signal.aborted) setRoutesLoading(false);
    });
    return () => controller.abort();
  }, [reloadRoutes]);

  React.useEffect(() => {
    if (!selectedRoute) return;
    routeDialog.current?.showModal();
  }, [selectedRoute]);

  const closeRouteDetail = () => {
    routeDialog.current?.close();
    setSelectedRoute(null);
  };

  const loadAdminRoutes = async () => {
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) return;
      const token = await currentUser.getIdToken();
      const response = await fetch("/api/admin/routes", { headers: { Authorization: `Bearer ${token}` } });
      const result = await response.json().catch(() => ({}));
      if(!response.ok)throw new Error(result.error||"Správu tras se nepodařilo načíst.");
      setAdminRoutes(Array.isArray(result.routes) ? result.routes : []);
    } catch (e) {
      showAppToast(e instanceof Error ? e.message : "Trasy se nepodařilo načíst.", "error");
    }
  };

  React.useEffect(() => {
    if (adminAccess === "allowed") void loadAdminRoutes();
  }, [adminAccess]);

  const resetRouteForm = () => {
    setEditingRouteId(null); setShowRouteForm(false); setRouteFile(null); setRouteName("");
    setRouteDescription("");
    const input = document.getElementById("routes-admin-gpx") as HTMLInputElement | null;
    if (input) input.value = "";
  };

  const startEditRoute = (route: {id:string;name:string;activity:string;description?:string}) => {
    setEditingRouteId(route.id);
    setShowRouteForm(true);
    setRouteName(route.name || "");
    setRouteDescription(route.description || "");
    setRouteFile(null);
    const input = document.getElementById("routes-admin-gpx") as HTMLInputElement | null;
    if (input) input.value = "";
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const saveRoute = async () => {
    if(routeBusy)return;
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
      setReloadRoutes(value => value + 1);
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

      setReloadRoutes(value => value + 1);
      showAppToast(
        action === "delete" ? "Trasa byla trvale smazána." :
        action === "deactivate" ? "Trasa byla deaktivována." : "Trasa byla znovu aktivována.",
        "success"
      );
    } catch (e) {
      showAppToast(e instanceof Error ? e.message : "Stav trasy se nepodařilo změnit.", "error");
    }finally{setRouteBusy(false);}
  };

  const visibleRoutes = allGroups
    .flatMap(group => group.routes.map(route => ({ route, groupTitle: group.title })))
    .sort((a, b) => {
      const left = parseDistanceKm(a.route.distance);
      const right = parseDistanceKm(b.route.distance);
      if (left === null || right === null) {
        if (left !== right) return left === null ? 1 : -1;
      } else if (left !== right) return routeSort === "shortest" ? left - right : right - left;
      return a.route.name.localeCompare(b.route.name, "cs");
    });

  return (
    <>
      <Navbar title="Doporučené trasy" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/")} />
      <Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} />

      <main className="container routes-page">
        {adminAccess === "allowed" && showRouteForm && (
          <section className="entry-form-panel run-form-panel routes-admin-form-panel">
            <div className="admin-section-heading">
              <FileUp size={21}/>
              <div>
                <h2>{editingRouteId ? "Upravit trasu" : "Přidat trasu"}</h2>
                <span>{editingRouteId ? "Uprav údaje trasy nebo případně nahraď GPX soubor." : "Přidej novou doporučenou trasu pomocí GPX souboru."}</span>
              </div>
            </div>
            <div className="admin-route-form professional-form entry-form-fields">
              <label className="run-form-upload"><span><FileUp size={19} aria-hidden="true"/> {routeFile?routeFile.name:editingRouteId?"Nahradit GPX soubor (volitelné)":"Vybrat GPX soubor"}</span><input aria-label="GPX soubor" disabled={routeBusy} id="routes-admin-gpx" type="file" accept=".gpx,application/gpx+xml,application/xml,text/xml" onChange={e => setRouteFile(e.target.files?.[0] || null)} /></label>
              <FormField label="Název trasy"><input aria-label="Název trasy" maxLength={120} disabled={routeBusy} type="text" value={routeName} onChange={e => setRouteName(e.target.value)} placeholder="Název trasy" /></FormField>
              <FormField label="Popis trasy"><textarea className="run-form-description" aria-label="Popis trasy" maxLength={500} disabled={routeBusy} value={routeDescription} onChange={e => setRouteDescription(e.target.value)} placeholder="Popis trasy" rows={3} /></FormField>
              <div className="admin-route-form-actions">
                <button type="button" className="run-primary-button route-save-action" onClick={() => void saveRoute()} disabled={routeBusy}>
                  <Upload size={18}/>{routeBusy ? "Ukládám…" : editingRouteId ? "Uložit změny" : "Přidat trasu"}
                </button>
                <button type="button" className="run-secondary-button" onClick={resetRouteForm} disabled={routeBusy}>Zrušit</button>
              </div>
            </div>
          </section>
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
          .route-map-preview-button:focus-visible{outline:2px solid currentColor;outline-offset:3px}
          .route-detail-modal::backdrop{background:rgba(8,16,22,.72);backdrop-filter:blur(10px)}
          .route-detail-modal{width:min(900px,100%);height:100dvh;max-width:100%;max-height:100dvh;margin:auto;border:0;overflow:auto;grid-template-rows:auto auto auto auto;box-sizing:border-box;padding:1rem;background:var(--overlay-surface);color:var(--ui-text)}
          .route-detail-modal[open]{display:grid}
          .route-detail-header{display:flex;align-items:flex-start;justify-content:space-between;gap:1rem;margin-bottom:.35rem}
          .route-detail-header span{font-size:.72rem;opacity:.7}
          .route-detail-header h2{margin:.15rem 0;font-size:1.45rem}
          .route-detail-header p{margin:0;opacity:.75}
          .route-detail-header>button{flex:0 0 44px;width:44px;height:44px;min-width:44px;padding:0}
          .route-detail-description{margin:.35rem 0 .55rem;line-height:1.4;opacity:.86;overflow-wrap:anywhere}
          .route-detail-map{min-height:0;display:flex}
          .route-detail-map .route-map-shell{height:100%;min-height:0;flex:1;margin-top:.25rem;border-radius:18px}
          .route-detail-actions{margin-top:.55rem;padding:0 0 .15rem}
          .route-detail-actions a{min-height:48px}
          @media(max-width:620px){.routes-disabled-row{align-items:stretch;flex-direction:column}.routes-disabled-actions{width:100%}.routes-disabled-actions button{flex:1;min-width:0}}
          @media(max-width:520px){.route-detail-modal{padding:.75rem}.route-detail-header h2{font-size:1.25rem}.route-detail-actions{margin-top:.4rem}.route-detail-actions a{min-height:44px}}        `}</style>
        {adminAccess === "allowed" && !showRouteForm && (
          <div className="routes-admin-toolbar">
            <button type="button" className="route-admin-add" onClick={() => { resetRouteForm(); setShowRouteForm(true); setRouteName(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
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
          <button type="button" className="tile-button" onClick={() => setReloadRoutes(value => value + 1)}>Zkusit znovu</button>
        </div>}
        {!routesLoading && !routesError && !visibleRoutes.length ? <div className="tile routes-loading">Zatím nejsou žádné doporučené trasy.</div> : null}

        <div className="routes-groups">
          {visibleRoutes.map(({ route, groupTitle }) => (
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
                <RouteMap gpxUrl={route.gpxUrl} mapUrl={route.mapUrl} name={route.name} laps={route.laps} interactive={false} mapStyle="standard" compact previewDistance={route.distance} previewDescription={route.description} onOpenPreview={()=>setSelectedRoute({route,groupTitle})}/>
              ) : (
                <><dl className="route-compact-stats"><div><dt>Vzdálenost</dt><dd>{route.distance}</dd></div><div><dt>Stoupání</dt><dd>—</dd></div><div><dt>Nadm. výška</dt><dd>—</dd></div></dl>
                {route.description&&<p className="route-compact-description">{route.description}</p>}</>
              )}
              <button type="button" className="route-compact-detail" aria-label={`Otevřít detail trasy ${route.name}`} onClick={()=>setSelectedRoute({route,groupTitle})}>Detail trasy <ChevronRight size={18} aria-hidden="true"/></button>
              {adminAccess === "allowed" && route.id && (() => {
                const managed = adminRoutes.find(item => item.id === route.id);
                if (!managed) return null;
                return (
                  <>
                    <details className="route-management-disclosure route-card-management"><summary><Settings2 size={17} aria-hidden="true"/> Správa trasy <ChevronDown size={17} aria-hidden="true"/></summary><div className="route-admin-actions">
                      <button type="button" disabled={routeBusy} onClick={() => startEditRoute(managed)}>Upravit</button>
                      <button type="button" disabled={routeBusy} className="detail-quiet-action" onClick={() => void changeRouteState(managed.id, managed.name, "deactivate")}>Deaktivovat</button>
                      <button type="button" disabled={routeBusy} className="danger detail-quiet-action is-danger" onClick={() => void changeRouteState(managed.id, managed.name, "delete")}>Smazat</button>
                    </div></details>
                  </>
                );
              })()}
            </article>
          ))}
        </div>

        {selectedRoute && (
          <dialog ref={routeDialog} className="route-detail-modal" aria-label={selectedRoute.route.name}
            onCancel={event => { event.preventDefault(); closeRouteDetail(); }}
            onClick={event => { if (event.target === event.currentTarget) {
              const box = event.currentTarget.getBoundingClientRect();
              if (event.clientX < box.left || event.clientX > box.right || event.clientY < box.top || event.clientY > box.bottom) closeRouteDetail();
            } }}>
              <div className="route-detail-header">
                <div>
                  <h2>{selectedRoute.route.name}</h2>
                </div>
                <CloseButton autoFocus onClick={closeRouteDetail} label="Zavřít podrobnosti"/>
              </div>
              {selectedRoute.route.gpxUrl ? (
                <div className="route-detail-map">
                  <RouteMap gpxUrl={selectedRoute.route.gpxUrl} mapUrl={selectedRoute.route.mapUrl} name={selectedRoute.route.name} laps={selectedRoute.route.laps} interactive mapStyle="standard" previewDistance={selectedRoute.route.distance} previewDescription={selectedRoute.route.description}/>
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
          </dialog>
        )}
      </main>
    </>
  );
}
