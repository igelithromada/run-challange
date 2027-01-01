/** Refresh only an active, online session. Firebase rejects a revoked refresh
 * token (for example after password recovery); a transport failure must not
 * sign out a runner or discard their local drafts. No Firestore reads here. */
export const SESSION_CHECK_INTERVAL_MS=5*60*1000;
const REVOKED_CODES=new Set(["auth/user-token-expired","auth/invalid-user-token","auth/user-disabled","auth/user-not-found"]);
export type RefreshableSession={uid:string;refreshToken:string;getIdToken(forceRefresh:boolean):Promise<string>};
export function createSessionRefresh(options:{
 current:()=>RefreshableSession|null;available:()=>boolean;signOut:()=>Promise<unknown>;now?:()=>number;
}){
 const now=options.now??Date.now;
 let stopped=false,checking=false,lastAttempt=-Infinity;
 return {
  async check(){
   const user=options.current();
   if(stopped||checking||!user||!options.available()||now()-lastAttempt<SESSION_CHECK_INTERVAL_MS)return;
   checking=true;lastAttempt=now();
   const token=user.refreshToken;
   try{await user.getIdToken(true);}
   catch(error){
    const code=typeof error==="object"&&error!==null&&"code" in error?String(error.code):"";
    // A login on this device may have replaced the old session while the request
    // was running. Never sign out a newer session or a different account.
    if(!stopped&&REVOKED_CODES.has(code)&&options.current()===user&&user.refreshToken===token){
     await options.signOut().catch(()=>{});
    }else if(!REVOKED_CODES.has(code)){
     // Retry a transient outage sooner, but still avoid focus/online event bursts.
     lastAttempt=now()-SESSION_CHECK_INTERVAL_MS+30000;
    }
   }finally{checking=false;}
  },
  stop(){stopped=true;}
 };
}
