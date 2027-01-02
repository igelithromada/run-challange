const ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(require('node:fs').readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {normalizeGpxElevations,routeSamples,profileDisplay,routePointAtDistance}=require('../app/lib/routeProfile.ts');
const fs=require('node:fs');
const {analyzeGpx}=require('../app/lib/gpx.ts');
const coordinates=n=>Array.from({length:n},(_,i)=>[18.09+i*.0001,49.835]);

test('missing zero runs at both ends of a hilly GPX never produce fake ascent or elevation',()=>{
 const points=coordinates(8),raw=[0,0,268,310,369,268,0,0];
 const heights=normalizeGpxElevations(points,raw);
 assert.deepEqual(heights,[null,null,268,310,369,268,null,null]);
 const samples=routeSamples(points,heights);
 assert.equal(samples.at(-1).gainMeters,101);
 assert.equal(samples[0].elevation,null);
 assert.equal(samples.at(-1).elevation,null);
 assert.equal(routePointAtDistance(samples,samples[1].distanceKm/2).elevation,null);
 assert.equal(routePointAtDistance(samples,samples[2].distanceKm).elevation,268);
});

test('legitimate sea level, below sea level, and sparse points are not blanket filtered',()=>{
 const points=coordinates(6);
 assert.deepEqual(normalizeGpxElevations(points,[2,0,0,-1,-5,2]),[2,0,0,-1,-5,2]);
 assert.deepEqual(normalizeGpxElevations(points,[0,0,0,0,0,0]),[0,0,0,0,0,0]);
 assert.deepEqual(normalizeGpxElevations([[18,49],[18.1,49]],[0,300]),[0,300]);
 assert.deepEqual(normalizeGpxElevations(points,[300,300,0,0,305,305]),[300,300,null,null,305,305]);
});

test('profile downsampling preserves gaps and their neighbours, plus peaks and dips',()=>{
 const points=coordinates(1500), heights=points.map((_,i)=>i>=400&&i<=420||i<8||i>1490?null:i===800?369:i===1100?268:300);
 const samples=routeSamples(points,heights),display=profileDisplay(samples,60);
 assert.ok(display.length<samples.length);
 for(const i of [0,7,8,399,400,420,421,800,1100,1490,1491,1499])assert.ok(display.includes(samples[i]),String(i));
});

test('shared GPX parser treats blank ele as missing and communicates partial heights',()=>{
 const result=analyzeGpx('<gpx><trk><trkseg><trkpt lat="49" lon="18"><ele>300</ele></trkpt><trkpt lat="49" lon="18.001"><ele> </ele></trkpt><trkpt lat="49" lon="18.002"><ele>310</ele></trkpt></trkseg></trk></gpx>');
 assert.ok(result);
 assert.deepEqual(result.segments[0].elevations,[300,null,310]);
 assert.equal(result.summary.partialElevation,true);
 assert.equal(result.summary.elevationGain,0);
 assert.match(fs.readFileSync('app/components/RouteMap.tsx','utf8'),/Část výškových údajů chybí/);
});
