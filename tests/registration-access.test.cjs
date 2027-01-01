const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
function fixture(profile,legal,claims={}){
 let legalReads=0;
 const snap={exists:profile!==undefined,data:()=>profile,ref:{collection:()=>({doc:()=>({get:async()=>{legalReads++;return {data:()=>legal}}})})}};
 const adminDb={collection:()=>({doc:()=>({get:async()=>snap})})};
 const adminAuth={verifyIdToken:async()=>({uid:'u',...claims})};
 const module={exports:{}};
 const source=ts.transpileModule(fs.readFileSync('app/lib/apiAuth.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 vm.runInNewContext(source,{module,exports:module.exports,require:n=>{if(n==='./firebaseAdmin')return {getAdminServices:()=>({adminAuth,adminDb})};throw Error(n);}});
 const api=module.exports;const request=new Request('https://example.test',{headers:{authorization:'Bearer fixture'}});
 return {...api,request,get legalReads(){return legalReads}};
}
test('Auth-only users cannot read server APIs without registration evidence',async()=>{
 const denied=fixture(undefined,undefined);
 await assert.rejects(denied.requireUser(denied.request),e=>denied.authErrorResponse(e).status===403&&e.code==='REGISTRATION_REQUIRED');
 assert.equal(denied.legalReads,1);
 const pending=fixture(undefined,{termsAccepted:true,privacyAcknowledged:true});
 await pending.requireUser(pending.request);
 const old=fixture({nickname:'Původní člen'},undefined);
 await old.requireUser(old.request);assert.equal(old.legalReads,0);
 const admin=fixture(undefined,undefined,{admin:true});await admin.requireAdmin(admin.request);
 for(const key of ['blocked','deleting']){
  const f=fixture({[key]:true},{termsAccepted:true,privacyAcknowledged:true});
  await assert.rejects(f.requireUser(f.request),e=>f.authErrorResponse(e).status===403);
  await f.requireUser(f.request,{allowBlocked:true});
 }
});
