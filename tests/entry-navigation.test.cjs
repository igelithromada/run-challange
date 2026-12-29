const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const read=name=>fs.readFileSync(name,'utf8');
const mod={exports:{}};
new Function('module','exports',ts.transpileModule(read('app/lib/entryNavigation.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {isPublicPath,safeAppDestination,loginHref,legacyEntryDestination}=mod.exports;
test('public entry is separate from all private application screens',()=>{
 for(const path of ['/','/login','/android','/privacy','/terms','/delete-account'])assert.equal(isPublicPath(path),true,path);
 for(const path of ['/app','/about','/admin','/settings','/profile','/chat','/myruns','/teams/a','/challenges/a','/user/a'])assert.equal(isPublicPath(path),false,path);
 const landing=read('app/page.tsx'),shell=read('app/ClientLayout.tsx'),dashboard=read('app/app/page.tsx');
 assert.match(landing,/href="\/login"/);
 assert.match(landing,/href="\/login\?register=1"/);
 assert.doesNotMatch(landing,/useSharedFirestoreQuery|<Navbar|<RunForm/);
 assert.match(shell,/if \(pathname === "\/"\) return <>\{children\}<\/>/);
 assert.match(shell,/protectedPage && \(!authReady \|\| !chatUid\)/);
 assert.ok(shell.indexOf('protectedPage && (!authReady || !chatUid)')<shell.indexOf('<ChatAvailability.Provider'));
 assert.match(dashboard,/<RunForm/);
});
test('deep links and return URLs stay internal and route to the new home',()=>{
 for(const value of [null,'','/','//evil.test','https://evil.test','javascript:alert(1)','/\\evil.test','/%2f%2fevil.test','/login','/api/runs/create','/app/../../login'])assert.equal(safeAppDestination(value),'/app',String(value));
 assert.equal(safeAppDestination('/#run-abc'),'/app#run-abc');
 assert.equal(safeAppDestination('/app#run-abc'),'/app#run-abc');
 assert.equal(safeAppDestination('/teams/a?tab=x#section'),'/teams/a?tab=x#section');
 assert.equal(loginHref('/app'),'/login');
 assert.equal(new URL(loginHref('/app#run-abc'),'https://test.invalid').searchParams.get('next'),'/app#run-abc');
});
test('older shortcuts, native APK and old activity links still enter the app',()=>{
 assert.equal(legacyEntryDestination('','',false),null);
 assert.equal(legacyEntryDestination('?x=1','#run-abc',false),'/app?x=1#run-abc');
 assert.equal(legacyEntryDestination('','',true),'/app');
 const manifest=read('app/manifest.ts');
 assert.match(manifest,/id: "\/"/); // retain installed identity
 assert.match(manifest,/start_url: "\/app"/);
 assert.match(manifest,/scope: "\/"/);
 assert.match(read('public/sw.js'),/\["\/", "\/app"\]/);
});

test('public preview reuses real display components but never reads member data',()=>{
 const preview=read('app/components/LandingAppPreview.tsx'),landing=read('app/page.tsx');
 assert.match(landing,/<LandingAppPreview\/>/);
 for(const component of ['RecordCardHeading','ActivityCardStats','ProgressChart','ChallengeSummaryCard','ActivityTypeIcon','ActivityGpsStatus','ActivityMeasurementMetrics','TrackOverviewPreview'])assert.match(preview,new RegExp('<'+component+'\\b'));
 assert.match(preview,/inert aria-hidden="true"/);
 assert.match(preview,/Ukázkový člen/);
 assert.match(preview,/referenceDate="2026-12-27"/);
 assert.doesNotMatch(preview,/firebase\/|\.\.\/lib\/services|useSharedFirestoreQuery|fetch\(|auth\.currentUser|<Navbar\b|<RunForm\b/);
 assert.match(read('app/components/LegacyEntryBridge.tsx'),/applyAppearance\(DEFAULT_APPEARANCE,false\)/);
});

test('public introduction has one registration and login, shared feature rules and an accessible auto-slider',()=>{
 const landing=read('app/page.tsx'),preview=read('app/components/LandingAppPreview.tsx'),css=read('app/landing.css');
 assert.equal((landing.match(/href="\/login"/g)||[]).length,1);
 assert.equal((landing.match(/href="\/login\?register=1"/g)||[]).length,1);
 assert.match(landing,/<RecordMetrics layout="summary" className="landing-features" ruled>/);
 assert.match(preview,/screens\.map\(\(screen,index\)/);
 assert.match(preview,/scrollTo\(\{left,behavior:/);
 assert.match(preview,/prefers-reduced-motion: reduce/);
 assert.match(preview,/Pozastavit automatické posouvání/);
 assert.match(preview,/document\.hidden/);
 assert.match(css,/scroll-snap-type:x mandatory/);
 assert.match(css,/\.landing-demo-app > \.site-navbar \+ \.container \{[^}]*padding:4px 10px 12px!important/);
});

test('showcase has five representative screens, two challenges and independent sample weather/GPS',()=>{
 const preview=read('app/components/LandingAppPreview.tsx'),weather=read('app/components/WeatherCardDisplay.tsx'),liveWeather=read('app/components/WeatherCard.tsx');
 const css=read('app/landing.css'),appearance=read('app/appearance.css');
 for(const id of ['records','gps','progress','challenges','weather'])assert.match(preview,new RegExp('id:"'+id+'"'));
 assert.match(preview,/PREVIEW_INTERVAL_MS=3500/);
 assert.match(preview,/<TrackOverviewPreview[^>]*live\//);
 assert.equal((preview.match(/<ChallengeSummaryCard /g)||[]).length,2);
 assert.match(preview,/renderWeatherCard\(\{weather:exampleWeather,now:weatherNow,sample:true\}\)/);
 assert.match(liveWeather,/return renderWeatherCard\(/);
 assert.doesNotMatch(weather,/firebase|navigator\.geolocation|fetchVillageWeather|fetch\(/);
 assert.doesNotMatch(preview,/navigator\.geolocation|<ActivityRecorder\b/);
 assert.match(preview,/data-preview-period="odpoledne"/);
 assert.match(appearance,/html\[data-auto-period="odpoledne"\], \.landing-demo-app\[data-preview-period="odpoledne"\]/);
 assert.match(css,/\.landing-brand \{[^}]*justify-self:center/);
 assert.match(css,/\.landing-hero h1 em \{[^}]*color:inherit/);
});
