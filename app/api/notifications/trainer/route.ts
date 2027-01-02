import { Timestamp } from "firebase-admin/firestore";
import { randomUUID } from "node:crypto";
import { isValidPushSubscription } from "../../../lib/validation";
import { activityLabel, activityUnit } from "../../../lib/activity";
import { NextResponse } from "next/server";
import webpush from "web-push";
import { getAdminServices } from "../../../lib/firebaseAdmin";
import type { ActivityType, TrainerPlan, UserData } from "../../../types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TIME_ZONE = "Europe/Prague";
const ACTIVITY_TYPES: readonly ActivityType[] = ["běh", "chůze", "dřepy", "kliky"];

function dateParts(date = new Date()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find(part => part.type === type)?.value || "";
  return {
    year: get("year"),
    month: get("month"),
    day: get("day"),
    hour: Number(get("hour")),
  };
}

function dateKey(date = new Date()) {
  const parts = dateParts(date);
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function addLocalDays(date: Date, days: number) {
  const parts = dateParts(date);
  const local = new Date(`${parts.year}-${parts.month}-${parts.day}T12:00:00Z`);
  local.setUTCDate(local.getUTCDate() + days);
  return dateKey(local);
}

function monthKeyFromDateKey(key: string) {
  return key.slice(0, 7);
}

function planFor(data: UserData, type: ActivityType, key: string): TrainerPlan | null {
  return data.personalTrainerPlans?.[type]?.[monthKeyFromDateKey(key)] ?? null;
}

function plannedText(plan: TrainerPlan, key: string) {
  const km = Number(plan.dayKm?.[key] || 0);
  if (!(km > 0)) return "";
  return `${activityLabel(plan.type)} · ${km.toLocaleString("cs-CZ")} ${activityUnit(plan.type)}`;
}

export async function GET(request: Request) {
  try {
    const secret = process.env.CRON_SECRET?.trim();
    const authHeader = request.headers.get("authorization") || "";
    if (!secret || authHeader !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    if (process.env.VERCEL_ENV === "preview") return NextResponse.json({ skipped: "preview" });

    const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
    const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
    const subject = process.env.VAPID_SUBJECT?.trim();
    if (!publicKey || !privateKey || !subject) throw new Error("VAPID not configured.");

    webpush.setVapidDetails(subject, publicKey, privateKey);

    const { adminDb } = getAdminServices();
    const now = new Date();
    const local = dateParts(now);
    const currentTime = `${String(local.hour).padStart(2, "0")}:00`;
    const todayKey = dateKey(now);
    const tomorrowKey = addLocalDays(now, 1);
    const snapshot = await adminDb.collection("users").where("trainerNotifications.enabled", "==", true).get();

    let sent = 0;
    let failed = 0;
    let usersChecked = 0;

    const sendForUser = async (userDoc: typeof snapshot.docs[number], data: UserData, targetKey: string, mode: "today" | "tomorrow") => {
      const prefs = data.trainerNotifications;
      if (!prefs || data.blocked === true || data.deleting === true) return;
      const enabled = mode === "today" ? prefs.today !== false : prefs.tomorrow !== false;
      const preferredTime = mode === "today" ? (prefs.todayTime || "07:00") : (prefs.tomorrowTime || "18:00");
      if (!enabled || preferredTime !== currentTime) return;

      const sentKey = `${mode}-${targetKey}-${preferredTime}`;
      const token=randomUUID();
      const claimed = await adminDb.runTransaction(async tx => {
        const latest = await tx.get(userDoc.ref);
        const account=latest.data();
        const current = account?.trainerNotifications;
        const lock = current?.deliveryLeases?.[mode];
        if (!account || account.blocked === true || account.deleting === true ||
            !current?.enabled || current[mode] === false || current.lastSentKeys?.[mode] === sentKey ||
            current.lastSentKey === sentKey || (lock?.key === sentKey && lock.expiresAt?.toMillis?.() > Date.now())) return null;
        const scheduled = mode === "today" ? current.todayTime || "07:00" : current.tomorrowTime || "18:00";
        if (scheduled !== preferredTime) return null;
        const texts=ACTIVITY_TYPES.map(type=>planFor(account as UserData,type,targetKey))
          .filter((plan):plan is TrainerPlan=>plan!==null).map(plan=>plannedText(plan,targetKey)).filter(Boolean);
        if(!texts.length)return null;
        tx.set(userDoc.ref, { trainerNotifications: { deliveryLeases: { [mode]: { key: sentKey, token, expiresAt: Timestamp.fromMillis(Date.now() + 120_000) } } } }, { merge: true });
        return texts;
      });
      if (!claimed) return;

      let delivered=false,allConfirmed=true;
      try{
        const subscriptions=await userDoc.ref.collection("pushSubscriptions").get();
        for(const subDoc of subscriptions.docs){
          const sub=subDoc.data();
          if(sub.trainerSentKeys?.[mode]===sentKey){delivered=true;continue;}
          if(!isValidPushSubscription(sub)){allConfirmed=false;failed++;continue;}
          // The current account, lease and subscription can change while a
          // push provider is responding. Do not send to a removed device.
          const [account,device]=await Promise.all([userDoc.ref.get(),subDoc.ref.get()]);
          const latest=account.data(), current=latest?.trainerNotifications;
          const subscription=device.data();
          if(!latest||latest.blocked||latest.deleting||!current?.enabled||current[mode]===false||
             current.deliveryLeases?.[mode]?.token!==token){allConfirmed=false;break;}
          if(!subscription || subscription.endpoint!==sub.endpoint || subscription.keys?.auth!==sub.keys.auth || subscription.keys?.p256dh!==sub.keys.p256dh){allConfirmed=false;continue;}
          if(subscription.trainerSentKeys?.[mode]===sentKey){delivered=true;continue;}
          try{
            await webpush.sendNotification(
              {endpoint:sub.endpoint,keys:sub.keys},
              JSON.stringify({title:mode==="today"?"Dnešní plán":"Zítřejší plán",body:claimed.join("  ·  "),tag:`trainer-${mode}-${targetKey}`,url:"/trainer"}),
              {TTL:3600,timeout:5000,topic:`trainer-${mode}-${targetKey}`});
            sent++;delivered=true;
            // Keep a receipt per device so a partial failure retries only the
            // pending devices, not those that already accepted the message.
            await adminDb.runTransaction(async tx=>{
              const [user,latestDevice]=await Promise.all([tx.get(userDoc.ref),tx.get(subDoc.ref)]);
              const deviceData=latestDevice.data();
              if(user.data()?.trainerNotifications?.deliveryLeases?.[mode]?.token===token &&
                deviceData?.endpoint===sub.endpoint && deviceData?.keys?.auth===sub.keys.auth && deviceData?.keys?.p256dh===sub.keys.p256dh){
                tx.set(subDoc.ref,{trainerSentKeys:{[mode]:sentKey}},{merge:true});
              }else allConfirmed=false;
            });
          }catch(error){
            failed++;
            const code=error instanceof webpush.WebPushError?error.statusCode:0;
            if(code===404||code===410){
              try{await subDoc.ref.delete({lastUpdateTime:device.updateTime!});}
              catch{allConfirmed=false;}
            }else allConfirmed=false;
          }
        }
      }catch(error){allConfirmed=false;throw error;}
      finally{
        // Never recreate a deleted user or clear a newer worker's lease.
        await adminDb.runTransaction(async tx=>{
          const latest=await tx.get(userDoc.ref);
          if(latest.data()?.trainerNotifications?.deliveryLeases?.[mode]?.token!==token)return;
          tx.set(userDoc.ref,{trainerNotifications:{
            ...(allConfirmed&&delivered?{lastSentKeys:{[mode]:sentKey}}:{}),
            deliveryLeases:{[mode]:null}
          }},{merge:true});
        });
      }
    };

    // Bound parallel work across accounts; one person's failure must not
    // prevent the remaining residents from receiving their reminders.
    for(let offset=0;offset<snapshot.docs.length;offset+=6){
      await Promise.allSettled(snapshot.docs.slice(offset,offset+6).map(async userDoc=>{
        usersChecked++;
        const data={id:userDoc.id,...userDoc.data()} as UserData;
        for(const [key,mode] of [[todayKey,"today"],[tomorrowKey,"tomorrow"]] as const){
          try{await sendForUser(userDoc,data,key,mode);}
          catch(error){failed++;console.warn("Připomínka čeká na opakování.",error);}
        }
      }));
    }

    return NextResponse.json({
      ok: true,
      sent,
      failed,
      usersChecked,
      currentTime,
      today: todayKey,
      tomorrow: tomorrowKey,
    });
  } catch (error) {
    console.error("GET /api/notifications/trainer:", error);
    return NextResponse.json({ error: "Upozornění tréninkového plánu se nepodařilo odeslat." }, { status: 500 });
  }
}
