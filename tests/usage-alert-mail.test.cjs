const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const vm=require("node:vm");
const ts=require("typescript");

function load(filename,context){
 const mod={exports:{}};
 const code=ts.transpileModule(fs.readFileSync(path.resolve(filename),"utf8"),{
  compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}
 }).outputText;
 vm.runInNewContext(code,{module:mod,exports:mod.exports,AbortSignal,URL,Request,Response,console:{warn(){}},...context});
 return mod.exports;
}

function fixture({env={},read=35000,writes=0,deletes=0,credits=4,issue=null,providerStatus=200}={}){
 const calls=[];
 const state={};
 const config={PASSWORD_RESET_RESEND_API_KEY:"fixture-current-key",USAGE_ALERT_TO:"alerts@example.test",...env};
 const data={checkedAt:"2027-01-01T23:05:00Z",firestoreIssue:issue,firestore:{reads:read,writes,deletes},cloudinary:{credits,limit:25}};
 const ref={get:async()=>({data:()=>({...state})}),set:async values=>Object.assign(state,values)};
 const db={collection:name=>({doc:id=>ref})};
 const mod=load("app/lib/usageAlerts.ts",{
  process:{env:config},
  fetch:async(url,options)=>{calls.push({url,headers:options.headers,payload:JSON.parse(options.body)});return new Response(null,{status:providerStatus});},
  require(dep){
   if(dep==="web-push")return {};
   if(dep==="./chatPush")return {chatPushReady:()=>false};
   if(dep==="./validation")return {isValidPushSubscription:()=>false};
   if(dep==="./photoLimits")return {};
   if(dep==="./privacyContact")return {PRIVACY_CONTACT_EMAIL:"info@dolnilhotavpohybu.cz"};
   if(dep==="./passwordResetMail")return load("app/lib/passwordResetMail.ts",{require(name){
    if(name==="./privacyContact")return {PRIVACY_CONTACT_EMAIL:"info@dolnilhotavpohybu.cz"};
    if(name==="./passwordResetLink")return {RESET_ORIGIN:"https://dolnilhotavpohybu.cz",RESET_PATH:"/obnoveni-hesla"};
    return require(name);
   }});
   if(dep==="./serviceUsageServer")return {collectServiceUsage:async()=>data};
   if(dep==="./serviceUsage")return {FIRESTORE_LIMITS:{reads:50000,writes:20000,deletes:20000}};
   return require(dep);
  }
 });
 return {mod,calls,state,db,data};
}

test("usage mail reuses account-mail Resend key and verified sender; test has explicit wording",async()=>{
 const {mod,calls}=fixture();
 assert.equal(mod.usageEmailConfigured(),true);
 assert.equal(mod.usageEmailRecipient(),"alerts@example.test");
 await mod.sendUsageTestEmail();
 const {url,headers,payload}=calls[0];
 assert.equal(url,"https://api.resend.com/emails");
 assert.equal(headers.Authorization,"Bearer fixture-current-key");
 assert.match(headers["Idempotency-Key"],/^usage-test-/);
 assert.deepEqual(payload.to,["alerts@example.test"]);
 assert.equal(payload.from,"Dolní Lhota v pohybu <info@dolnilhotavpohybu.cz>");
 assert.match(payload.text,/Nejde o skutečné překročení limitu/);
 assert.match(payload.text,/https:\/\/dolnilhotavpohybu\.cz\/admin/);
 assert.equal(payload.reply_to,"info@dolnilhotavpohybu.cz");
 assert.match(payload.html,/lhota-email-logo-mono\.png/);
 assert.match(payload.html,/Otevřít administraci/);
 assert.match(payload.html,/Každý pohyb se počítá/);
 assert.match(payload.html,/href="https:\/\/dolnilhotavpohybu\.cz\/admin"/);
 assert.match(payload.html,/Nejde o skutečné překročení limitu/);
});

