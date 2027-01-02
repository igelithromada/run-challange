const ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(require('node:fs').readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {IDBFactory}=require('fake-indexeddb');
const {ActivityRequestError,isRetryableActivityError,activityRetryDelay}=require('../app/lib/activityRequestError.ts');
const {putQueuedActivity,listQueuedActivities,removeQueuedActivity,retryQueuedActivity}=require('../app/lib/activityOutbox.ts');
test('retry classification and bounded exponential backoff',()=>{
 for(const status of [408,425,429,500,502,503])assert.equal(isRetryableActivityError(new ActivityRequestError('failure',status)),true);
 for(const status of [400,401,403,404,422])assert.equal(isRetryableActivityError(new ActivityRequestError('failure',status)),false);
 assert.equal(isRetryableActivityError(new TypeError('network')),true);
 assert.equal(isRetryableActivityError({code:'auth/network-request-failed'}),true);
 assert.equal(isRetryableActivityError({name:'TimeoutError'}),true);
 assert.equal(activityRetryDelay(1),15000);assert.equal(activityRetryDelay(2),30000);assert.equal(activityRetryDelay(99),300000);
});
test('existing offline activities migrate, stay isolated by user, and retry preserves uploaded photos',async()=>{
 global.indexedDB=new IDBFactory();global.window=new EventTarget();
 const old={id:'old',uid:'u1',run:{},files:[],uploaded:[{url:'photo'}],createdAt:1,error:'test',attempts:3,retryAt:100};
 await new Promise((resolve,reject)=>{
  const r=indexedDB.open('lhota-outbox',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('activities',{keyPath:'id'}).put(old);
  r.onsuccess=()=>{r.result.close();resolve();};r.onerror=()=>reject(r.error);
 });
 assert.deepEqual(await listQueuedActivities('u1'),[old]);
 await putQueuedActivity({...old,id:'other',uid:'u2'});
 await retryQueuedActivity('old','u2');
 assert.equal((await listQueuedActivities('u1'))[0].attempts,3);
 await retryQueuedActivity('old','u1');
 const [retried]=await listQueuedActivities('u1');
 assert.equal(retried.attempts,0);assert.equal(retried.error,undefined);assert.deepEqual(retried.uploaded,old.uploaded);
 assert.equal((await listQueuedActivities('u2')).length,1);
 await removeQueuedActivity('old');await retryQueuedActivity('old','u1');
 assert.deepEqual(await listQueuedActivities('u1'),[]);
});


test('two tabs contend for a single upload, expired lease recovers, and a stale tab cannot overwrite or resurrect work',async()=>{
 global.indexedDB=new IDBFactory();global.window=new EventTarget();
 const {claimQueuedActivity,checkpointQueuedActivity,completeQueuedActivity}=require('../app/lib/activityOutbox.ts');
 const draft={id:'shared',uid:'u',run:{km:5},files:[],uploaded:[],createdAt:1};
 await putQueuedActivity(draft);
 const start=1000000;
 const claims=await Promise.all(['tab-a','tab-b'].map(t=>claimQueuedActivity(draft.id,draft.uid,t,start)));
 assert.equal(claims.filter(Boolean).length,1);
 const first=claims.find(Boolean),token=first.lease.token;
 assert.equal(await claimQueuedActivity(draft.id,'another','wrong',start),null);
 assert.equal(await checkpointQueuedActivity({...first,uploaded:[{url:'photo-1'}]},token,false,start+1000),true);
 await putQueuedActivity(draft);
 assert.deepEqual((await listQueuedActivities('u'))[0].uploaded,[{url:'photo-1'}]);
 await assert.rejects(putQueuedActivity({...draft,uid:'other'}),/jinému účtu/);
 assert.equal(await claimQueuedActivity(draft.id,draft.uid,'tab-c',start+120999),null);
 const recovered=await claimQueuedActivity(draft.id,draft.uid,'tab-c',start+121000);
 assert.ok(recovered);assert.deepEqual(recovered.uploaded,[{url:'photo-1'}]);
 assert.equal(await checkpointQueuedActivity({...first,uploaded:[]},token),false);
 assert.equal(await completeQueuedActivity(draft.id,draft.uid,token),false);
 assert.equal(await checkpointQueuedActivity({...recovered,uploaded:[{url:'photo-1'},{url:'photo-2'}]},'tab-c',true),true);
 const last=await claimQueuedActivity(draft.id,draft.uid,'tab-d');
 assert.equal(last.uploaded.length,2);
 assert.equal(await completeQueuedActivity(draft.id,draft.uid,'tab-d'),true);
 assert.equal(await checkpointQueuedActivity(last,'tab-d'),false);
 assert.deepEqual(await listQueuedActivities('u'),[]);
});
