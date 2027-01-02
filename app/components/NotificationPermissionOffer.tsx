"use client";
import {bindVisibleViewport} from "../lib/visibleViewport";
import {useEffect,useRef,useState} from "react";
import {createPortal} from "react-dom";
import {auth} from "../lib/firebase";
import {getUserProfile} from "../lib/services/users";
import {getChatPushStatus,registerChatPush,registerTrainerPush} from "../lib/pushNotifications";
import {showAppToast} from "./AppToast";
const key=(uid:string)=>"lhota-notification-offer-v1:"+uid;
const usageKey=(uid:string)=>"lhota-notification-usage-v1:"+uid;
const OFFER_DELAY_MS=5*60_000;
export default function NotificationPermissionOffer({uid,chatEnabled}:{uid:string;chatEnabled:boolean}){
 const [offer,setOffer]=useState(false),[busy,setBusy]=useState(false);
 const [channels,setChannels]=useState({chat:false,trainer:false});
 const popup=useRef<HTMLElement>(null);
 useEffect(()=>{if(offer&&popup.current)return bindVisibleViewport(popup.current);},[offer]);
 const offerScopeKey=JSON.stringify([uid,chatEnabled]);
 const [offerScope,setOfferScope]=useState(offerScopeKey);
 if(offerScope!==offerScopeKey){setOfferScope(offerScopeKey);setOffer(false);}
 useEffect(()=>{
  let active=true;
  if(!uid||!("Notification" in window)||!("serviceWorker" in navigator)||!("PushManager" in window)||Notification.permission!=="default")return;
  try{if(localStorage.getItem(key(uid)))return;}catch{}
  let elapsed=0;
  try{elapsed=Math.min(OFFER_DELAY_MS,Math.max(0,Number(localStorage.getItem(usageKey(uid)))||0));}catch{}
  let last=performance.now(), visible=!document.hidden, checking=false;
  const saveUsage=()=>{try{localStorage.setItem(usageKey(uid),String(elapsed));}catch{}};
  const tick=()=>{
    const now=performance.now();
    if(visible)elapsed=Math.min(OFFER_DELAY_MS,elapsed+Math.min(now-last,5000));
    last=now;visible=!document.hidden;
    if(active&&visible&&elapsed>=OFFER_DELAY_MS&&!checking&&Notification.permission==="default"){
      checking=true;saveUsage();void check();
    }
  };
  async function check(){
   try{
    const user=auth.currentUser;if(!user||user.uid!==uid)return;
    const token=await user.getIdToken();
    const [profile,chat,delivery]=await Promise.all([
      getUserProfile(uid),getChatPushStatus().catch(()=>({ready:false,enabled:false})),
      fetch("/api/settings/trainer-notifications",{headers:{Authorization:"Bearer "+token},cache:"no-store"}).then(r=>r.ok?r.json():null).catch(()=>null)
    ]);
    if(!active||auth.currentUser?.uid!==uid||!profile||profile.blocked)return;
    const next={chat:chatEnabled&&chat.ready&&profile.socialNotifications?.chat!==false,trainer:profile.trainerNotifications?.enabled===true&&delivery?.deliveryReady===true};
    setChannels(next);setOffer(next.chat||next.trainer);
   }catch{}
  }
  const timer=window.setInterval(tick,2000);
  const onVisibility=()=>{tick();saveUsage();};
  document.addEventListener("visibilitychange",onVisibility);
  window.addEventListener("pagehide",saveUsage);
  tick();
  return()=>{active=false;tick();saveUsage();window.clearInterval(timer);document.removeEventListener("visibilitychange",onVisibility);window.removeEventListener("pagehide",saveUsage);};
 },[uid,chatEnabled]);
 function dismiss(){try{localStorage.setItem(key(uid),"seen");}catch{}setOffer(false);}
 async function allow(){
  if(busy||auth.currentUser?.uid!==uid)return;
  setBusy(true);
  try{
   const permission=await Notification.requestPermission();
   if(permission!=="granted"||auth.currentUser?.uid!==uid)return;
   // Subscribe sequentially to avoid competing creation of one browser subscription.
   if(channels.chat)await registerChatPush();
   if(channels.trainer)await registerTrainerPush();
   showAppToast("Upozornění v telefonu jsou zapnuta.","success");
  }catch{showAppToast("Upozornění se nepodařilo zapnout. Zkus to v nastavení.","info");}
  finally{dismiss();setBusy(false);}
 }
 if(!offer)return null;
 return createPortal(
  <section ref={popup} className="tile notification-permission-offer" aria-labelledby="notification-offer-title">
    <strong id="notification-offer-title">Upozornění v telefonu</strong>
    <p>{channels.chat && channels.trainer ? "Zprávy z chatu a připomínky tréninků" : channels.chat ? "Zprávy z chatu" : "Připomínky tréninků"} můžeš dostávat i mimo aplikaci. Volbu kdykoli změníš v nastavení.</p>
    <div className="notification-permission-actions">
      <button type="button" className="run-secondary-button" disabled={busy} onClick={dismiss}>Teď ne</button>
      <button type="button" className="run-primary-button" disabled={busy} onClick={()=>void allow()}>Povolit upozornění</button>
    </div>
  </section>,
  document.body,
 );
}

