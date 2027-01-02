import {getAdminServices} from "../../../lib/firebaseAdmin";
import {consumeRateLimit} from "../../../../lib/rateLimit";
import {scheduleAccountEmail} from "../../../lib/accountMail";
import {confirmFirebasePasswordReset,validNewPassword,validResetCode,readPasswordActionBody,passwordActionResponse,passwordActionSuccess,passwordActionBadRequest,passwordActionLimited,PasswordActionError} from "../../../lib/firebasePasswordActions";

export const runtime="nodejs";
export const dynamic="force-dynamic";
export const maxDuration=30;

export async function POST(request:Request){
 const body=await readPasswordActionBody(request);
 if(!body||!validResetCode(body.code)||!validNewPassword(body.password))return passwordActionBadRequest();
 try{
  const {adminDb}=getAdminServices();
  const ip=await consumeRateLimit(adminDb,request,"password-confirm-ip",20);
  if(!ip.allowed)return passwordActionLimited(ip.retryAfterSeconds);
  const code=await consumeRateLimit(adminDb,request,"password-confirm-code",8,{identity:body.code});
  if(!code.allowed)return passwordActionLimited(code.retryAfterSeconds);
  const result=await confirmFirebasePasswordReset(body.code,body.password);
  // The one-time code is consumed by Firebase before a message can be sent.
  if(result.requestType==="PASSWORD_RESET")scheduleAccountEmail(adminDb,request,"password-recovered",result.email);
  else console.error("Password reset confirmation: unexpected Firebase response");
  return passwordActionSuccess();
 }catch(error){
  if(!(error instanceof PasswordActionError))console.error("Password reset confirmation could not be completed");
  return passwordActionResponse(error);
 }
}
