const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
function load(file){
 const source=fs.readFileSync(path.join(__dirname,"../app/lib",file),"utf8");
 const mod={exports:{}};
 new Function("module","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
 return mod.exports;
}
const {createGpsPreview,GPS_PREVIEW_PULSE_MS}=load("gpsPreview.ts");
const {GpsTrackFilter}=load("gpsTrackFilter.ts");
function fixture(permission="granted"){
 let time=100000,visible=true,requests=0,watches=0,cleared=0,watchCallbacks;
 const changes=[];
 const fix=(accuracy=4,timestamp=time)=>({timestamp,coords:{latitude:49.8,longitude:18.1,accuracy,altitude:null,speed:0}});
 const geo={
  getCurrentPosition(ok,err,options){requests++;assert.equal(options.enableHighAccuracy,true);assert.equal(options.timeout,4000);this.once={ok,err};},
  watchPosition(ok,err,options){watches++;assert.equal(options.enableHighAccuracy,true);assert.equal(options.timeout,20000);watchCallbacks={ok,err};return watches;},
  clearWatch(){cleared++;}
 };
 const start=()=>createGpsPreview({geo,queryPermission:async()=>permission,isVisible:()=>visible,onStatus:(...args)=>changes.push(args),goodAccuracy:10,now:()=>time});
 return {geo,start,fix,changes,get watches(){return watches;},get requests(){return requests;},get cleared(){return cleared;},get watch(){return watchCallbacks;},time:ms=>time+=ms,permission:p=>permission=p,visible:v=>visible=v};
}
test("GPS starts continuous high-accuracy watch directly on click, before a promise or component load",async()=>{
 const f=fixture();const engine=f.start();engine.begin();
 assert.equal(f.watches,1);assert.equal(f.requests,0);
 const observer=[];const unsubscribe=engine.subscribe((...args)=>observer.push(args));
 await engine.refresh();assert.equal(f.watches,1);assert.equal(f.requests,1);
 f.watch.ok(f.fix(20));assert.deepEqual(observer.at(-1),["uncertain",20]);
 // A pending one-shot request never blocks the more precise watch result.
 f.time(1000);f.watch.ok(f.fix());assert.deepEqual(observer.at(-1),["ready",4]);
 f.geo.once.ok(f.fix(25,100000));assert.deepEqual(observer.at(-1),["ready",4]);
 unsubscribe();engine.dispose();assert.equal(f.cleared,1);
});
test("fresh-position polls use the same two second cadence as measurement",async()=>{
 assert.equal(GPS_PREVIEW_PULSE_MS,2000);
 const f=fixture();const engine=f.start();engine.begin();await engine.refresh();
 f.geo.once.err({code:3});f.time(2000);await engine.refresh();assert.equal(f.requests,2);
 f.geo.once.err({code:2});assert.equal(f.cleared,0);
 f.time(2000);await engine.refresh();assert.equal(f.requests,3);
 f.geo.once.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);
 engine.dispose();
});
test("Android location switch off then on recovers without focus or visibility events",async()=>{
 const f=fixture("denied");const engine=f.start();engine.begin();f.watch.err({code:1});
 await engine.refresh();assert.deepEqual(f.changes.at(-1),["permission",null]);assert.equal(f.watches,1);
 for(let i=0;i<5;i++){f.time(2000);await engine.refresh();}
 assert.equal(f.requests,0);assert.equal(f.watches,1);
 f.permission("granted");f.time(2000);await engine.refresh();assert.equal(f.watches,2);
 f.watch.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);
 engine.dispose();
});
test("Chrome reports granted but watch ends with permission error: retry after cooldown",async()=>{
 const f=fixture();const engine=f.start();await engine.refresh();assert.equal(f.watches,1);
 f.watch.err({code:1});assert.deepEqual(f.changes.at(-1),["permission",null]);
 f.time(2000);await engine.refresh();assert.equal(f.watches,1);
 f.time(4000);await engine.refresh();assert.equal(f.watches,2);
 f.watch.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);engine.dispose();
});
test("do not repeatedly prompt when site permission remains prompt or denied",async()=>{
 const f=fixture("prompt");const engine=f.start();engine.begin();f.watch.err({code:1});await engine.refresh();
 for(let i=0;i<30;i++){f.time(2000);await engine.refresh();}
 assert.equal(f.requests,0);assert.equal(f.watches,1);
 f.permission("granted");await engine.refresh();assert.equal(f.watches,2);
 engine.dispose();
});
test("closing or hiding card clears watch, ignores stale updates and resumes fresh",async()=>{
 const f=fixture();const engine=f.start();await engine.refresh();const old=f.watch;
 f.visible(false);engine.suspend();
 const before=f.changes.length;old.ok(f.fix());assert.equal(f.changes.length,before);
 await engine.refresh();assert.equal(f.watches,1);
 f.visible(true);await engine.refresh();assert.equal(f.watches,2);
 engine.dispose();f.watch.ok(f.fix());assert.notDeepEqual(f.changes.at(-1),["ready",4]);
});
test("unavailable GPS retries even when Permissions API is unavailable",async()=>{
 const f=fixture(undefined);f.permission(undefined);const engine=f.start();
 await engine.refresh();f.watch.err({code:2});
 f.time(6000);await engine.refresh();assert.equal(f.watches,2);
 f.watch.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);engine.dispose();
});
test("only two recent warm fixes are available, and a fresh third fix is still required to start",async()=>{
 const f=fixture(),engine=f.start();engine.begin();
 for(let i=0;i<4;i++){f.watch.ok(f.fix());f.time(1000);}
 const warm=engine.recent();assert.equal(warm.length,2);
 const filter=new GpsTrackFilter();
 const toFix=p=>({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,timestamp:p.timestamp,altitude:null,speed:0});
 for(const p of warm)assert.equal(filter.observe(toFix(p)).kind,"waiting");
 assert.equal(filter.observe(toFix(f.fix())).kind,"anchor");
 f.time(7000);assert.equal(engine.recent().length,0);
 engine.dispose();
});
test("permission snapshot does not cancel the user's initial system location request",async()=>{
 const f=fixture("denied");const engine=f.start();engine.begin();
 await engine.refresh();assert.equal(f.watches,1);assert.equal(f.cleared,0);
 f.permission("granted");await engine.refresh();assert.equal(f.watches,2);
 f.watch.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);engine.dispose();
});
