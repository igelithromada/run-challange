const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),ts=require('typescript');
const cache=new Map();
function load(filename){
  if(cache.has(filename))return cache.get(filename).exports;
  const mod={exports:{}};cache.set(filename,mod);
  const js=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function('module','exports','require',js)(mod,mod.exports,dep=>load(path.resolve(path.dirname(filename),dep+'.ts')));
  return mod.exports;
}
const app=path.join(__dirname,'../app');
const {buildTrackOverview,encodeTrackOverview,readTrackOverview,trackMapPreview}=load(path.join(app,'lib/activityTrackOverview.ts'));
const {recordedRouteSamples}=load(path.join(app,'lib/recordedRouteProfile.ts'));
const source=name=>fs.readFileSync(path.join(app,name),'utf8');

test('bounded overview preserves actual full-track ascent, extrema and endpoints',()=>{
  const points=Array.from({length:3000},(_,i)=>[4984000+i,1810000+Math.round(600*Math.sin(i/90)),3200+Math.round(430*Math.sin(i/70)),6*i,Math.floor(i/1000)]);
  const json=encodeTrackOverview(points);
  assert.ok(json.length<6000,json.length+' characters');
  const overview=readTrackOverview(json);
  assert.ok(overview);
  assert.ok(overview.points.length<=80);
  assert.ok(overview.elevation.profile.length<=72);
  assert.deepEqual(overview.points[0],points[0]);assert.deepEqual(overview.points.at(-1),points.at(-1));
  const samples=recordedRouteSamples(points),heights=samples.map(p=>p.elevation);
  assert.equal(overview.elevation.gain,Math.round(samples.at(-1).gainMeters));
  assert.equal(overview.elevation.min,Math.round(Math.min(...heights)));
  assert.equal(overview.elevation.max,Math.round(Math.max(...heights)));
  assert.equal((trackMapPreview(overview.points).path.match(/M/g)||[]).length,3);
  assert.equal(new Set(overview.elevation.profile.map(p=>p[2])).size,3);
});
test('map fits short and long routes and wraps international date line with bounded tile requests',()=>{
  for(const points of [
    [[4984000,1810000,null,0,0],[4984003,1810002,null,4,0]],
    [[4984000,1810000,null,0,0],[5004000,1830000,null,31000,0]],
    [[100000,17999900,null,0,0],[100000,-17999900,null,220,0]]
  ]) {
    for(const [w,h] of [[440,180],[240,150]]) {
      const map=trackMapPreview(points,w,h);
      assert.ok(map.tiles.length>0&&map.tiles.length<=(w===440?6:4));
      for(const p of [map.start,map.end])assert.ok(p.x>=0&&p.x<=w&&p.y>=0&&p.y<=h);
      assert.ok(map.tiles.every(t=>t.x>=0&&t.x<2**t.z&&t.y>=0&&t.y<2**t.z&&t.z<=19));
      assert.ok(!map.path.includes('NaN'));
    }
  }
});
test('missing GPS elevations do not invent a profile; preserve discontinuities',()=>{
  const points=[[4984000,1810000,null,0,0],[4984005,1810000,null,6,0]];
  assert.equal(buildTrackOverview(points).elevation,null);
  assert.equal(readTrackOverview(encodeTrackOverview(points)).elevation,null);
  assert.equal(buildTrackOverview([points[0]]),null);
  const joined=Array.from({length:8},(_,i)=>[4984000+i*5,1810000,i===3?null:3200+i*40,i*6,i>=6?1:0]);
  const profile=buildTrackOverview(joined).elevation.profile;
  assert.ok(profile.some(p=>p[1]===null));
  assert.notEqual(profile[2][2],profile[4][2]);assert.notEqual(profile[5][2],profile[6][2]);
  assert.equal(readTrackOverview('{'),null);
  const broken=buildTrackOverview(joined);broken.elevation.profile[0][0]=-1;
  assert.equal(readTrackOverview(JSON.stringify(broken)),null);
});
test('only editing measured values hides summary; description, date, photo controls are always visible',()=>{
 const form=source('components/RunForm.tsx');
 assert.match(form,/!showMeasuredValues&&<ActivityMeasurementMetrics/);
 assert.match(form,/\(!measured \|\| showMeasuredValues\) && <>/);
});
test('share summaries with runs, remove them with track and defer legacy detail fetching',()=>{
 const form=source('components/RunForm.tsx');
 assert.match(form,/!measured \|\| showMeasuredValues/);
 const conditional=form.slice(form.indexOf('{(!measured || showMeasuredValues)'),form.indexOf('{measured&&hasTrack(track)'));
 for(const label of ['label="Popis"','<DateTimeField','Přidat fotografie']) {
   assert.ok(!conditional.includes(label));assert.ok(form.indexOf(label)>form.indexOf('{measured&&hasTrack(track)'));
 }
 assert.match(form,/points=\{track\} compact/);
 assert.match(source('api/runs/create/route.ts'),/recordedTrack\?encodeTrackOverview\(recordedTrack\)/);
 assert.match(source('api/runs/create/route.ts'),/routePreview\?\{routePreview,routeOverview\}/);
 assert.match(source('api/runs/track/route.ts'),/routeOverview:FieldValue.delete\(\)/);
 const attachment=source('components/TrackAttachment.tsx');
 assert.match(attachment,/IntersectionObserver/);
 assert.match(attachment,/open\|\|\(!storedOverview&&near\)/);
 assert.equal((attachment.match(/loadTrack\(runId,ctrl\.signal\)/g)||[]).length,1);
 assert.match(source('components/ActivityCard.tsx'),/overviewJson=\{run.routeOverview\}/);
 assert.match(source('components/TrackOverviewPreview.tsx'),/tile.openstreetmap.org/);
});

test('map tiles and route use one proportion-preserving coordinate system',()=>{
 const preview=source('components/TrackOverviewPreview.tsx');
 assert.match(preview,/<svg viewBox=\{[^\n]+preserveAspectRatio="xMidYMid meet" className="activity-track-map-line"/);
 assert.match(preview,/<image key=.*\n\s*href=.*\n\s*x=\{tile.left\} y=\{tile.top\} width=\{256\} height=\{256\}/);
 assert.doesNotMatch(preview,/object-fit|height:256\/height/);
 for(const point of ["start","end"])for(const axis of ["x","y"])assert.ok(preview.includes("map."+point+"."+axis+".toFixed(1)"));
});
test('completed entry keeps both actions outside scrollable details and explains route sharing',()=>{
 const form=source('components/RunForm.tsx'),css=source('activity-track.css');
 const content=form.indexOf('<div className="activity-entry-content">');
 const footer=form.indexOf('<div className="activity-entry-footer">');
 assert.ok(content>=0&&footer>content);
 for(const label of ['label="Popis"','<DateTimeField','Přidat fotografie','Sdílet trasu'])assert.ok(form.indexOf(label,content)<footer&&form.indexOf(label,content)>content);
 assert.match(form.slice(footer),/Zahodit[\s\S]*Uložit aktivitu/);
 assert.match(form,/if\(await requestConfirmation\(message,"Zahodit záznam",true/);
 assert.match(form,/!measured&&onTypeChange/);
 assert.match(form,/role="switch" aria-label="Sdílet trasu"/);
 assert.match(css,/\.activity-entry-content\s*\{[^}]+overflow-y:auto/);
 assert.match(css,/\.activity-entry-footer\s*\{[^}]+flex:none/);
});

