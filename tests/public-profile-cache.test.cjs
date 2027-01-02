const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
test('community profile cache is scoped to the current account and ignores old asynchronous responses',async()=>{
 const auth={currentUser:{uid:'first'}};
 let reads=0,resolve;
 const module={exports:{}};
 const db={};
 const sdk={doc:(_db,_collection,uid)=>uid,getDoc:async uid=>{reads++;if(uid==='pending')await new Promise(r=>resolve=r);return {exists:()=>true,id:uid,data:()=>({nickname:'Member'})};}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/lib/services/publicProfiles.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module,exports:module.exports,require:n=>n==='firebase/firestore'?sdk:{db,auth}});
 const {getPublicProfile}=module.exports;
 await getPublicProfile('u');await getPublicProfile('u');assert.equal(reads,1);
 auth.currentUser={uid:'second'};await getPublicProfile('u');assert.equal(reads,2);
 const pending=getPublicProfile('pending');auth.currentUser=null;resolve();assert.equal(await pending,null);
 assert.equal(await getPublicProfile('u'),null);assert.equal(reads,3);
});
