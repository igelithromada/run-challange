import {PRIVACY_CONTACT_EMAIL} from "./privacyContact";

import {RESET_ORIGIN,RESET_PATH} from "./passwordResetLink";
export const RESET_SENDER=PRIVACY_CONTACT_EMAIL;
const EMAIL_LOGO_URL=RESET_ORIGIN+"/lhota-email-logo-mono.png";

/** Only the server-generated token is copied. A fragment avoids putting it in
 * server/CDN logs or HTTP referrers. Never accept a destination from the client. */
export function brandedResetLink(firebaseLink:string):string{
 const generated=new URL(firebaseLink);
 const code=generated.searchParams.get("oobCode");
 if(generated.protocol!=="https:"||generated.searchParams.get("mode")!=="resetPassword"||!code||!/^[A-Za-z0-9_-]{10,512}$/.test(code))throw new Error("Invalid generated password reset link");
 return RESET_ORIGIN+RESET_PATH+"#"+new URLSearchParams({code}).toString();
}

function escapeHtml(text:string){
 return text.replace(/[&<>"']/g,char=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[char]!));
}

/** Shared layout for transactional emails. One public, non-personalized PNG; no tracking pixels or personalized image URLs. */
export function brandedEmail({heading,body,button,link,footer}:{heading:string;body:string;button:string;link:string;footer:string}){
 const safeLink=escapeHtml(link);
 return {html:`<!doctype html><html lang="cs"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head><body style="margin:0;padding:24px 12px;background:#edf2f6;font-family:Arial,sans-serif;color:#17232b"><table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td align="center"><table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:480px;background:#ffffff;border:1px solid #d5dfe5;border-radius:16px;overflow:hidden"><tr><td style="background:#194652;padding:24px" align="center"><img src="${EMAIL_LOGO_URL}" width="110" height="84" alt="Logo Dolní Lhoty v pohybu" style="display:block;margin:0 auto 12px;border:0"><strong style="font-size:23px;color:#ffffff">Dolní Lhota</strong><br><span style="font-size:20px;font-weight:bold;color:#8be2ed">v pohybu</span></td></tr><tr><td style="padding:26px 24px;line-height:1.55"><h1 style="font-size:25px;line-height:1.2;margin:0 0 16px;color:#17364b">${escapeHtml(heading)}</h1><p style="margin:0 0 12px">Ahoj,</p><p style="margin:0 0 24px">${escapeHtml(body).replace(/\r?\n/g,"<br>")}</p><table role="presentation" cellspacing="0" cellpadding="0" width="100%"><tr><td align="center" bgcolor="#194652" style="border-radius:10px"><a href="${safeLink}" style="display:block;padding:15px 20px;font-size:16px;color:#ffffff;text-decoration:none;font-weight:bold">${escapeHtml(button)}</a></td></tr></table><p style="font-size:14px;color:#4e6270;margin:24px 0 0">${escapeHtml(footer)}</p><p style="border-top:1px solid #d5dfe5;padding-top:18px;margin:22px 0 0;font-size:13px;color:#4e6270">Dolní Lhota v pohybu<br>Každý pohyb se počítá.<br><a href="mailto:${RESET_SENDER}" style="color:#086b7b">${RESET_SENDER}</a></p></td></tr></table></td></tr></table></body></html>`,
 text:`Dolní Lhota v pohybu\n\n${heading}\n\nAhoj,\n${body}\n\n${button}: ${link}\n\n${footer}\n\nKaždý pohyb se počítá.\n${RESET_SENDER}`
 };
}

/** Same verified sender and logo for every account event. No passwords, action tokens
 * (except the requested reset link), user data or activity content in these notices. */
export type AccountMailKind="welcome"|"password-changed"|"password-recovered"|"account-deleted";
const accountMessages:Record<AccountMailKind,Parameters<typeof brandedEmail>[0]>={
 welcome:{heading:"Vítej v Dolní Lhotě v pohybu!",body:"Tvůj účet je vytvořený. Můžeš zaznamenávat svůj pohyb, objevovat doporučené trasy a zapojit se do výzev nebo týmů. Těšíme se, že jsi s námi!",button:"Otevřít aplikaci",link:RESET_ORIGIN+"/app",footer:"Pokud jsi účet nezaložil, kontaktuj nás na e-mailu níže."},
 "password-changed":{heading:"Heslo bylo změněno",body:"Přihlašovací heslo k tvému účtu bylo úspěšně změněno. Pokud jsi změnu provedl ty, nemusíš nic dalšího dělat.",button:"Obnovit heslo",link:RESET_ORIGIN+"/login?reset=1",footer:"Pokud jsi heslo nezměnil ty, co nejdříve si ho obnov a kontaktuj nás."},
 "password-recovered":{heading:"Heslo bylo obnoveno",body:"Pomocí odkazu pro obnovení hesla bylo k tvému účtu úspěšně nastaveno nové heslo. Pokud jsi změnu provedl ty, nemusíš nic dalšího dělat.",button:"Obnovit heslo",link:RESET_ORIGIN+"/login?reset=1",footer:"Pokud jsi heslo neobnovil ty, co nejdříve si ho obnov a kontaktuj nás."},
 "account-deleted":{heading:"Účet byl smazán",body:"Tvůj účet v aplikaci Dolní Lhota v pohybu byl smazán. Děkujeme, že jsi byl součástí naší komunity.",button:"O projektu",link:RESET_ORIGIN+"/",footer:"Pokud jsi o smazání nepožádal, kontaktuj nás na e-mailu níže."},
};

async function sendBrandedEmail(apiKey:string,to:string,subject:string,content:ReturnType<typeof brandedEmail>,idempotencyKey?:string){
 const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{Authorization:"Bearer "+apiKey,"Content-Type":"application/json",...(idempotencyKey?{"Idempotency-Key":idempotencyKey}:{})},body:JSON.stringify({from:"Dolní Lhota v pohybu <"+RESET_SENDER+">",reply_to:RESET_SENDER,to:[to],subject,...content}),signal:AbortSignal.timeout(8000)});
 if(!response.ok)throw new Error("Resend delivery status "+response.status);
}

export async function sendBrandedResetEmail(apiKey:string,to:string,link:string){
 const heading="Obnovení hesla";
 const content=brandedEmail({heading,body:"Požádal jsi o obnovení hesla ke svému účtu. Nové heslo si nastavíš pomocí tlačítka níže.",button:"Nastavit nové heslo",link,footer:"Pokud jsi o obnovení hesla nepožádal, můžeš tento e-mail ignorovat."});
 await sendBrandedEmail(apiKey,to,heading+" – Dolní Lhota v pohybu",content);
}
export async function sendBrandedAccountEmail(apiKey:string,to:string,kind:AccountMailKind,idempotencyKey:string){
 const message=accountMessages[kind];
 await sendBrandedEmail(apiKey,to,message.heading+(kind==="welcome"?"":" – Dolní Lhota v pohybu"),brandedEmail(message),idempotencyKey);
}

