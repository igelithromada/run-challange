const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const ts=require("typescript");
const root=path.join(__dirname,"..");
const cache=new Map();
function load(file){
 const filename=path.resolve(root,file);if(cache.has(filename))return cache.get(filename);
 const out={exports:{}};cache.set(filename,out.exports);
 const code=ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 new Function("require","module","exports",code)(name=>name.startsWith(".")?load(path.resolve(path.dirname(filename),name+".ts")):require(name),out,out.exports);
 cache.set(filename,out.exports);return out.exports;
}
const {appendTrackPoint,hasTrack,readTrack,trackLines,trackPreview,MAX_TRACK_POINTS}=load("app/lib/activityTrack.ts");
const {recordedRouteSamples}=load("app/lib/recordedRouteProfile.ts");
const {routePointAtDistance}=load("app/lib/routeProfile.ts");
test("recorded GPS track preserves measured distance and disconnects interrupted segments",()=>{
 let p=[];
 p=appendTrackPoint(p,49.84,18.1,200,0);
 p=appendTrackPoint(p,49.8401,18.1,202,11);
 p=appendTrackPoint(p,49.85,18.1,null,11,true);
 p=appendTrackPoint(p,49.8501,18.1,230,22);
 assert.equal(trackLines(p).length,2);
 assert.equal(hasTrack(p),true);
 assert.deepEqual(readTrack(JSON.parse(JSON.stringify(p))),p);
 assert.equal(recordedRouteSamples(p).at(-1).distanceKm,.022);
 assert.equal(recordedRouteSamples(p)[2].elevation,null);
 assert.equal((trackPreview(p).match(/M/g)||[]).length,2);
});
test("reject malformed points and cap long recordings",()=>{
 assert.equal(readTrack([[9000001,0,null,0,0]]),null);
 assert.equal(readTrack([[49,18,null,5,0],[49,18,null,0,0]]),null);
 assert.equal(readTrack(Array(MAX_TRACK_POINTS+1).fill([0,0,null,0,0])),null);
 let p=[];
 for(let i=0;i<10000;i++)p=appendTrackPoint(p,49+i*.00001,18,null,i*10);
 assert(p.length<=MAX_TRACK_POINTS);
 assert.equal(p[0][3],0);
 assert.equal(p.at(-1)[3],99990);
 assert(trackPreview(p).length<1000);
 assert(Buffer.byteLength(JSON.stringify(p))<150000);
});
test("unknown altitude is never fabricated; the chart does not interpolate over a break",()=>{
 const samples=recordedRouteSamples([[0,0,null,0,0],[0,1,null,10,0],[1000,1,1000,10,1],[1000,2,1000,20,1]]);
 assert.equal(samples[0].elevation,null);
 assert.equal(samples[2].gainMeters,0);
 assert.equal(samples[3].gainMeters,0);
 const point=routePointAtDistance(samples,.009);
 assert(point.coordinate[1]<.01);
});
test("Firestore stores tracks separately and uses authenticated, no-store route reads",()=>{
 const create=fs.readFileSync(path.join(root,"app/api/runs/create/route.ts"),"utf8");
 const route=fs.readFileSync(path.join(root,"app/api/runs/track/route.ts"),"utf8");
 assert.match(create,/tx\.create\(ref\.collection\("track"\)\.doc\("gps"\)/);
 assert.match(create,/JSON\.stringify\(recordedTrack\)/);
 assert.match(route,/requireUser\(request\)/);
 assert.match(route,/private, no-store/);
 assert.match(route,/decoded\.uid/);
});
