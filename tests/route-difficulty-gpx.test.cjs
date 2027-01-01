const ts=require('typescript');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(require('node:fs').readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {analyzeGpx,gpxRouteSamples,gpxWarnings}=require('../app/lib/gpx.ts');
const {estimateRouteDifficulty,resolveRouteDifficulty}=require('../app/lib/routeDifficulty.ts');
const {loadGpxRoute}=require('../app/lib/gpxRouteCache.ts');
const pt=(lat,lon,height)=>`<trkpt lat="${lat}" lon="${lon}"><ele>${height}</ele></trkpt>`;
const gpx='<gpx><trk><trkseg>'+pt(49,18,0)+pt(49,18.001,300)+pt(49,18.002,320)+'</trkseg><trkseg>'+pt(50,19,250)+pt(50,19.001,260)+'</trkseg></trk></gpx>';
test('GPX segments, missing heights, laps and malformed files',()=>{
 const a=analyzeGpx(gpx);
 assert.equal(a.segments.length,2);
 assert.ok(a.summary.distanceKm<0.24);
 assert.equal(a.summary.elevationGain,30);
 assert.equal(a.summary.minElevation,250);
 assert.equal(a.summary.partialElevation,true);
 assert.equal(a.summary.missingElevations,1);
 assert.ok(gpxWarnings(a.summary).length);
 const samples=gpxRouteSamples(a.segments,2);
 assert.equal(samples.at(-1).gainMeters,60);
 assert.ok(Math.abs(samples.at(-1).distanceKm-2*a.summary.distanceKm)<1e-8);
 assert.equal(new Set(samples.map(s=>s.segment)).size,4);
 assert.equal(analyzeGpx(gpx.replace('</trk>','</bad>')),null);
 assert.equal(analyzeGpx('<!DOCTYPE gpx>'+gpx),null);
 assert.equal(analyzeGpx(gpx.replace('lat="49"','lat="999"')).summary.invalidCoordinates,1);
});
test('route difficulty uses distance and ascent, manual override and incomplete data',()=>{
 assert.equal(estimateRouteDifficulty(4,120),'easy');
 assert.equal(estimateRouteDifficulty(6.294,142),'moderate');
 assert.equal(estimateRouteDifficulty(3,400),'hard');
 assert.equal(estimateRouteDifficulty(16,0),'hard');
 assert.equal(estimateRouteDifficulty(0,0),null);
 assert.deepEqual(resolveRouteDifficulty('easy',18,500),{level:'easy',approximate:false,manual:true});
 assert.equal(resolveRouteDifficulty('auto',4,null).approximate,true);
});
test('shared GPX requests deduplicate and failed requests may be repeated',async()=>{
 const original=global.fetch;let calls=0;
 global.fetch=async()=>{calls++;return new Response(gpx)};
 try {
  const [a,b]=await Promise.all([loadGpxRoute('same'),loadGpxRoute('same')]);
  assert.equal(a,b);assert.equal(calls,1);
  global.fetch=async()=>{calls++;return new Response('',{status:503})};
  await assert.rejects(loadGpxRoute('retry'));
  global.fetch=async()=>{calls++;return new Response(gpx)};
  assert.ok(await loadGpxRoute('retry'));assert.equal(calls,3);
 }finally{global.fetch=original;}
});
