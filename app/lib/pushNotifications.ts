"use client";

import { auth } from "./firebase";

const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";

function base64UrlToUint8Array(value: string) {
  const padding = "=".repeat((4 - (value.length % 4)) % 4);
  const raw = window.atob((value + padding).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from([...raw].map(char => char.charCodeAt(0)));
}

async function registerPush(channel: 'trainer' | 'chat' | 'admin-usage') {
  if (!("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    throw new Error("Tento prohlížeč nepodporuje systémové push notifikace.");
  }
  const user = auth.currentUser;
  if (!user) throw new Error("Nejsi přihlášen.");
  if (!VAPID_PUBLIC_KEY) throw new Error("Push notifikace nejsou ještě nakonfigurované.");
  const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
  if (permission !== "granted") throw new Error("Povolení k notifikacím nebylo uděleno.");
  if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
  const registration = await navigator.serviceWorker.register("/sw.js");
  const existing = await registration.pushManager.getSubscription();
  const subscription = existing || await registration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: base64UrlToUint8Array(VAPID_PUBLIC_KEY)
  });
  if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
  const token = await user.getIdToken();
  if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
  const response = await fetch("/api/notifications/subscribe", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(12000),
    body: JSON.stringify({ channel, subscription: subscription.toJSON() })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Notifikace se nepodařilo zapnout.");
  return subscription;
}

async function removePush(channel: 'trainer' | 'chat' | 'admin-usage') {
  const user = auth.currentUser;
  if (!user || !("serviceWorker" in navigator)) return;
  const registration = await navigator.serviceWorker.getRegistration("/sw.js");
  const subscription = registration ? await registration.pushManager.getSubscription() : null;
  if (!subscription) return;
  const token = await user.getIdToken();
  const response = await fetch("/api/notifications/subscribe", {
    method: "DELETE",
    signal: AbortSignal.timeout(2500),
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: JSON.stringify({ channel, endpoint: subscription.endpoint })
  });
  if (!response.ok) throw new Error("Notifikace se nepodařilo vypnout. Zkus to znovu.");
  // A single browser subscription can receive more than one category.
}


export const registerTrainerPush = () => registerPush('trainer');
export const removeTrainerPush = () => removePush('trainer');
export const registerChatPush = () => registerPush('chat');
export const removeChatPush = () => removePush('chat');

export const registerAdminUsagePush = () => registerPush("admin-usage");
export const removeAdminUsagePush = () => removePush("admin-usage");
export const getChatPushStatus = () => getPushStatus("chat");
export const getAdminUsagePushStatus = () => getPushStatus("admin-usage");
async function getPushStatus(channel: "chat" | "admin-usage") {
  const user = auth.currentUser;
  if (!user || !("Notification" in window) || !("serviceWorker" in navigator) || !("PushManager" in window)) {
    return { enabled: false, ready: false };
  }
  const registration = await navigator.serviceWorker.getRegistration("/sw.js");
  const subscription = await registration?.pushManager.getSubscription();
  const response = await fetch("/api/notifications/subscribe", {
    method: "POST",
    cache: "no-store",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${await user.getIdToken()}` },
    signal: AbortSignal.timeout(8000),
    body: JSON.stringify({ channel, action: 'status', endpoint: subscription?.endpoint }),
  });
  if (!response.ok) throw new Error("Stav upozornění se nepodařilo načíst.");
  const status = await response.json();
  if (auth.currentUser?.uid !== user.uid) throw new Error("Přihlášení se změnilo.");
  return { enabled: status.enabled === true && Notification.permission === 'granted', ready: status.ready === true && Boolean(VAPID_PUBLIC_KEY) };
}

export async function testAdminUsagePush(){
  const user=auth.currentUser;
  const registration=await navigator.serviceWorker.getRegistration("/sw.js");
  const subscription=await registration?.pushManager.getSubscription();
  if(!user||!subscription)throw new Error("Nejdřív povol upozornění na tomto zařízení.");
  const token=await user.getIdToken();
  if(auth.currentUser?.uid!==user.uid)throw new Error("Přihlášení se změnilo.");
  const response=await fetch("/api/notifications/subscribe",{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+token},body:JSON.stringify({channel:"admin-usage",action:"test",endpoint:subscription.endpoint}),signal:AbortSignal.timeout(12000)});
  const result=await response.json().catch(()=>({}));
  if(!response.ok)throw new Error(result.error||"Test se nepodařilo odeslat.");
}
