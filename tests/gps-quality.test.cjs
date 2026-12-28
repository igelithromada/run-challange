const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const source=fs.readFileSync(path.join(__dirname,"../app/lib/gpsTrackFilter.ts"),"utf8");
const mod={exports:{}};
new Function("module","exports",ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {GpsTrackFilter}=mod.exports;
const point=(x,sec,accuracy=4,speed=null)=>({lat:49.8+x/111194.9266,lon:18.1,timestamp:100000+sec*1000,accuracy,altitude:null,speed});
const fix=(f,x,t,accuracy=4,speed=null)=>f.observe(point(x,t,accuracy,speed));
function ready(f){assert.equal(fix(f,0,0).kind,"waiting");assert.equal(fix(f,0,1).kind,"waiting");assert.equal(fix(f,0,2).kind,"anchor");}
test("initial 20m uncertainty followed by a precise stationary fix does not add distance",()=>{
 const f=new GpsTrackFilter();
 assert.equal(fix(f,25,0,20,0).kind,"waiting");
 assert.equal(fix(f,15,1,16,0).kind,"waiting");
 assert.equal(fix(f,9,2,10,0).kind,"waiting");
 assert.equal(fix(f,5,3,8,0).kind,"waiting");
 assert.equal(fix(f,2,4,8,0).kind,"anchor");
 assert.equal(fix(f,0,5,4,0).kind,"refine");
 for(let i=6;i<40;i++)assert.equal(fix(f,[0,3,-2,2,-3][i%5],i,4,0).meters,0);
});
test("wait for three fresh fixes; allow 15m after 20s; reject stale and poor values",()=>{
 const f=new GpsTrackFilter();
 for(let i=0;i<20;i++)assert.equal(fix(f,0,i,14).kind,"waiting");
 assert.equal(fix(f,0,20,14).kind,"waiting");
 assert.equal(fix(f,0,21,14).kind,"waiting");
 assert.equal(fix(f,0,21,14).kind,"ignored");
 assert.equal(fix(f,0,22,14).kind,"anchor");
 assert.equal(fix(f,40,23,30).kind,"poor");
});
test("stationary including >30 seconds never creates a GPS gap; isolated jump is not measured",()=>{
 const f=new GpsTrackFilter();ready(f);
 for(let i=3;i<60;i++)assert.deepEqual(fix(f,(i%3)-1,i),{kind:"hold",meters:0,gap:false});
 assert.equal(fix(f,20,60).meters,0);
 assert.equal(fix(f,0,61).meters,0);
 assert.equal(fix(f,20,61).kind,"ignored");
});
test("walking and running keep cumulative real movement with bounded sampling delay",()=>{
 for(const speed of [1.2,3]){
  const f=new GpsTrackFilter();ready(f);let total=0;
  for(let i=3;i<=102;i++)total+=fix(f,(i-2)*speed,i,4,speed).meters;
  assert(total>=100*speed-9&&total<=100*speed+1,`speed ${speed} total ${total}`);
 }
});
test("GPS loss never bridges two distant fixes",()=>{
 const f=new GpsTrackFilter();ready(f);
 const a=fix(f,100,20,4);
 assert.equal(a.gap,true); assert.equal(a.meters,0);
 assert.equal(fix(f,100,21).kind,"waiting");
 assert.equal(fix(f,100,22).kind,"anchor");
 assert.equal(fix(f,100,23).meters,0);
});
