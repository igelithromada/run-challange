const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm'),ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {createSessionRefresh,SESSION_CHECK_INTERVAL_MS}=require('../app/lib/sessionRefresh.ts');

test('offline session stays signed in; transient failures retry without request bursts; revoked session signs out',async()=>{
 let time=1000000,online=false,calls=0,signouts=0,code='auth/network-request-failed';
 const user={uid:'a',refreshToken:'old',async getIdToken(force){assert.equal(force,true);calls++;if(code)throw {code};return 'new';}};
 const refresh=createSessionRefresh({current:()=>user,available:()=>online,signOut:async()=>{signouts++;},now:()=>time});
 await refresh.check();assert.equal(calls,0);
 online=true;await Promise.all([refresh.check(),refresh.check(),refresh.check()]);assert.equal(calls,1);assert.equal(signouts,0);
 time+=29999;await refresh.check();assert.equal(calls,1);
 time++;code='';await refresh.check();assert.equal(calls,2);
 time+=SESSION_CHECK_INTERVAL_MS;code='auth/user-token-expired';await refresh.check();assert.equal(signouts,1);
 refresh.stop();time+=SESSION_CHECK_INTERVAL_MS;await refresh.check();assert.equal(calls,3);
});

test('delayed revocation of a previous account cannot sign out a newly signed in account',async()=>{
 let reject,signouts=0;
 const old={uid:'a',refreshToken:'old',getIdToken:()=>new Promise((_,r)=>{reject=r;})};
 let current=old;
 const refresh=createSessionRefresh({current:()=>current,available:()=>true,signOut:async()=>{signouts++;}});
 const pending=refresh.check();current={...old,uid:'b',refreshToken:'new'};reject({code:'auth/invalid-user-token'});
 await pending;assert.equal(signouts,0);refresh.stop();
});

function worker(){
 const origin='https://example.test',handlers={},stores=new Map(),requests=[];
 let time=1000000,version=1,outage=false,badAsset=false,serverError=false,claimed=0,skipped=0;
 const key=r=>new URL(typeof r==='string'?r:r.url,origin).href;
 const caches={
  async open(name){if(!stores.has(name))stores.set(name,new Map());const store=stores.get(name);return {async match(r){return store.get(key(r))?.clone();},async put(r,res){store.set(key(r),res.clone());}};},
  async keys(){return [...stores.keys()];},async delete(name){return stores.delete(name);},
  async match(r){for(const name of stores.keys()){const value=await (await this.open(name)).match(r);if(value)return value;}}
 };
 class Clock extends Date{static now(){return time;}}
 const html=(body,status=200)=>new Response(body,{status,headers:{'content-type':'text/html'}});
 const fetch=async (req,opts={})=>{
  const path=new URL(key(req)).pathname;requests.push({path,opts,request:req});
  if(outage)throw new TypeError('offline');
  if(path==='/app'||path==='/'){
   if(serverError)return html('unavailable',503);
   return typeof req==='string'?html('<html>public-'+version+'<script src="/_next/static/v'+version+'.js"></script></html>'):html('PRIVATE navigation');
  }
  if(path.startsWith('/_next/static/')&&badAsset)return new Response('missing',{status:404});
  return new Response('asset '+path);
 };
 const self={location:{origin},addEventListener:(type,fn)=>handlers[type]=fn,skipWaiting:async()=>{skipped++;},clients:{claim:async()=>{claimed++;}}};
 vm.runInNewContext(fs.readFileSync(require.resolve('../public/sw.js'),'utf8'),{self,caches,fetch,URL,Response,Date:Clock,console});
 async function dispatch(type,request){const pending=[];let response;handlers[type]({request,waitUntil:p=>pending.push(p),respondWith:p=>{response=p;}});const result=await response;await Promise.all(pending);return result;}
 const nav=(path)=>dispatch('fetch',{url:origin+path,method:'GET',mode:'navigate'});
 return {caches,requests,stores,dispatch,nav,configure(state){if(state.time!==undefined)time=state.time;if(state.version!==undefined)version=state.version;if(state.outage!==undefined)outage=state.outage;if(state.badAsset!==undefined)badAsset=state.badAsset;if(state.serverError!==undefined)serverError=state.serverError;},status:()=>({claimed,skipped})};
}
test('app shell updates atomically; private navigation never cached; network failure and 503 recover last usable version',async()=>{
 const w=worker();await w.dispatch('install');await w.dispatch('activate');
 assert.deepEqual(w.status(),{claimed:1,skipped:1});
 assert.ok(w.requests.filter(x=>typeof x.request==='string').every(x=>x.opts.credentials==='omit'));
 assert.match(await (await w.caches.match('/app')).text(),/public-1/);
 assert.equal(await (await w.nav('/app')).text(),'PRIVATE navigation');
 w.configure({time:1400000,version:2,badAsset:true});await w.nav('/app');
 assert.match(await (await w.caches.match('/app')).text(),/public-1/);
 w.configure({outage:true});assert.match(await (await w.nav('/app')).text(),/public-1/);
 let r=await w.dispatch('fetch',{url:'https://example.test/api/runs/create',method:'POST',mode:'cors'});assert.equal(r,undefined);
 r=await w.dispatch('fetch',{url:'https://example.test/api/runs',method:'GET',mode:'cors'});assert.equal(r,undefined);
 w.configure({time:1800000,outage:false,badAsset:false});await w.nav('/app');
 assert.match(await (await w.caches.match('/app')).text(),/public-2/);
 assert.ok(await w.caches.match('/_next/static/v2.js'));
 w.configure({serverError:true});assert.match(await (await w.nav('/app')).text(),/public-2/);
 assert.doesNotMatch(await (await w.nav('/admin')).text(),/PRIVATE|public-/);
});

test('failed worker installation keeps previous usable shell and its static assets',async()=>{
 const w=worker(),old=await w.caches.open('lhota-shell-v12');
 await old.put('/app',new Response('old public shell'));await old.put('/_next/static/old.js',new Response('old js'));
 await w.caches.open('lhota-shell-v13');await w.caches.open('lhota-shell-v14');
 w.configure({outage:true});await w.dispatch('install');await w.dispatch('activate');
 assert.equal(await (await w.nav('/app')).text(),'old public shell');
 assert.equal(await (await w.caches.match('/_next/static/old.js')).text(),'old js');
});
