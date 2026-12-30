import {firebaseConfig} from "./firebasePublicConfig";

/** Same Firebase Auth operations used by the browser SDK, on the server so that
 * an account notice is possible only after Firebase accepts the mutation. */
export class PasswordActionError extends Error {
 constructor(public readonly code:string,public readonly status:number){super(code);}
}

export function passwordActionResponse(error:unknown){
 const code=error instanceof PasswordActionError?error.code:"";
 if(["EXPIRED_OOB_CODE","INVALID_OOB_CODE","USER_DISABLED","USER_NOT_FOUND","EMAIL_NOT_FOUND"].includes(code))
  return Response.json({error:"Odkaz už není platný nebo byl použit.",code:"invalid-link"},{status:400,headers:{"Cache-Control":"no-store"}});
 if(["CREDENTIAL_TOO_OLD_LOGIN_AGAIN","INVALID_ID_TOKEN","TOKEN_EXPIRED","USER_TOKEN_EXPIRED"].includes(code))
  return Response.json({error:"Z bezpečnostních důvodů se nejprve odhlaš a znovu přihlas. Potom změnu hesla zopakuj.",code:"recent-login"},{status:401,headers:{"Cache-Control":"no-store"}});
 if(["WEAK_PASSWORD","PASSWORD_DOES_NOT_MEET_REQUIREMENTS","INVALID_PASSWORD"].includes(code))
  return Response.json({error:"Zvol silnější heslo.",code:"weak-password"},{status:400,headers:{"Cache-Control":"no-store"}});
 if(code==="TOO_MANY_ATTEMPTS_TRY_LATER"||error instanceof PasswordActionError&&error.status===429)
  return Response.json({error:"Příliš mnoho pokusů. Zkus to později.",code:"rate-limited"},{status:429,headers:{"Cache-Control":"no-store"}});
 return Response.json({error:"Heslo se nepodařilo změnit. Zkus to znovu.",code:"unavailable"},{status:503,headers:{"Cache-Control":"no-store"}});
}

export function validNewPassword(value:unknown):value is string{
 return typeof value==="string"&&value.length>=6&&value.length<=128;
}
export function validResetCode(value:unknown):value is string{
 return typeof value==="string"&&/^[A-Za-z0-9_-]{10,512}$/.test(value);
}

export async function readPasswordActionBody(request:Request):Promise<Record<string,unknown>|null>{
 const origin=request.headers.get("origin");
 if(origin&&origin!==new URL(request.url).origin)return null;
 if(!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")||Number(request.headers.get("content-length")||0)>4096)return null;
 const raw=await request.text().catch(()=>"");
 if(raw.length>4096)return null;
 try{const data=JSON.parse(raw);return data&&typeof data==="object"&&!Array.isArray(data)?data:null;}catch{return null;}
}

export function passwordActionSuccess(){return Response.json({ok:true},{headers:{"Cache-Control":"no-store"}});}
export function passwordActionBadRequest(){return Response.json({error:"Neplatný požadavek."},{status:400,headers:{"Cache-Control":"no-store"}});}
export function passwordActionLimited(seconds:number){return Response.json({error:"Příliš mnoho pokusů. Zkus to později.",code:"rate-limited"},{status:429,headers:{"Cache-Control":"no-store","Retry-After":String(seconds)}});}

async function callAuth(operation:"update"|"resetPassword",payload:Record<string,unknown>){
 const emulator=process.env.NEXT_PUBLIC_FIREBASE_E2E==="1";
 if(emulator&&(process.env.VERCEL||process.env.FIREBASE_AUTH_EMULATOR_HOST!=="127.0.0.1:9099"))throw new PasswordActionError("UNAVAILABLE",503);
 const base=emulator?"http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1":"https://identitytoolkit.googleapis.com/v1";
 const apiKey=emulator?"demo-key":firebaseConfig.apiKey;
 // Firebase public API key (not admin credentials); password and action code go
 // only to Firebase over POST. Do not copy upstream responses into logs or HTTP errors.
 const response=await fetch(base+"/accounts:"+operation+"?key="+encodeURIComponent(apiKey),{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(payload),cache:"no-store",signal:AbortSignal.timeout(10000)});
 const data=await response.json().catch(()=>({}));
 if(!response.ok){
  const code=typeof data?.error?.message==="string"?data.error.message.split(/\s*:\s*/)[0]:"UNAVAILABLE";
  throw new PasswordActionError(code,response.status);
 }
 return data as {localId?:string;email?:string;requestType?:string};
}
export function changeFirebasePassword(idToken:string,password:string){
 return callAuth("update",{idToken,password,returnSecureToken:false});
}
export function confirmFirebasePasswordReset(oobCode:string,newPassword:string){
 return callAuth("resetPassword",{oobCode,newPassword});
}
