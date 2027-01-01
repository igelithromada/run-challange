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
