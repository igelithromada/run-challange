"use client";
import {useEffect,useState} from "react";
import {auth} from "../lib/firebase";
import {getUserProfile} from "../lib/services/users";
import {getChatPushStatus,registerChatPush,registerTrainerPush} from "../lib/pushNotifications";
import {showAppToast} from "./AppToast";
const key=(uid:string)=>"lhota-notification-offer-v1:"+uid;
export default function NotificationPermissionOffer({uid,chatEnabled}:{uid:string;chatEnabled:boolean}){
 const [offer,setOffer]=useState(false),[busy,setBusy]=useState(false);
 const [channels,setChannels]=useState({chat:false,trainer:false});
 useEffect(()=>{
  let active=true;setOffer(false);
  if(!uid||!("Notification" in window)||!("serviceWorker" in navigator)||!("PushManager" in window)||Notification.permission!=="default")return;
  try{if(localStorage.getItem(key(uid)))return;}catch{}
  void (async()=>{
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
  })();
  return()=>{active=false;};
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
 return <section className="tile notification-permission-offer" aria-label="Upozornění v telefonu"><strong>Chceš dostávat upozornění i mimo aplikaci?</strong><small>Nové zprávy a dostupné připomínky tréninků můžeš dostávat do lišty telefonu. Volbu kdykoliv změníš v nastavení.</small><div className="appearance-editor-actions"><button type="button" className="run-secondary-button" disabled={busy} onClick={dismiss}>Teď ne</button><button type="button" className="run-primary-button" disabled={busy} onClick={()=>void allow()}>Povolit upozornění</button></div></section>;
}
