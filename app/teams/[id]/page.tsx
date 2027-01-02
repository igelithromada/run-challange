"use client";
import ChoiceField from "../../components/ChoiceField";
import BackButton from "../../components/BackButton";
import { requestConfirmation } from "../../components/AppConfirmation";
import LoadingSkeleton from "../../components/LoadingSkeleton";
import TeamPerformance from "../../components/TeamPerformance";
import EntryFormPanel from "../../components/EntryFormPanel";
import FormField from "../../components/FormField";
import RecordCard from "../../components/RecordCard";
import TeamCardContent from "../../components/TeamCardContent";
import CoverField, { useCoverDraft } from "../../components/CoverField";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useParams, useRouter } from "next/navigation";
import { Pencil, Save, Trash2 } from "lucide-react";
import { auth } from "../../lib/firebase";
import Navbar from "../../components/Navbar";
import Sidebar from "../../components/Sidebar";
import type { TeamData, PublicProfileData } from "../../types";
import { getPublicProfiles } from "../../lib/services/publicProfiles";
import { getTeam, getTeamMemberIds } from "../../lib/services/teams";
import { showAppToast } from "../../components/AppToast";


export default function TeamDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [menuVisible, setMenuVisible] = useState(false);
  const [team, setTeam] = useState<TeamData | null>(null);
  const [members, setMembers] = useState<PublicProfileData[]>([]);
  const [user, setUser] = useState<User | null>(null);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const cover = useCoverDraft(`${user?.uid || ""}/${id}`);
  const [selectedManager, setSelectedManager] = useState("");
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError,setLoadError]=useState(false);
  const [membersError,setMembersError]=useState(false);

  const request = async (action: string, payload: Record<string, unknown> = {}) => {
    if (!auth.currentUser) throw new Error("Nejsi přihlášen.");
    const token = await auth.currentUser.getIdToken(true);
    const response = await fetch("/api/teams/manage", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ action, teamId: id, ...payload }),
    });
    const result = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(result.error || "Operaci se nepodařilo dokončit.");
    return result;
  };

  const load = useCallback(async () => {
    if (!id) return;
    const data = await getTeam(id);
    if (!data) {
      router.replace("/teams");
      return;
    }
    let sorted: PublicProfileData[] = [];
    setMembersError(false);
    try {
      const memberIds = await getTeamMemberIds(id);
      let profiles: Record<string, PublicProfileData> = {};
      try { profiles = await getPublicProfiles(memberIds); } catch(error) { console.error("Profily členů nejsou dostupné",error); }
      sorted = memberIds.map(id => profiles[id] || { id, nickname: "Uživatel" }).sort((a, b) =>
        (a.nickname || "Uživatel").localeCompare(b.nickname || "Uživatel", "cs")
      );
    } catch (memberError) {
      // Detail týmu nesmí spadnout jen proto, že se nepodařilo načíst
      // sekundární data členů. Základní tým je samostatně dostupný.
      console.error("Nepodařilo se načíst členy týmu", memberError);
      setMembersError(true);
    }
    setTeam(data);
    setMembers(sorted);
    setName(data.name || "");
    setDescription(data.description || "");
    setSelectedManager("");
    setLoading(false);
  }, [id, router]);

  useEffect(() => {
    let active = true;
    const unsubscribe = onAuthStateChanged(auth, async currentUser => {
      if (!active) return;
      if (!currentUser) {
        router.push("/login");
        return;
      }
      setUser(currentUser);
      try {
        await load();
      } catch (error) {
        console.error("Nepodařilo se načíst tým", error);
        if (active) {
          showAppToast("Tým se nepodařilo načíst.", "error");
          setLoadError(true);
          setLoading(false);
        }
      }
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [load, router]);

  const isManager = team?.managerId === user?.uid;
  const isMember = !!user && members.some(member => member.id === user.uid);

  const openEdit = () => {
    if (!team) return;
    setName(team.name || "");
    setDescription(team.description || "");
    cover.reset();
    setEditing(true);
  };

  const closeEdit = () => {
    cover.reset();
    setEditing(false);
  };

  const save = async () => {
    if (!isManager || !team || saving || deleting) return;
    setSaving(true);
    try {
      await request("edit", { name, description, ...await cover.resolve(team) });
      await load();
      closeEdit();
      showAppToast("Nastavení týmu bylo uloženo.", "success");
    } catch (error) {
      showAppToast(error instanceof Error ? error.message : "Nastavení se nepodařilo uložit.", "error");
    } finally {
      setSaving(false);
    }
  };


  const leave = async () => {
    if (!isMember || isManager) return;
    if (!(await requestConfirmation("Opravdu chceš odejít z tohoto týmu?", "Odejít z týmu"))) return;
    try {
      await request("leave");
      showAppToast("Z týmu jsi odešel.", "success");
      router.push("/teams");
    } catch (error) {
      showAppToast(error instanceof Error ? error.message : "Z týmu se nepodařilo odejít.", "error");
    }
  };

  const transferAndLeave = async () => {
    if (!isManager || !selectedManager || saving || deleting) return;
    const target = members.find(member => member.id === selectedManager);
    if (!target || target.id === user?.uid) return;
    if (!(await requestConfirmation(`Předat správu uživateli ${target.nickname || "Uživatel"} a odejít z týmu?`, "Předat správu a odejít"))) return;
    setDeleting(true);
    try {
      await request("transfer", { newManagerId: selectedManager, leaveCurrentManager: true });
      showAppToast("Správa byla předána a z týmu jsi odešel.", "success");
      router.push("/teams");
    } catch (error) {
      setDeleting(false);
      showAppToast(error instanceof Error ? error.message : "Správu se nepodařilo předat.", "error");
    }
  };

  const deleteTeam = async () => {
    if (!isManager || saving || deleting || !(await requestConfirmation("Tým bude trvale odstraněn.", "Smazat tým", true))) return;
    setDeleting(true);
    try {
      await request("delete");
      showAppToast("Tým byl smazán.", "success");
      router.push("/teams");
    } catch (error) {
      setDeleting(false);
      showAppToast(error instanceof Error ? error.message : "Tým se nepodařilo smazat.", "error");
    }
  };

  if (loading) {
    return <><Navbar title="Tým" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/app")} /><Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} /><main className="container"><LoadingSkeleton count={3} label="Načítám tým…"/></main></>;
  }

  if (!team) return <><Navbar title="Tým" onMenuClick={()=>setMenuVisible(true)} onHomeClick={()=>router.push("/app")}/><Sidebar visible={menuVisible} onClose={()=>setMenuVisible(false)}/><main className="container"><div className="tile" role="alert"><p>{loadError?"Tým se nepodařilo načíst.":"Tým nebyl nalezen."}</p><button className="run-secondary-button" onClick={()=>{setLoading(true);setLoadError(false);void load().catch(()=>{setLoadError(true);setLoading(false);});}}>Zkusit znovu</button><BackButton onClick={()=>router.push("/teams")}>Zpět na týmy</BackButton></div></main></>;

  const otherMembers = members.filter(member => member.id !== user?.uid);

  return (
    <>
      <Navbar title="Detail týmu" onMenuClick={() => setMenuVisible(true)} onHomeClick={() => router.push("/app")} />
      <Sidebar visible={menuVisible} onClose={() => setMenuVisible(false)} />

      <main className="container team-detail-page">
        <BackButton onClick={() => router.push("/teams")}>Zpět na týmy</BackButton>

        <RecordCard className="record-summary-card">
          <TeamCardContent team={team} detail/>
        </RecordCard>

        {user && <TeamPerformance id={id} uid={user.uid} members={membersError ? undefined : members} managerId={team.managerId}/>}
        {isManager && (
          <div className="team-settings-card detail-edit-section">
              <button type="button" className="detail-quiet-action detail-edit-launch" aria-haspopup="dialog" aria-expanded={editing} onClick={openEdit} disabled={deleting}>
                <Pencil size={17} aria-hidden="true" /> Upravit tým
              </button>

            {editing && (
              <EntryFormPanel title="Upravit tým" onClose={closeEdit} busy={saving || deleting}>
                <FormField label="Název týmu">
                  <input value={name} maxLength={40} onChange={e => setName(e.target.value)} />
                </FormField>
                <FormField label="Popis" hint="volitelné">
                  <textarea value={description} maxLength={200} onChange={e => setDescription(e.target.value)} />
                </FormField>
                <CoverField draft={cover} existing={team.avatarUrl} busy={saving}/>
                <button type="button" className="run-primary-button" onClick={() => void save()} disabled={saving || deleting || !name.trim()}>
                  <Save size={18} aria-hidden="true" />{saving ? "Ukládám…" : "Uložit změny"}
                </button>
                {isMember && !membersError && <section className="team-management-actions detail-secondary-actions entry-form-management" aria-label="Správa týmu">
                {otherMembers.length ? (
                <div className="team-transfer-actions">
                  <strong>Předat správu a odejít</strong>
                  <p>Nejdříve vyber nového správce.</p>
                  <ChoiceField label="Nový správce týmu" placeholder="Vyber člena" value={selectedManager} disabled={saving||deleting} onChange={setSelectedManager} options={otherMembers.map(member=>({value:member.id,label:member.nickname||"Uživatel"})).sort((a,b)=>a.label.localeCompare(b.label,"cs"))}/> 
                  <button className="run-secondary-button" disabled={!otherMembers.some(member=>member.id===selectedManager) || saving || deleting} onClick={() => void transferAndLeave()}>Předat správu a odejít</button>
                </div>
              ) : (
                <p>Jsi jediný člen. Pokud chceš tým opustit, můžeš ho smazat.</p>
              )}
              <button type="button" className="detail-quiet-action is-danger team-detail-delete" disabled={saving || deleting} onClick={() => void deleteTeam()}>
                <Trash2 size={17} aria-hidden="true" /> {deleting ? "Mažu tým…" : "Smazat tým"}
              </button>
                </section>}
              </EntryFormPanel>
            )}
          </div>
        )}

        {membersError && <div className="tile" role="alert">Členy se nepodařilo načíst. <button className="run-secondary-button" onClick={()=>void load().catch(()=>showAppToast("Tým se nepodařilo načíst.","error"))}>Zkusit znovu</button></div>}

        {isMember && !membersError && !isManager && <section className="team-management-actions detail-secondary-actions"><button type="button" className="detail-quiet-action team-leave-button" onClick={() => void leave()}>Odejít z týmu</button></section>}
      </main>
    </>
  );
}

