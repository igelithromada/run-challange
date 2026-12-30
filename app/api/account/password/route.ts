import {requireUser,authErrorResponse} from "../../../lib/apiAuth";
import {consumeRateLimit} from "../../../../lib/rateLimit";
import {scheduleAccountEmail} from "../../../lib/accountMail";
import {changeFirebasePassword,validNewPassword,readPasswordActionBody,passwordActionResponse,passwordActionSuccess,passwordActionBadRequest,passwordActionLimited,PasswordActionError} from "../../../lib/firebasePasswordActions";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=30;

export async function POST(request:Request){
 const body=await readPasswordActionBody(request);
 if(!body||!validNewPassword(body.password))return passwordActionBadRequest();
 try{
  const {decoded,adminDb}=await requireUser(request);
  // Preserve Firebase's recent-login rule; refreshing an old ID token is not reauthentication.
  const age=Math.floor(Date.now()/1000)-decoded.auth_time;
  if(!Number.isFinite(age)||age< -60||age>300)throw new PasswordActionError("CREDENTIAL_TOO_OLD_LOGIN_AGAIN",401);
  const limit=await consumeRateLimit(adminDb,request,"password-change",6,{identity:decoded.uid});
  if(!limit.allowed)return passwordActionLimited(limit.retryAfterSeconds);
  const idToken=request.headers.get("authorization")!.slice(7).trim();
  const result=await changeFirebasePassword(idToken,body.password);
  // Never send to a client-supplied recipient. Firebase's successful response
  // is the authority for the address and the identity that was modified.
  if(result.localId===decoded.uid)scheduleAccountEmail(adminDb,request,"password-changed",result.email);
  else console.error("Password change: unexpected Firebase identity");
  return passwordActionSuccess();
 }catch(error){
  if(error instanceof PasswordActionError)return passwordActionResponse(error);
  const authError=authErrorResponse(error);
  if(authError)return Response.json({error:authError.message,code:authError.status===401?"recent-login":"forbidden"},{status:authError.status,headers:{"Cache-Control":"no-store"}});
  console.error("Password change could not be completed");
  return passwordActionResponse(error);
 }
}
