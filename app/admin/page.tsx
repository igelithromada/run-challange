"use client";
import BackButton from "../components/BackButton";
import { requestConfirmation } from "../components/AppConfirmation";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Camera, ShieldCheck, ListChecks, Ban, UserCheck, Trash2, KeyRound, Users, ChevronRight, RefreshCw, Gauge, Settings2, LayoutDashboard, Image as ImageIcon } from "lucide-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import UserAvatar from "../components/UserAvatar";
import { auth } from "../lib/firebase";
import { getAllUserProfiles, updateUserProfile } from "../lib/services/users";
import useAdminGuard from "../lib/useAdminGuard";
import Navbar from "../components/Navbar";
import AdminChatSettings from "../components/AdminChatSettings";
import AdminRunningPointsSettings from "../components/AdminRunningPointsSettings";
import AdminFeedback from "../components/AdminFeedback";
import AdminUsage from "../components/AdminUsage";
import AdminMediaAudit from "../components/AdminMediaAudit";
import AdminInfrastructure from "../components/AdminInfrastructure";
import Sidebar from "../components/Sidebar";
import FormField from "../components/FormField";
import ChoiceField from "../components/ChoiceField";
import { RecordMetrics } from "../components/RecordCard";
import Metric from "../components/Metric";
import { showAppToast } from "../components/AppToast";

type AdminUser = { id: string; nickname: string; email: string; role?: string; blocked?: boolean; avatarUrl?: string };

