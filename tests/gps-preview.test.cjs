const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const source=fs.readFileSync(path.join(__dirname,"../app/lib/gpsPreview.ts"),"utf8");
const mod={exports:{}};
new Function("module","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {createGpsPreview,requestGpsPreview}=mod.exports;
function fixture(permission="granted"){
 let time=100000,visible=true,requests=0,watches=0,cleared=0,watchCallbacks;
 const changes=[];
 const fix=()=>({timestamp:time,coords:{accuracy:4}});
 const geo={
  getCurrentPosition(ok,err,options){requests++;assert.equal(options.enableHighAccuracy,true);this.once={ok,err};},
  watchPosition(ok,err,options){watches++;assert.equal(options.enableHighAccuracy,true);watchCallbacks={ok,err};return watches;},
  clearWatch(){cleared++;}
 };
 const start=(initialProbe)=>createGpsPreview({geo,initialProbe,queryPermission:async()=>permission,isVisible:()=>visible,onStatus:(...args)=>changes.push(args),goodAccuracy:10,now:()=>time});
 return {geo,start,fix,changes,get watches(){return watches;},get requests(){return requests;},get cleared(){return cleared;},get watch(){return watchCallbacks;},time:ms=>time+=ms,permission:p=>permission=p,visible:v=>visible=v};
}
test("confirmation starts the actual high-accuracy browser request immediately",async()=>{
 const f=fixture();const initial=requestGpsPreview(f.geo);
 assert.equal(f.requests,1);
 const engine=f.start(initial);
 const pending=engine.refresh();
 assert.equal(f.watches,0);
 f.geo.once.ok(f.fix());await pending;
 assert.equal(f.watches,1);
 assert.deepEqual(f.changes.at(-1),["ready",4]);
 engine.dispose();
});
test("Android location switch off then on recovers without focus or visibility events",async()=>{
 const f=fixture("denied");
 const initial=requestGpsPreview(f.geo);f.geo.once.err({code:1});
 const engine=f.start(initial);
 await engine.refresh();assert.deepEqual(f.changes.at(-1),["permission",null]);assert.equal(f.watches,0);
 for(let i=0;i<5;i++){f.time(2000);await engine.refresh();}
 assert.equal(f.requests,1);assert.equal(f.watches,0);
 f.permission("granted");f.time(2000);await engine.refresh();
 assert.equal(f.watches,1);
 f.watch.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);
 engine.dispose();assert.equal(f.cleared,1);
});
test("Chrome reports granted but watch ends with permission error: retry after cooldown",async()=>{
 const f=fixture();const engine=f.start();
 await engine.refresh();assert.equal(f.watches,1);
 f.watch.err({code:1});
 assert.deepEqual(f.changes.at(-1),["permission",null]);assert.equal(f.cleared,1);
 f.time(2000);await engine.refresh();assert.equal(f.watches,1);
 f.time(4000);await engine.refresh();assert.equal(f.watches,2);
 f.watch.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);
 engine.dispose();
});
test("no repeated geolocation prompts when site permission remains prompt or denied",async()=>{
 const f=fixture("prompt");const initial=requestGpsPreview(f.geo);f.geo.once.err({code:1});
 const engine=f.start(initial);await engine.refresh();
 for(let i=0;i<30;i++){f.time(2000);await engine.refresh();}
 assert.equal(f.requests,1);assert.equal(f.watches,0);
 f.permission("granted");await engine.refresh();assert.equal(f.watches,1);
 engine.dispose();
});
test("closing or hiding the card clears watch, ignores stale updates and resumes fresh",async()=>{
 const f=fixture();const engine=f.start();
 await engine.refresh();const old=f.watch;
 f.visible(false);engine.suspend();
 const before=f.changes.length;old.ok(f.fix());assert.equal(f.changes.length,before);
 await engine.refresh();assert.equal(f.watches,1);
 f.visible(true);await engine.refresh();assert.equal(f.watches,2);
 engine.dispose();f.watch.ok(f.fix());assert.notDeepEqual(f.changes.at(-1),["ready",4]);
});
test("unavailable GPS retries even when Permissions API is unavailable",async()=>{
 const f=fixture(undefined);f.permission(undefined);
 const engine=f.start();await engine.refresh();f.watch.err({code:2});
 f.time(6000);await engine.refresh();assert.equal(f.watches,2);
 f.watch.ok(f.fix());assert.deepEqual(f.changes.at(-1),["ready",4]);
 engine.dispose();
});
