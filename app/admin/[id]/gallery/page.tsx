"use client";
import { requestConfirmation } from "../../../components/AppConfirmation";
import BackButton from "../../../components/BackButton";
import MyGalleryViewer from "../../../components/MyGalleryViewer";
import GalleryThumbnail from "../../../components/GalleryThumbnail";
import type { GalleryPhoto } from "../../../lib/myGallery";
import { normalizeActivityType } from "../../../lib/validation";
import { parseActivityDate } from "../../../lib/runData";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { auth } from "../../../lib/firebase";
import Navbar from "../../../components/Navbar";
import Sidebar from "../../../components/Sidebar";
import useAdminGuard from "../../../lib/useAdminGuard";
import { Camera } from "lucide-react";
import { fetchRuns, userRunsQuery } from "../../../lib/services/runs";
import { showAppToast } from "../../../components/AppToast";

type AdminPhoto = GalleryPhoto & { photoIndex:number };

export default function GalleryPage() {
  const { id } = useParams() as {id:string};
  const router = useRouter();
  const adminAccess = useAdminGuard();
  const [menuVisible,setMenuVisible] = useState(false);
  const [photos,setPhotos] = useState<AdminPhoto[]>([]);
  const [loading,setLoading] = useState(true);
  const [retry,setRetry]=useState(0);
  const [error,setError] = useState("");
  const [lightbox,setLightbox] = useState<number|null>(null);
  const [deleting,setDeleting] = useState(false);

  useEffect(() => { if (error) showAppToast(error, "error"); }, [error]);

  useEffect(() => {
    if (adminAccess !== "allowed" || !id) return;
    let active=true;
    const load=async()=>{
      setLoading(true); setError("");
      try {
        const runs = await fetchRuns(userRunsQuery(id));
        const result:AdminPhoto[]=[];
        runs.forEach(d=>{
          const data=d;
          const urls:string[] = Array.isArray(data.imageUrls) ? data.imageUrls.filter((u:unknown):u is string=>typeof u==="string"&&u.length>0) : [];
          if (!urls.length && typeof data.imageUrl==="string" && data.imageUrl) urls.push(data.imageUrl);
          const date = parseActivityDate(d.timestamp);
          urls.forEach((url, photoIndex) => result.push({ key: d.id + "-" + photoIndex, url, date, runId: d.id, photoIndex,
            type: normalizeActivityType(d.type || d.activityType), km: Number(d.km) || 0, repetitions: Number(d.repetitions) || 0 }));
        });
        result.sort((a,b)=>(b.date?.getTime() || 0) - (a.date?.getTime() || 0));
        if(active) setPhotos(result);
      } catch(e) { console.error(e); if(active) setError("Galerii se nepodařilo načíst."); }
      finally { if(active) setLoading(false); }
    };
    void load(); return ()=>{active=false;};
  },[adminAccess,id,retry]);

  const deleteCurrentPhoto = async () => {
    if (lightbox === null || deleting) return;
    const photo = photos[lightbox];
    if (!photo || !(await requestConfirmation("Opravdu chceš tuto fotografii trvale smazat?", "Smazat fotografii", true))) return;
    setDeleting(true); setError("");
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Nejsi přihlášen.");
      const token = await user.getIdToken(true);
      const response = await fetch("/api/runs/photo", {
        method: "DELETE",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ runId: photo.runId, index: photo.photoIndex })
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(result.error || "Fotografii se nepodařilo smazat.");
      const next = photos.filter((_, index) => index !== lightbox).map(item => item.runId === photo.runId && item.photoIndex > photo.photoIndex ? { ...item, photoIndex: item.photoIndex - 1 } : item);
      setPhotos(next);
      if (!next.length) setLightbox(null);
      else setLightbox(Math.min(lightbox, next.length - 1));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Fotografii se nepodařilo smazat.");
    } finally { setDeleting(false); }
  };

  if(adminAccess!=="allowed") return <><Navbar title="Galerie uživatele" onMenuClick={()=>setMenuVisible(true)} onHomeClick={()=>router.push("/app")} /><Sidebar visible={menuVisible} onClose={()=>setMenuVisible(false)}/><main className="container"><div className="tile">Ověřuji administrátorská oprávnění…</div></main></>;

  return <>
    <Navbar title="Galerie uživatele" onMenuClick={()=>setMenuVisible(true)} onHomeClick={()=>router.push("/app")} />
    <Sidebar visible={menuVisible} onClose={()=>setMenuVisible(false)}/>
    <main className="container admin-gallery-page">
      <BackButton href={"/admin?user="+encodeURIComponent(id)}>Zpět na uživatele</BackButton>
      {!loading&&!error&&<p className="admin-muted">{photos.length} fotografií</p>}
      {error&&<div className="tile" role="alert">{error} <button type="button" className="run-secondary-button" disabled={deleting} onClick={()=>setRetry(v=>v+1)}>Zkusit znovu</button></div>}
      {loading && <div className="tile">Načítám galerii…</div>}

      {!loading && !error && photos.length===0 && <div className="tile empty-state"><Camera size={28}/><strong>Žádné fotografie</strong><span>Uživatel zatím nemá fotografie u svých aktivit.</span></div>}
      <div className="admin-gallery-grid">
        {photos.map((photo, index) => <GalleryThumbnail key={photo.key} url={photo.url} date={photo.date} onOpen={() => setLightbox(index)} />)}
      </div>
    </main>
    {lightbox!==null && photos[lightbox] && <MyGalleryViewer photo={photos[lightbox]} onOpenRun={() => router.push("/app#run-" + encodeURIComponent(photos[lightbox].runId))} onClose={()=>setLightbox(null)} onMove={direction=>setLightbox(index=>index===null?null:(index+direction+photos.length)%photos.length)} onDelete={()=>void deleteCurrentPhoto()} deleting={deleting}/>}
  </>;
}
