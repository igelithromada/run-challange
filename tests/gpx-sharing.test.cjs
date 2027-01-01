const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {gpxFilename,gpxDownloadUrl}=require('../app/lib/gpxSharing.ts');

test('GPX download filenames are safe and the original source is encoded',()=>{
 assert.equal(gpxFilename('Verča / výlet'),'Verca-vylet.gpx');
 assert.equal(gpxFilename('../'),'trasa.gpx');
 const u=new URL(gpxDownloadUrl('https://sarops.info/a?b=1&c=2','Verča'),'https://example.test');
 assert.equal(u.searchParams.get('url'),'https://sarops.info/a?b=1&c=2');
 assert.equal(u.searchParams.get('download'),'Verca.gpx');
});
test('route detail only offers direct GPX handoff through the native APK bridge',()=>{
 const p=fs.readFileSync('app/routes/page.tsx','utf8'),s=fs.readFileSync('app/components/RouteOpenButton.tsx','utf8');
 assert.match(p,/<RouteOpenButton/);
 assert.match(p,/href=\{gpxDownloadUrl\(selectedRoute\.route\.gpxUrl,selectedRoute\.route\.name\)\} download/);
 assert.match(s,/LhotaGpxShare/);
 assert.match(s,/if\(!nativeReady\)return null/);
 assert.match(s,/typeof bridge\?\.postMessage==="function"/);
 assert.match(s,/bridge\.postMessage\(JSON\.stringify\(\{url,name:gpxFilename\(name\)\}\)\)/);
 assert.doesNotMatch(s,/navigator\.share\(|navigator\.canShare\(|new File\(|a\.download|a\.click\(/);
 assert.match(s,/role="status"/);
});
