import { invalidateResultLedger } from "../../../lib/resultsLedgerServer";
import { retireMedia, attachTrackedMedia } from "../../../lib/mediaRetirement";
import { invalidatePointLedger } from "../../../lib/pointLedgerServer";
import { RUN_POINTS, parseRunningPointsConfig } from "../../../lib/runningPointsConfig";
import { recordActivityType, validateActivityValues } from "../../../lib/activity";
import { parseActivityDate } from "../../../lib/runData";
import { activityJob, finishActivityJob } from "../../../lib/activityMaintenance";
import { cloudinaryPublicIdFromUrl, isUserCloudinaryPublicId } from "../../../lib/cloudinaryAdmin";
import { NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";
import { requireUser, authErrorResponse } from "../../../lib/apiAuth";
import { isActivityType, normalizeActivityType } from "../../../lib/validation";


export const runtime="nodejs";
export const dynamic="force-dynamic";

export async function PATCH(request:Request){
  try{
    const {decoded,adminDb}=await requireUser(request);
    const body=await request.json().catch(()=>({}));
    const id=typeof body?.id==="string"?body.id.trim():"";
    const updates=body?.updates;
    if(!id || id.includes("/") || !updates || typeof updates!=="object") return NextResponse.json({error:"Neplatná data úpravy."},{status:400});

    const runRef=adminDb.collection("runs").doc(id);
    const snap=await runRef.get();
    if(!snap.exists)return NextResponse.json({error:"Záznam neexistuje."},{status:404});
    const current=snap.data()||{};
    if(current.uid!==decoded.uid)return NextResponse.json({error:"Tento záznam nemůžeš upravit."},{status:403});

    const nextType = normalizeActivityType(updates.type === undefined ? recordActivityType(current) : updates.type);
    const values = validateActivityValues(nextType, updates);
    const date=parseActivityDate(updates.timestamp);
    if (date && date.getTime() > Date.now()) return NextResponse.json({ error: "Aktivita nemůže být v budoucnosti." }, { status: 400 });
    const timestamp=date ? Timestamp.fromDate(date) : null;
    if (!values || !timestamp || (updates.type !== undefined && !isActivityType(updates.type))) return NextResponse.json({error:"Aktivita obsahuje neplatné údaje."},{status:400});
    const safeUpdate:any={
      ...values,type:nextType,activityType:nextType,timestamp,
      description:typeof updates.description==="string"?updates.description.trim().slice(0,500):String(current.description||"")
    };

    await adminDb.runTransaction(async tx => {
      const patch = {...safeUpdate};
      const snapshot=await tx.get(runRef);
      const latest=snapshot.data();
      if(!latest)throw new Error("RUN_NOT_FOUND");
      if(latest.uid!==decoded.uid)throw new Error("RUN_FORBIDDEN");
      if(latest.deleting)throw new Error("RUN_DELETING");
      if(recordActivityType(latest)!==nextType){
        const settings=await tx.get(adminDb.doc("appSettings/runningPoints"));
        const rules=settings.exists?parseRunningPointsConfig(settings.data()):RUN_POINTS;
        if(!rules)throw new Error("Neplatné nastavení aktivit.");
        if(!rules.activeTypes.includes(nextType))throw new Error("ACTIVITY_DISABLED");
        // A strength activity cannot retain the GPS attachment of a run.
        if(nextType==="dřepy"||nextType==="kliky"){
          patch.routePreview="";patch.routeOverview="";
        }
      }
      if(updates.imageUrls!==undefined){
        if(!Array.isArray(updates.imageUrls) || updates.imageUrls.length>3)throw new Error("INVALID_IMAGES");
        const existingImages=Array.isArray(latest.imageUrls)?latest.imageUrls:latest.imageUrl?[latest.imageUrl]:[];
        const images=updates.imageUrls;
        if(images.some((url:unknown)=> typeof url!=="string" || (!existingImages.includes(url) && !isUserCloudinaryPublicId(cloudinaryPublicIdFromUrl(url)||"",decoded.uid))))throw new Error("INVALID_IMAGES");
        if (images.length !== existingImages.length || images.some((url:string,index:number)=>url!==existingImages[index])) {
          const attach=await attachTrackedMedia(adminDb,tx,decoded.uid,images,runRef.path,existingImages);
          attach();
          retireMedia(adminDb,tx,decoded.uid,existingImages,images);
        }
        patch.imageUrls=[...new Set(images)] as string[];
        patch.imageUrl=patch.imageUrls[patch.imageUrls.length-1]||"";
        patch.imagePublicIds=patch.imageUrls.map((url:string)=>cloudinaryPublicIdFromUrl(url)||"");
      }
      const metricsChanged = recordActivityType(latest) !== nextType || Number(latest.km || 0) !== values.km || Number(latest.repetitions || 0) !== values.repetitions || Number(latest.minuty || 0) !== values.minuty || parseActivityDate(latest.timestamp)?.getTime() !== timestamp.toMillis();
      if (metricsChanged) {
        tx.set(adminDb.collection("activityJobs").doc(id), activityJob(decoded.uid));
        invalidatePointLedger(adminDb, tx, decoded.uid);
      invalidateResultLedger(adminDb,tx,decoded.uid);
      }
      if(recordActivityType(latest)!==nextType&&(nextType==="dřepy"||nextType==="kliky"))tx.delete(runRef.collection("track").doc("gps"));
      tx.update(runRef,patch);
    });
    const recalculated=await finishActivityJob(adminDb, id).catch(error=>{console.error("Přepočet čeká na opakování.",error);return false;});
    return NextResponse.json({ok:true,recalculationPending:!recalculated});
  }catch(error){
    const authError=authErrorResponse(error);
    if(authError)return NextResponse.json({error:authError.message},{status:authError.status});
    const code=error instanceof Error?error.message:"";
    const known:Record<string,[string,number]>={RUN_NOT_FOUND:["Záznam neexistuje.",404],RUN_FORBIDDEN:["Tento záznam nemůžeš upravit.",403],RUN_DELETING:["Záznam se právě maže.",409],INVALID_IMAGES:["Fotografie mají neplatné údaje nebo je jich více než tři.",400],ACTIVITY_DISABLED:["Tato aktivita je nyní vypnutá.",409]};
    if(known[code])return NextResponse.json({error:known[code][0]},{status:known[code][1]});
    console.error("PATCH /api/runs/update:",error);
    return NextResponse.json({error:"Záznam se nepodařilo upravit."},{status:500});
  }
}