export default function AdminPage() {
  const [section,setSection]=useState<"overview"|"services"|"users"|"settings">("overview");
  const [menuVisible, setMenuVisible] = useState(false);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [search,setSearch] = useState("");
  const [userFilter,setUserFilter] = useState("all");
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const restoreUser=useRef(true);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [registrationQuestion, setRegistrationQuestion] = useState("");
  const [registrationAnswer, setRegistrationAnswer] = useState("");
  const [registrationBusy, setRegistrationBusy] = useState(false);
  const [registrationMessage, setRegistrationMessage] = useState("");
  const router = useRouter();
  const filteredUsers = useMemo(() => { const normalize=(value:string)=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLocaleLowerCase("cs"); const q = normalize(search.trim()); return users.filter(u => (userFilter === "all" || (userFilter === "blocked" ? u.blocked : userFilter === "admin" ? u.role === "admin" : !u.blocked)) && (!q || normalize(`${u.nickname} ${u.email}`).includes(q))); }, [users, search, userFilter]);

  useEffect(() => {
    if (error) showAppToast(error, "error");
  }, [error]);
  const adminAccess = useAdminGuard();

  const loadUsers = useCallback(async (isActive: () => boolean = () => true) => {
    if (!isActive()) return;
    try {
      const profiles = await getAllUserProfiles();
      if (!isActive()) return;
      const list: AdminUser[] = profiles.map(d => ({
        id:d.id,
        nickname:d.nickname || "",
        email:d.email || "",
        role:d.role,
        blocked:d.blocked === true,
        avatarUrl:d.avatarUrl || "",
      }));
      list.sort((a,b) => (a.nickname || a.email).localeCompare(b.nickname || b.email, "cs"));
      if (!isActive()) return;
      setUsers(list);
      if(restoreUser.current){
        restoreUser.current=false;
        const requested=new URLSearchParams(window.location.search).get("user");
        if(requested){
          setSection("users");
          setSelectedUser(list.find(u=>u.id===requested)||null);
          window.history.replaceState(window.history.state,"",window.location.pathname);
        }
      } else setSelectedUser(previous => previous ? list.find(u => u.id === previous.id) || null : null);
    } catch {
      if (isActive()) setError("Seznam uživatelů se nepodařilo načíst.");
    } finally {
      if (isActive()) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (adminAccess !== "allowed") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("section") === "settings") {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Consume a one-time browser URL instruction after hydration.
      setSection("settings");
      url.searchParams.delete("section");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    }
    let active = true;
    void loadUsers(() => active);
    return () => { active = false; };
  }, [adminAccess, loadUsers]);

  const registrationScopeKey = adminAccess + ":" + section;
  const [registrationScope, setRegistrationScope] = useState(registrationScopeKey);
  if (registrationScope !== registrationScopeKey) {
    setRegistrationScope(registrationScopeKey);
    setRegistrationQuestion("");
    setRegistrationAnswer("");
    setRegistrationBusy(true);
    setRegistrationMessage("");
  }
  useEffect(() => {
    if (adminAccess !== "allowed" || section !== "settings") return;
    let active = true;
    const loadRegistrationQuestion = async () => {
      try {
        const currentUser = auth.currentUser;
        if (!currentUser) throw new Error("Nejsi přihlášen.");
        const token = await currentUser.getIdToken();
        const response = await fetch("/api/admin/registration-code", { cache: "no-store", headers: { Authorization: `Bearer ${token}` } });
        const result = await response.json().catch(() => ({}));
        if (!response.ok) throw new Error(result.error || "Otázku se nepodařilo načíst.");
        if (active) {
          setRegistrationQuestion(result.question || "");
          setRegistrationAnswer(result.answer || "");
        }
      } catch (e) {
        if (active) setRegistrationMessage(e instanceof Error ? e.message : "Registrační otázku se nepodařilo načíst.");
      } finally {
        if (active) setRegistrationBusy(false);
      }
    };
    void loadRegistrationQuestion();
    return () => { active = false; };
  }, [adminAccess, section]);

  const saveRegistrationQuestion = async () => {
    const question = registrationQuestion.trim();
    const answer = registrationAnswer.trim();
    if (registrationBusy) return;
    if (question.length < 8 || question.length > 240 || !answer || answer.length > 128) {
      setRegistrationMessage("Vyplň otázku a správnou odpověď.");
      return;
    }
    setRegistrationBusy(true);
    setRegistrationMessage("");
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const token = await currentUser.getIdToken(true);
      const response = await fetch("/api/admin/registration-code", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ question, answer }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Otázku se nepodařilo uložit.");
      setRegistrationQuestion(question);
      setRegistrationAnswer(answer);
      setRegistrationMessage("Registrační otázka byla uložena.");
    } catch (e) {
      setRegistrationMessage(e instanceof Error ? e.message : "Otázku se nepodařilo uložit.");
    } finally { setRegistrationBusy(false); }
  };

  const updateUser = async (id: string, patch: Partial<AdminUser>) => {
    setBusy(true); setError("");
    try {
      await updateUserProfile(id, patch);
      setUsers(prev => prev.map(u => u.id === id ? { ...u, ...patch } : u));
      setSelectedUser(prev => prev?.id === id ? { ...prev, ...patch } : prev);
    } catch (e) {
      console.error(e); setError("Změnu se nepodařilo uložit. Zkus akci znovu.");
    } finally { setBusy(false); }
  };

  const handleToggleAdmin = async (u: AdminUser) => {
    if (u.id === auth.currentUser?.uid) { setError("Vlastní administrátorskou roli zde neměň."); return; }
    if (!(await requestConfirmation(`${u.role === "admin" ? "Odebrat" : "Přidělit"} administrátorskou roli uživateli ${u.nickname || u.email}?`,u.role === "admin" ? "Odebrat roli" : "Přidělit roli"))) return;
    await updateUser(u.id, { role: u.role === "admin" ? "" : "admin" });
  };

  const handleBlock = async (u: AdminUser) => {
    if (u.id === auth.currentUser?.uid) { setError("Vlastní účet nemůžeš zablokovat."); return; }
    const next = !u.blocked;
    if (!(await requestConfirmation(next ? `Zablokovat uživatele ${u.nickname || u.email}?` : `Odblokovat uživatele ${u.nickname || u.email}?`,next?"Zablokovat":"Odblokovat",next))) return;
    await updateUser(u.id, { blocked: next });
  };

  const handleDeleteAccount = async (u: AdminUser) => {
    if (u.id === auth.currentUser?.uid) { setError("Vlastní administrátorský účet zde nemaž."); return; }
    const label = u.nickname || u.email || "uživatele";
    if (!(await requestConfirmation(`Opravdu trvale smazat účet ${label}? Smaže se přihlášení, profil, všechny aktivity a fotografie. Tuto akci nelze vrátit.`, "Smazat účet",true))) return;

    setBusy(true); setError("");
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const idToken = await currentUser.getIdToken(true);
      const response = await fetch("/api/admin/delete-user", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ uid: u.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Účet se nepodařilo odstranit.");

      setUsers(prev => prev.filter(item => item.id !== u.id));
      setSelectedUser(null);
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Účet se nepodařilo odstranit.");
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteData = async (u: AdminUser) => {
    if (u.id === auth.currentUser?.uid) { setError("Vlastní účet zde nemaž."); return; }
    if (!(await requestConfirmation(`Smazat všechny aktivity a jejich fotografie uživatele ${u.nickname || u.email}? Účet bude současně zablokován. Tato akce je nevratná.`, "Smazat data aktivit",true))) return;

    setBusy(true); setError("");
    try {
      const currentUser = auth.currentUser;
      if (!currentUser) throw new Error("Nejsi přihlášen.");
      const idToken = await currentUser.getIdToken(true);
      const response = await fetch("/api/admin/delete-user-data", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({ uid: u.id }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Data se nepodařilo kompletně smazat.");

      setUsers(prev => prev.map(x => x.id === u.id ? { ...x, blocked: true } : x));
      setSelectedUser(prev => prev?.id === u.id ? { ...prev, blocked: true } : prev);
      if(Array.isArray(result.cleanupWarnings)&&result.cleanupWarnings.length)setError(result.cleanupWarnings.join(" "));else showAppToast("Aktivity byly smazány, účet je zablokován.","success");
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "Data se nepodařilo kompletně smazat.");
    } finally {
      setBusy(false);
    }
  };

  if (adminAccess !== "allowed") return <><Navbar title="Administrace" onMenuClick={()=>setMenuVisible(true)} onHomeClick={()=>router.push("/app")} /><Sidebar visible={menuVisible} onClose={()=>setMenuVisible(false)} /><main className="container"><div className="tile admin-loading">Ověřuji administrátorská oprávnění…</div></main></>;

  return (
    <>
      <Navbar title="Administrace" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/app")} />
      <Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} />
      <main className="container admin-page">
        <header className="admin-header">
          <h1>Správa aplikace</h1>
        </header>



        {!selectedUser && <nav className="admin-section-nav" aria-label="Sekce administrace">
          {([{id:"overview",label:"Přehled",Icon:LayoutDashboard},{id:"services",label:"Služby",Icon:Gauge},{id:"users",label:"Uživatelé",Icon:Users},{id:"settings",label:"Nastavení",Icon:Settings2}] as const).map(({id,label,Icon})=><button type="button" key={id} className={`tile-button ${section===id?"active":""}`} aria-pressed={section===id} onClick={()=>setSection(id)}><Icon size={20}/><span>{label}</span></button>)}
        </nav>}
        {!selectedUser && section==="services" && <AdminInfrastructure/>}
        {!selectedUser && <div hidden={section!=="overview"} className="admin-section-stack">
          <section className="tile admin-overview"><div className="admin-section-heading"><Users size={20}/><div><h2>Uživatelé</h2><span>Stav účtů</span></div></div><RecordMetrics><Metric label="Celkem" value={loading?"—":users.length}/><Metric label="Aktivní" value={loading?"—":users.filter(u=>!u.blocked).length}/><Metric label="Blokovaní" value={loading?"—":users.filter(u=>u.blocked).length}/></RecordMetrics><button type="button" className="run-secondary-button" onClick={()=>setSection("users")}>Spravovat uživatele</button></section>
          <AdminFeedback/>
        </div>}
        {!selectedUser && <div hidden={section!=="overview"&&section!=="services"} className="admin-section-stack"><AdminUsage showNotifications={section==="services"}/></div>}
        {!selectedUser && section==="services" && <AdminMediaAudit/>}
        {!selectedUser ? (section==="users" ? (
          <section className="tile admin-users" aria-busy={loading}>
            <div className="admin-section-heading"><Users size={21}/><div><h2>Uživatelé</h2><span>Správa účtů a oprávnění</span></div></div>
            <RecordMetrics><Metric icon={<Users/>} tone="count" label="Celkem" value={loading&&!users.length?"—":users.length}/><Metric icon={<UserCheck/>} tone="count" label="Aktivní" value={loading&&!users.length?"—":users.filter(u=>!u.blocked).length}/><Metric icon={<Ban/>} tone="count" label="Blokovaní" value={loading&&!users.length?"—":users.filter(u=>u.blocked).length}/></RecordMetrics>
            <div className="professional-form admin-user-filters"><FormField label="Vyhledat uživatele"><input type="search" value={search} onChange={e=>setSearch(e.target.value)} placeholder="Jméno nebo e-mail"/></FormField><FormField label="Typ účtu" group><ChoiceField label="Typ účtu" value={userFilter} onChange={setUserFilter} options={[{value:"all",label:"Všechny"},{value:"active",label:"Aktivní"},{value:"blocked",label:"Blokované"},{value:"admin",label:"Administrátoři"}]}/></FormField><button type="button" className="run-secondary-button" disabled={loading} onClick={()=>{setLoading(true);setError("");void loadUsers();}}><RefreshCw size={16}/> Obnovit</button></div>
            {error && !users.length ? <p role="alert" className="admin-inline-warning">{error}</p> : loading && !users.length ? <p className="admin-muted" role="status">Načítám uživatele…</p> : (
              <div className="admin-user-list">
                {!filteredUsers.length && <p className="admin-muted">Žádný odpovídající účet.</p>}
                {filteredUsers.map(u => (
                  <button type="button" className="admin-user-row" key={u.id} onClick={() => {setSelectedUser(u);window.scrollTo({top:0,behavior:"instant"});}}>
                    <UserAvatar name={u.nickname || u.email} url={u.avatarUrl} className="admin-user-avatar"/>
                    <span className="admin-user-copy"><strong>{u.nickname || "Beze jména"}</strong><small>{u.email}</small></span>
                    <span className="admin-user-status">{u.blocked && <span className="admin-status-badge blocked">BLOKOVÁN</span>}{u.role === "admin" && <span className="admin-role">ADMIN</span>}</span>
                    <ChevronRight size={17} aria-hidden="true"/>
                  </button>
                ))}
              </div>
            )}
          </section>
        ) : null) : (
          <section className="tile admin-detail">
            <BackButton disabled={busy} onClick={() => setSelectedUser(null)}>Zpět na seznam</BackButton>
            <div className="admin-detail-heading">
              <UserAvatar name={selectedUser.nickname || selectedUser.email} url={selectedUser.avatarUrl} className="admin-user-avatar large" expandable/>
              <div><h2>{selectedUser.nickname || "Beze jména"}</h2><p>{selectedUser.email}</p><div className="admin-detail-status">{selectedUser.blocked ? <span className="admin-status-badge blocked">BLOKOVÁN</span> : <span className="admin-status-badge">AKTIVNÍ</span>}</div></div>
            </div>

            <div className="admin-user-actions-group"><h3>Obsah uživatele</h3>
              <button type="button" className="admin-action-button admin-list-action" onClick={() => router.push(`/admin/${selectedUser.id}/records`)}><ListChecks size={18}/> Zobrazit záznamy</button>
              <button type="button" className="admin-action-button admin-list-action" onClick={() => router.push(`/admin/${selectedUser.id}/gallery`)}><Camera size={18}/> Zobrazit galerii</button>
            </div>
            <div className="admin-user-actions-group"><h3>Účet a oprávnění</h3>
              <button type="button" className="admin-action-button admin-list-action" onClick={() => void handleToggleAdmin(selectedUser)} disabled={busy||selectedUser.id===auth.currentUser?.uid}><ShieldCheck size={18}/> {selectedUser.role === "admin" ? "Odebrat roli admin" : "Přidat jako admin"}</button>
              <button type="button" className={`admin-action-button admin-list-action ${selectedUser.blocked ? "" : "admin-action-warning"}`} onClick={() => void handleBlock(selectedUser)} disabled={busy||selectedUser.id===auth.currentUser?.uid}>{selectedUser.blocked ? <UserCheck size={18}/> : <Ban size={18}/>} {selectedUser.blocked ? "Odblokovat uživatele" : "Zablokovat uživatele"}</button>
            </div>
            <details key={selectedUser.id} className="admin-danger-zone admin-disclosure"><summary>Nevratné akce <ChevronRight size={17}/></summary>
              <button type="button" className="admin-action-button danger" onClick={() => void handleDeleteData(selectedUser)} disabled={busy||selectedUser.id===auth.currentUser?.uid}><Trash2 size={18}/> Smazat data aktivit</button>
              <button type="button" className="admin-action-button danger admin-delete-account-button" onClick={() => void handleDeleteAccount(selectedUser)} disabled={busy||selectedUser.id===auth.currentUser?.uid}><Trash2 size={18}/> Smazat účet a všechna data</button>
              <p className="admin-muted admin-note">Smazání aktivit současně zablokuje účet. Smazání účtu odstraní přihlášení, profil a aktivity. Fotografie jsou zařazeny k bezpečnému úklidu úložiště.</p>
            </details>
          </section>
        )}
        {!selectedUser && section==="settings" && <>
        <Link href="/admin/logo" className="tile admin-logo-link">
          <ImageIcon size={21} aria-hidden="true"/><strong>Logo</strong><ChevronRight size={20} aria-hidden="true"/>
        </Link>
        <AdminChatSettings/>
        <AdminRunningPointsSettings/>


        <section className="tile admin-registration-question">
          <div className="admin-section-heading"><KeyRound size={21}/><div><h2>Registrační otázka</h2><span>Noví členové musí správně odpovědět na otázku o obci. Stávajících účtů se změna netýká.</span></div></div>
          <div className="professional-form">
            <FormField label="Otázka o obci"><textarea rows={2} value={registrationQuestion} onChange={e => setRegistrationQuestion(e.target.value)} maxLength={240} disabled={registrationBusy} aria-label="Otázka o obci" /></FormField>
            <FormField label="Správná odpověď"><input type="text" value={registrationAnswer} onChange={e => setRegistrationAnswer(e.target.value)} maxLength={128} autoComplete="off" disabled={registrationBusy} aria-label="Správná odpověď" /></FormField>
            <button type="button" className="run-primary-button" onClick={() => void saveRegistrationQuestion()} disabled={registrationBusy||registrationQuestion.trim().length<8||!registrationAnswer.trim()}>{registrationBusy ? "Pracuji…" : "Uložit otázku"}</button>
          </div>
          {registrationMessage && <p className="admin-muted" role="status">{registrationMessage}</p>}
        </section>

        </>}
      </main>
    </>
  );
}