test("no alert when below 70%; send at 70, 85 and 95%, deduplicate same threshold per day",async()=>{
 const {mod,calls,state,db,data}=fixture({read:34999});
 assert.equal((await mod.checkUsageAlerts(db)).sent,false);
 data.firestore.reads=35000;
 assert.equal((await mod.checkUsageAlerts(db)).sent,true);
 assert.match(calls[0].payload.text,/70\.0 %/);
 assert.equal((await mod.checkUsageAlerts(db)).sent,false);
 data.firestore.reads=42500;
 assert.equal((await mod.checkUsageAlerts(db)).sent,true);
 data.firestore.reads=47500;
 assert.equal((await mod.checkUsageAlerts(db)).sent,true);
 assert.equal(calls.length,3);
 assert.equal(state.lastSentAt,data.checkedAt);
 assert.match(calls[2].payload.text,/95\.0 %/);
 assert.match(calls[2].payload.html,/lhota-email-logo-mono\.png/);
 assert.match(calls[2].payload.html,/Firestore – čtení: 95\.0 %/);
});

test("missing metrics send warning; failure does not mark mail as delivered and still records check",async()=>{
 const {mod,calls,state,db,data}=fixture({read:null,issue:"permissions",providerStatus:429});
 const result=await mod.checkUsageAlerts(db);
 assert.equal(result.sent,false);
 assert.equal(result.missing,true);
 assert.equal(state.checkedAt,data.checkedAt);
 assert.equal(state.lastSentAt,undefined);
 assert.match(calls[0].payload.text,/Některé metriky nejsou dostupné/);
 assert.match(calls[0].payload.html,/Některé metriky nejsou dostupné/);
 await mod.checkUsageAlerts(db);
 assert.equal(calls[0].headers["Idempotency-Key"],calls[1].headers["Idempotency-Key"]);
});

test("unconfigured, invalid or emulator recipient never triggers delivery",async()=>{
 for(const env of [{USAGE_ALERT_TO:""},{USAGE_ALERT_TO:"not-an-email"},{PASSWORD_RESET_RESEND_API_KEY:""},{NEXT_PUBLIC_FIREBASE_E2E:"1"}]){
  const {mod,calls,db}=fixture({env});
  assert.equal(mod.usageEmailConfigured(),false);
  assert.equal(mod.usageEmailRecipient(),null);
  await mod.checkUsageAlerts(db);
  await assert.rejects(mod.sendUsageTestEmail());
  assert.equal(calls.length,0);
 }
});

test("admin test endpoint rejects users, restricts recipient and applies a shared daily budget",async()=>{
 let sent=0,configured=true,allow=true;
 const {POST}=load("app/api/admin/usage/route.ts",{require(dep){
  if(dep==="next/server")return {NextResponse:Response};
  if(dep.endsWith("/apiAuth"))return {requireAdmin:async req=>{if(req.headers.get("authorization")!=="Bearer fixture-admin")throw new Error("deny");return {adminDb:{}};},authErrorResponse:e=>e.message==="deny"?{status:403,message:"Nemáš oprávnění správce."}:null};
  if(dep.endsWith("/serviceUsageServer"))return {};
  if(dep.endsWith("/usageAlerts"))return {usageEmailConfigured:()=>configured,usageEmailRecipient:()=>"alerts@example.test",sendUsageTestEmail:async(...args)=>{assert.equal(args.length,0);sent++;}};
  if(dep.endsWith("/rateLimit"))return {consumeRateLimit:async(db,req,scope,limit,options)=>{assert.equal(scope,"usage-email-test");assert.equal(limit,2);assert.equal(options.identity,"all");assert.equal(options.windowMs,86400000);return {allowed:allow};}};
  return require(dep);
 }});
 const request=(authorized=true)=>new Request("https://example.test/api/admin/usage",{method:"POST",headers:authorized?{Authorization:"Bearer fixture-admin"}:{},body:JSON.stringify({to:"attacker@example.test"})});
 assert.equal((await POST(request(false))).status,403);
 assert.equal(sent,0);
 configured=false;
 assert.equal((await POST(request())).status,503);
 configured=true;
 const accepted=await POST(request());
 assert.equal(accepted.status,200);
 assert.deepEqual(await accepted.json(),{ok:true,emailConfigured:true,emailRecipient:"alerts@example.test"});
 allow=false;
 assert.equal((await POST(request())).status,429);
 assert.equal(sent,1);
});
