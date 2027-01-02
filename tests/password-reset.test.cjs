const assert=require('node:assert/strict');
const fs=require('node:fs');
const {test}=require('node:test');
const {createRequire}=require('node:module');
const {resolve}=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
function load(path,dependencies={},globals={}){
 const filename=resolve(path),module={exports:{}},realRequire=createRequire(filename);
 const source=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
 vm.runInNewContext(source,{module,exports:module.exports,Response,Request,URL,URLSearchParams,AbortSignal,Buffer,process,console,require:name=>{
  if(name in dependencies)return dependencies[name];
  const candidate=resolve(filename,'..',name+'.ts');
  return name.startsWith('.')&&fs.existsSync(candidate)?load(candidate,dependencies,globals):realRequire(name);
 },...globals},{filename});
 return module.exports;
}
const sample='example_code_token-1234';
const link='https://dolni-lhota-run.firebaseapp.com/__/auth/action?mode=resetPassword&oobCode='+sample+'&apiKey=demo';
const {brandedResetLink,brandedEmail}=load('app/lib/passwordResetMail.ts');
const {resetCodeFromFragment}=load('app/lib/passwordResetLink.ts');
test('the official Firebase action code is placed only in a fragment of our fixed domain',()=>{
 const url=new URL(brandedResetLink(link));
 assert.equal(url.origin,'https://dolnilhotavpohybu.cz');assert.equal(url.pathname,'/obnoveni-hesla');
 assert.equal(url.search,'');assert.equal(resetCodeFromFragment(url.hash),sample);
 assert.equal(resetCodeFromFragment('#code=%3Cscript%3E'),null);
 assert.throws(()=>brandedResetLink(link.replace('resetPassword','verifyEmail')));
 assert.throws(()=>brandedResetLink(link.replace(sample,'bad')));
});
test('transactional template uses a public fixed PNG, no inline attachments or recipient-specific image URLs, and escapes markup',()=>{
 const data=brandedEmail({heading:'<script>',body:'Ahoj',button:'Nastavit',link:brandedResetLink(link),footer:'Ignoruj'});
 assert.match(data.html,/&lt;script&gt;/);
 assert.doesNotMatch(data.html,/<script>|cid:/);
 const imageUrls=Array.from(data.html.matchAll(/<img[^>]+src="([^"]+)"/g),match=>match[1]);
 assert.deepEqual(imageUrls,["https://dolnilhotavpohybu.cz/lhota-email-logo-mono.png"]);
 assert.match(data.html,/width="110" height="84" alt="Logo Dolní Lhoty v pohybu"/);
 assert.match(data.text,/https:\/\/dolnilhotavpohybu\.cz\/obnoveni-hesla#code=/);
 assert.equal(data.attachments,undefined);
 const png=fs.readFileSync('public/lhota-email-logo-mono.png');
 assert.equal(png.subarray(1,4).toString(),'PNG');
 assert.equal(png.readUInt32BE(16),220);
 assert.equal(png.readUInt32BE(20),168);
});
function fixture({key='fixture-key',unknown=false,limitScope='',fail=false}={}){
 const pending=[],calls=[],messages=[],logs=[];
 const route=load('app/api/password-reset/route.ts',{
  'next/server':{after:fn=>pending.push(fn)},
  '../../lib/firebaseAdmin':{getAdminServices:()=>({adminAuth:{generatePasswordResetLink:async(email)=>{
   calls.push(['generate',email]);if(unknown)throw {code:'auth/user-not-found'};return link;
  }},adminDb:{}})},
  '../../../lib/rateLimit':{consumeRateLimit:async(_db,_request,scope,limit,options)=>{
   calls.push([scope,limit,options]);return {allowed:scope!==limitScope,retryAfterSeconds:90};
  }},
  '../../lib/passwordResetMail':{brandedResetLink,sendBrandedResetEmail:async(_key,email,url)=>{messages.push({email,url});if(fail)throw Error('sensitive demo text');}}
 },{process:{env:{PASSWORD_RESET_RESEND_API_KEY:key}},console:{warn:(...args)=>logs.push(args),error:(...args)=>logs.push(args)}});
 return {calls,messages,logs,pending,post:(email,origin='https://dolnilhotavpohybu.cz')=>route.POST(new Request('https://dolnilhotavpohybu.cz/api/password-reset',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({email})})),flush:async()=>{for(const fn of pending.splice(0))await fn();}};
}
test('without Resend credentials the reset is unavailable without an alternate sender',async()=>{
 const f=fixture({key:''});const response=await f.post('member@example.org');
 assert.equal(response.status,503);assert.match((await response.json()).error,/dočasně nedostupné/);
 assert.equal(f.pending.length,0);assert.equal(f.calls.length,0);assert.equal(f.messages.length,0);
 assert.doesNotMatch(JSON.stringify(f.logs),/member@example\.org/);
});
test('known and unknown email requests have the identical response before background delivery',async()=>{
 const known=fixture(),unknown=fixture({unknown:true});
 const a=await known.post('MEMBER@example.org'),b=await unknown.post('other@example.org');
 assert.equal(a.status,200);assert.equal(b.status,200);assert.deepEqual(await a.json(),await b.json());
 assert.equal(known.messages.length,0);assert.equal(unknown.messages.length,0);
 await known.flush();await unknown.flush();
 assert.deepEqual(known.messages,[{email:'member@example.org',url:brandedResetLink(link)}]);assert.equal(unknown.messages.length,0);
 assert.ok(known.calls.some(c=>c[0]==='password-reset-send-budget'&&c[1]===75));
});
test('origin, recipient and IP protections precede link generation and daily cap precedes sending',async()=>{
 const f=fixture();assert.equal((await f.post('bad')).status,400);assert.equal((await f.post('member@example.org','https://foreign.invalid')).status,403);
 assert.equal(f.calls.length,0);
 for(const scope of ['password-reset-ip','password-reset-recipient']){
  const limited=fixture({limitScope:scope}),r=await limited.post('member@example.org');
  assert.equal(r.status,429);assert.equal(r.headers.get('Retry-After'),'90');assert.equal(limited.pending.length,0);
 }
 for(const scope of ['password-reset-send-budget','transactional-mail-send-budget']){const quota=fixture({limitScope:scope});assert.equal((await quota.post('member@example.org')).status,200);await quota.flush();assert.equal(quota.messages.length,0);}
});
test('provider failures cannot disclose account existence or credentials or token',async()=>{
 const f=fixture({fail:true});assert.deepEqual(await (await f.post('member@example.org')).json(),{ok:true,delivery:'resend'});await f.flush();
 assert.doesNotMatch(JSON.stringify(f.logs),/member@example\.org|fixture-key|sensitive demo text|example_code_token/);
 assert.equal(f.logs.length,1);
});
test('reset page is public, strips the credential from location and confirms via the server Firebase operation',()=>{
 const page=fs.readFileSync('app/components/PasswordResetForm.tsx','utf8');
 assert.match(page,/verifyPasswordResetCode\(auth,code\)/);
 assert.match(page,/fetch\("\/api\/password-reset\/confirm"/);
 assert.match(page,/window.history.replaceState/);
 assert.doesNotMatch(page,/confirmPasswordReset\(auth|sendPasswordResetEmail/);
 assert.match(fs.readFileSync('app/ClientLayout.tsx','utf8'),/pathname === "\/obnoveni-hesla"\) return <>\{children\}<\/>/);
 assert.match(fs.readFileSync('app/obnoveni-hesla/page.tsx','utf8'),/referrer:"no-referrer"/);
});
