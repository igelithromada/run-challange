const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const {createRequire}=require('node:module');
const {resolve,dirname}=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
function loader(deps={},globals={}){
 const cache=new Map();
 function load(path){
  const filename=resolve(path);
  if(cache.has(filename))return cache.get(filename).exports;
  const module={exports:{}},realRequire=createRequire(filename);
  cache.set(filename,module);
  const source=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
  vm.runInNewContext(source,{module,exports:module.exports,Response,Request,URL,URLSearchParams,AbortSignal,Buffer,Date,process:{env:{}},console,require:name=>{
   if(name in deps)return deps[name];
   if(name.startsWith('.'))for(const ext of ['.ts','.tsx']){const f=resolve(dirname(filename),name+ext);if(fs.existsSync(f))return load(f);}
   return realRequire(name);
  },...globals},{filename});return module.exports;
 }
 return load;
}
const address='member@example.test',fakeEmail='unrelated@example.test';
const key='fixture-api-key',code='example_code_token-1234',pass='fixture-new-password-1234';
const origin='https://dolnilhotavpohybu.cz';
const req=(path,body,{token='fixture-id-token',from=origin}={})=>new Request(origin+path,{method:'POST',headers:{origin:from,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body)});
test('all account email variants share sender, static logo, safe links, Czech subjects and idempotency',async()=>{
 const messages=[];
 const load=loader({}, {fetch:async(url,options)=>{messages.push({url,headers:options.headers,body:JSON.parse(options.body)});return Response.json({id:'fixture'});}});
 const {sendBrandedAccountEmail}=load('app/lib/passwordResetMail.ts');
 const kinds=['welcome','password-changed','password-recovered','account-deleted'];
 for(const kind of kinds)await sendBrandedAccountEmail(key,address,kind,'fixture-'+kind);
 for(const [i,m] of messages.entries()){
  assert.equal(m.url,'https://api.resend.com/emails');assert.deepEqual(m.body.to,[address]);
  assert.equal(m.body.from,'Dolní Lhota v pohybu <info@dolnilhotavpohybu.cz>');
  assert.equal(m.body.reply_to,'info@dolnilhotavpohybu.cz');assert.equal(m.headers['Idempotency-Key'],'fixture-'+kinds[i]);
  assert.match(m.body.html,/lhota-email-logo-mono\.png/);assert.match(m.body.text,/Každý pohyb se počítá/);
  assert.doesNotMatch(m.body.html,/fixture-api-key|fixture-new-password|example_code_token|member@example\.test/);
  const urls=[...m.body.html.matchAll(/href="(https:[^"]+)"/g)].map(x=>x[1]);
  assert.equal(urls.length,1);assert.equal(new URL(urls[0]).origin,origin);
 }
 assert.match(messages[0].body.subject,/Vítej/);assert.match(messages[1].body.subject,/změněno/);assert.match(messages[2].body.subject,/obnoveno/);assert.match(messages[3].body.subject,/smazán/);
});
function schedulerFixture({configured=true,emulator=false,denied='',providerFailure=false}={}){
 const pending=[],messages=[],limits=[],logs=[];
 const load=loader({'next/server':{after:f=>pending.push(f)},'../../lib/rateLimit':{consumeRateLimit:async(_db,_req,scope,limit,options)=>{limits.push({scope,limit,options});return {allowed:scope!==denied};}},'./passwordResetMail':{sendBrandedAccountEmail:async(...args)=>{messages.push(args);if(providerFailure)throw Error('sensitive '+address+' '+key);}}},{
  process:{env:{PASSWORD_RESET_RESEND_API_KEY:configured?key:'',NEXT_PUBLIC_FIREBASE_E2E:emulator?'1':''}},
  console:{warn:(...args)=>logs.push(args),error:(...args)=>logs.push(args)}
 });
 return {pending,messages,limits,logs,schedule:load('app/lib/accountMail.ts').scheduleAccountEmail,flush:async()=>{for(const fn of pending.splice(0))await fn();}};
}
test('scheduler is deferred, bounded, safe to retry and never sends from test environment',async()=>{
 const f=schedulerFixture();
 f.schedule({},req('/api/register',{}),'welcome',address,'uid1');
 f.schedule({},req('/api/register',{}),'welcome',address,'uid1');
 assert.equal(f.messages.length,0);
 await f.flush();assert.equal(f.messages.length,2);
 assert.equal(f.messages[0][3],f.messages[1][3]);assert.equal(f.messages[0][3].length,64);
 assert.ok(f.limits.some(x=>x.scope==='welcome-mail-send-budget'&&x.limit===65));
 assert.ok(f.limits.some(x=>x.scope==='transactional-mail-send-budget'&&x.limit===95));
 for(const options of [{configured:false},{emulator:true},{denied:'welcome-mail-send-budget'},{denied:'transactional-mail-send-budget'}]){
  const n=schedulerFixture(options);n.schedule({},req('/api/register',{}),'welcome',address,'uid1');await n.flush();assert.equal(n.messages.length,0);
 }
 const n=schedulerFixture({providerFailure:true});n.schedule({},req('/api/register',{}),'welcome',address,'uid1');await n.flush();assert.equal(n.messages.length,1);assert.doesNotMatch(JSON.stringify(n.logs),/fixture-api-key|member@example/);
 const malformed=schedulerFixture();malformed.schedule({},req('/api/register',{}),'welcome','bad\nrecipient');assert.equal(malformed.pending.length,0);
});
function mutationFixture({oldLogin=false,authDenied=false,denied='',firebaseError='',badIdentity=false}={}){
 const messages=[],calls=[],logs=[];
 let resetUsed=false;
 const load=loader({
  '../../../lib/apiAuth':{requireUser:async()=>{if(authDenied)throw Error('denied');return {decoded:{uid:'uid1',auth_time:Math.floor(Date.now()/1000)-(oldLogin?400:10)},adminDb:{}};},authErrorResponse:()=>authDenied?{status:401,message:'Nejsi přihlášen.'}:null},
  '../../../lib/firebaseAdmin':{getAdminServices:()=>({adminDb:{}})},
  '../../../../lib/rateLimit':{consumeRateLimit:async(_db,_req,scope)=>({allowed:scope!==denied,retryAfterSeconds:90})},
  '../../../lib/accountMail':{scheduleAccountEmail:(_db,_req,...args)=>messages.push(args)}
 },{console:{warn:(...args)=>logs.push(args),error:(...args)=>logs.push(args)},fetch:async(url,options)=>{
  const body=JSON.parse(options.body);calls.push({url,body,options});
  if(firebaseError||url.includes('resetPassword')&&resetUsed)return Response.json({error:{message:firebaseError||'INVALID_OOB_CODE'}},{status:400});
  if(url.includes('resetPassword')){resetUsed=true;return Response.json({email:address,requestType:'PASSWORD_RESET'});}
  return Response.json({email:address,localId:badIdentity?'other':'uid1'});
 }});
 return {messages,calls,logs,change:load('app/api/account/password/route.ts').POST,confirm:load('app/api/password-reset/confirm/route.ts').POST};
}
test('profile change uses only the authenticated token and successful Firebase response for delivery',async()=>{
 const f=mutationFixture();
 const r=await f.change(req('/api/account/password',{password:pass,email:fakeEmail}));
 assert.equal(r.status,200);assert.deepEqual(await r.json(),{ok:true});
 assert.equal(f.calls.length,1);assert.match(f.calls[0].url,/^https:\/\/identitytoolkit\.googleapis\.com\/v1\/accounts:update\?key=/);
 assert.deepEqual(f.calls[0].body,{idToken:'fixture-id-token',password:pass,returnSecureToken:false});
 assert.deepEqual(f.messages,[['password-changed',address]]);
 for(const [opts,status] of [[{oldLogin:true},401],[{authDenied:true},401],[{denied:'password-change'},429],[{firebaseError:'CREDENTIAL_TOO_OLD_LOGIN_AGAIN'},401],[{firebaseError:'WEAK_PASSWORD : details'},400]]){
  const n=mutationFixture(opts);const r=await n.change(req('/api/account/password',{password:pass,email:fakeEmail}));assert.equal(r.status,status);assert.equal(n.messages.length,0);
  assert.doesNotMatch(await r.text(),/fixture-new-password|unrelated@example|fixture-id-token/);
 }
 const n=mutationFixture({badIdentity:true});await n.change(req('/api/account/password',{password:pass}));assert.equal(n.messages.length,0);
 const m=mutationFixture();assert.equal((await m.change(req('/api/account/password',{password:pass},{from:'https://foreign.test'}))).status,400);assert.equal(m.calls.length,0);
});
test('successful one-use reset confirms through Firebase and sends to its verified recipient only',async()=>{
 const f=mutationFixture(),request=()=>req('/api/password-reset/confirm',{code,password:pass,email:fakeEmail},{token:''});
 assert.equal((await f.confirm(request())).status,200);
 assert.deepEqual(f.calls[0].body,{oobCode:code,newPassword:pass});
 assert.match(f.calls[0].url,/^https:\/\/identitytoolkit\.googleapis\.com\/v1\/accounts:resetPassword\?key=/);
 assert.deepEqual(f.messages,[['password-recovered',address]]);
 const again=await f.confirm(request());assert.equal(again.status,400);assert.equal((await again.json()).code,'invalid-link');assert.equal(f.messages.length,1);
 for(const [opts,status] of [[{firebaseError:'EXPIRED_OOB_CODE'},400],[{firebaseError:'USER_DISABLED'},400],[{denied:'password-confirm-ip'},429],[{denied:'password-confirm-code'},429]]){
  const n=mutationFixture(opts);assert.equal((await n.confirm(request())).status,status);assert.equal(n.messages.length,0);
 }
 const n=mutationFixture();
 assert.equal((await n.confirm(req('/api/password-reset/confirm',{code:'bad',password:pass}))).status,400);
 assert.equal(n.calls.length,0);
});
test('deletion notification is queued only after account deletion and uses the old authoritative address',async()=>{
 for(const failure of [false,true]){
  const calls=[];
  const load=loader({
   '../../../lib/apiAuth':{requireUser:async()=>({decoded:{uid:'uid1'},adminDb:{}}),authErrorResponse:()=>null},
   '../../../lib/firebaseAdmin':{getAdminServices:()=>({adminAuth:{getUser:async()=>({email:address}),deleteUser:async()=>{calls.push('delete-auth');if(failure)throw Error('fixture');}}})},
   '../../../lib/deleteUserData':{deleteUserData:async()=>{calls.push('delete-data');return {};}},
   '../../../lib/accountMail':{scheduleAccountEmail:(_db,_req,...args)=>calls.push(args)}
  },{console:{error(){}}});
  const result=await load('app/api/account/delete/route.ts').POST(req('/api/account/delete',{email:fakeEmail}));
  assert.equal(result.status,failure?500:200);
  assert.deepEqual(calls,failure?['delete-data','delete-auth']:['delete-data','delete-auth',['account-deleted',address,'uid1']]);
 }
});
