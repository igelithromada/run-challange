const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const read=name=>fs.readFileSync(name,'utf8');
const mod={exports:{}};
new Function('module','exports',ts.transpileModule(read('app/lib/entryNavigation.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(mod,mod.exports);
const {isPublicPath,safeAppDestination,loginHref,legacyEntryDestination,landingEntryAction}=mod.exports;
test('manual logout selects the public home in a browser and login in an installed app',()=>{
 const {manualLogoutHref}=mod.exports;
 assert.equal(manualLogoutHref(false,false,false),'/');
 assert.equal(manualLogoutHref(true,false,false),'/login');
 assert.equal(manualLogoutHref(false,true,false),'/login');
 assert.equal(manualLogoutHref(false,false,true),'/login');
 // The auth gate, password changes and deep links keep their normal login path.
 assert.equal(loginHref('/profile'),'/login?next=%2Fprofile');
});
test('manual logout intent is already visible to both guards before Firebase notifies them, and only redirects after logout succeeds',async()=>{
 const {pendingManualLogout,performManualLogout}=mod.exports;
 const redirects=[];
 assert.equal(pendingManualLogout(),null);
 for(const source of ['app/ClientLayout.tsx','app/profile/page.tsx'])assert.match(read(source),/if \(!pendingManualLogout\(\)\) router\.replace/);
 // Rejected sign-out must not navigate or leave an intent in the current document.
 await assert.rejects(performManualLogout('/',async()=>{assert.equal(pendingManualLogout(),'/');throw Error('offline');},href=>redirects.push(href)),/offline/);
 assert.equal(pendingManualLogout(),null);
 assert.deepEqual(redirects,[]);
 let complete;
 const result=performManualLogout('/',()=>new Promise(resolve=>{complete=resolve;}),href=>redirects.push(href));
 assert.equal(pendingManualLogout(),'/');assert.deepEqual(redirects,[]);
 await performManualLogout('/login',async()=>{throw Error('double click');},href=>redirects.push(href));
 complete();await result;
 assert.deepEqual(redirects,['/']);
 const profile=read('app/profile/page.tsx');
 assert.match(profile,/performManualLogout\(target, \(\) => signOut\(auth\), href => \{/);
 assert.match(profile,/window\.location\.replace\(href\)/);
 assert.match(profile,/if \(event.persisted\) window\.location\.reload\(\)/);
});
test('public entry is separate from all private application screens',()=>{
 for(const path of ['/','/login','/android','/privacy','/terms','/delete-account','/obnoveni-hesla'])assert.equal(isPublicPath(path),true,path);
 for(const path of ['/app','/about','/admin','/settings','/profile','/chat','/myruns','/teams/a','/challenges/a','/user/a'])assert.equal(isPublicPath(path),false,path);
 const landing=read('app/page.tsx'),shell=read('app/ClientLayout.tsx'),dashboard=read('app/app/page.tsx');
 assert.match(landing,/<LandingSessionProvider>/);
 assert.match(landing,/<LandingEntryLink variant="header"\/>/);
 assert.match(landing,/<LandingEntryLink variant="primary"\/>/);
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
 for(const component of ['RecordCardHeading','ActivityCardStats','ActivityLevelButton','LevelShield','ProgressChart','ChallengeSummaryCard','ActivityTypeIcon','ActivityGpsStatus','ActivityMeasurementMetrics','TrackOverviewPreview'])assert.match(preview,new RegExp('<'+component+'\\b'));
 assert.match(preview,/inert aria-hidden="true"/);
 assert.match(preview,/Ukázkový člen/);
 assert.match(preview,/referenceDate="2026-12-27"/);
 assert.doesNotMatch(preview,/firebase\/|\.\.\/lib\/services|useSharedFirestoreQuery|fetch\(|auth\.currentUser|<Navbar\b|<RunForm\b/);
 assert.match(read('app/components/LegacyEntryBridge.tsx'),/applyAppearance\(DEFAULT_APPEARANCE,false\)/);
});

test('public introduction has primary and closing registration links, shared feature rules and an accessible auto-slider',()=>{
 const landing=read('app/page.tsx'),preview=read('app/components/LandingAppPreview.tsx'),css=read('app/landing.css');
 assert.equal((landing.match(/<LandingEntryLink variant="header"\/>/g)||[]).length,1);
 assert.equal((landing.match(/<LandingEntryLink variant="primary"\/>/g)||[]).length,2);
 assert.match(landing,/<RecordMetrics layout="summary" className="landing-features" ruled>/);
 assert.match(preview,/screens\.map\(\(screen,index\)/);
 assert.match(preview,/scrollTo\(\{left,behavior:/);
 assert.match(preview,/prefers-reduced-motion: reduce/);
 assert.match(preview,/Pozastavit automatické posouvání/);
 assert.match(preview,/document\.hidden/);
 assert.match(css,/scroll-snap-type:none/);
 assert.doesNotMatch(css,/scroll-snap-(?:align|stop):|scroll-snap-type:x/);
 assert.match(css,/\.landing-demo-app > \.site-navbar \+ \.container \{[^}]*padding:4px 10px 12px!important/);
});

test('showcase has five representative screens, two challenges and independent sample weather/GPS',()=>{
 const preview=read('app/components/LandingAppPreview.tsx'),weather=read('app/components/WeatherCardDisplay.tsx'),liveWeather=read('app/components/WeatherCard.tsx');
 const css=read('app/landing.css'),appearance=read('app/appearance.css');
 for(const id of ['records','gps','progress','challenges','weather'])assert.match(preview,new RegExp('id:"'+id+'"'));
 assert.match(preview,/PREVIEW_TRAVERSAL_MS=24000/);
 assert.match(preview,/advancePreviewPhase\(phase.current,/);
 assert.doesNotMatch(preview,/setInterval\(/);
 assert.match(preview,/activityPoints\(exampleRuns,/);
 assert.match(preview,/<ActivityLevelButton score=\{exampleScore\}/);
 assert.match(preview,/requestAnimationFrame\(step\)/);
 assert.match(preview,/<TrackOverviewPreview[^>]*live showProfile\//);
 assert.match(preview,/LANDING_ROUTE_DISTANCE_METERS\/1000/);
 assert.doesNotMatch(preview,/nezamykej displej/);
 assert.equal((preview.match(/<ChallengeSummaryCard /g)||[]).length,2);
 assert.match(preview,/renderWeatherCard\(\{weather:exampleWeather,now:weatherNow,sample:true\}\)/);
 assert.match(liveWeather,/return renderWeatherCard\(/);
 assert.doesNotMatch(weather,/firebase|navigator\.geolocation|fetchVillageWeather|fetch\(/);
 assert.doesNotMatch(preview,/navigator\.geolocation|<ActivityRecorder\b/);
 assert.match(preview,/data-preview-weather="rain"/);
 assert.match(appearance,/html\[data-weather="rain"\], \.landing-demo-app\[data-preview-weather="rain"\]/);
 assert.match(css,/\.landing-preview-track \{[^}]*scroll-snap-type:none/);
 assert.match(css,/\.landing-preview-slide \{display:flex;align-items:stretch/);
 assert.match(css,/\.landing-brand \{[^}]*justify-self:start/);
 assert.match(css,/\.landing-hero h1 em \{[^}]*color:var\(--landing-accent\)/);
});

test('public page prioritizes the two project thoughts before features, keeping responsive rules and a clear closing action',()=>{
 const landing=read('app/page.tsx'),css=read('app/landing.css');
 const shared=read('app/lib/projectStory.ts');
 assert.ok(landing.indexOf('id="projekt"')<landing.indexOf('id="moznosti"'));
 assert.ok(landing.indexOf('id="moznosti"')<landing.indexOf('className="landing-join landing-shell"'));
 assert.match(landing,/className="landing-story-thought">\{PROJECT_PURPOSE_QUOTE\}/);
 assert.match(landing,/className="landing-story-thought">\{PROJECT_IDEA_QUOTE\}/);
 assert.match(shared,/Nejde o to být nejlepší, ale mít radost z pohybu a společných zážitků\./);
 assert.match(shared,/i malá obec může vytvořit něco, co má smysl a spojuje lidi\./);
 assert.match(css,/@media\(min-width:901px\)\{[^}]*grid-template-columns:repeat\(3,minmax\(0,1fr\)\)/);
 assert.match(css,/\.landing-story-thought \{[^}]*color:var\(--landing-ink\)/);
});


test('public landing separates navigation and introduces both community thoughts before the live previews',()=>{
 const landing=read('app/page.tsx'),css=read('app/landing.css');
 const header=landing.slice(landing.indexOf('<header'),landing.indexOf('</header>'));
 assert.match(header,/<LandingEntryLink variant="header"\/>/);
 assert.match(header,/href="#projekt"/);
 assert.match(header,/href="#moznosti"/);
 assert.ok(landing.indexOf('id="landing-heading"')<landing.indexOf('id="projekt"'));
 assert.ok(landing.indexOf('id="projekt"')<landing.indexOf('<LandingAppPreview/>'));
 assert.ok(landing.indexOf('<LandingAppPreview/>')<landing.indexOf('id="moznosti"'));
 assert.match(css,/\.landing-intro \{[^}]*grid-template-columns:minmax/);
 assert.match(css,/@media\(max-width:760px\)\{[\s\S]*?\.landing-intro\{grid-template-columns:1fr/);
});

test('public marketing copy leads with benefits and explains the question and provides a support contact',()=>{
 const landing=read('app/page.tsx'),login=read('app/login/page.tsx'),contact=read('app/lib/registrationContact.ts');
 assert.match(landing,/Společně a zdarma/);
 assert.match(landing,/Funguje přímo v prohlížeči, bez instalace/);
 assert.match(landing,/nezáleží na věku, zkušenostech ani kondici/);
 assert.match(landing,/Plánuj tréninky a plň si vlastní cíle/);
 assert.match(read("app/components/LandingSession.tsx"),/Při registraci tě čeká krátká otázka o naší obci/);
 assert.match(login,/Potřebuješ poradit\? Napiš nám na/);
 assert.doesNotMatch(landing+login,/registrační kód/i);
 assert.match(login,/href=\{REGISTRATION_CONTACT_HREF\}/);
 assert.match(contact,/mailto:\$\{PRIVACY_CONTACT_EMAIL\}/);
 assert.match(landing,/Co ti projekt přinese/);
 assert.match(landing,/Měj přehled o svém pohybu/);
 assert.match(landing,/Hýbej se s ostatními/);
 assert.match(landing,/canonical: `\$\{publicUrl\}\/`/);
 assert.match(landing,/openGraph: \{type:"website", locale:"cs_CZ"/);
 assert.match(landing,/twitter: \{card:"summary_large_image"/);
 assert.match(landing,/lhota-share.jpg.*width:1200, height:630/);
 assert.ok(fs.statSync('public/lhota-share.jpg').size>1000);
});
test('recommended route fixture preserves real length, altitude bounds and an illustrative consistent time',()=>{
 const fixture={exports:{}};
 new Function('module','exports',ts.transpileModule(read('app/lib/landingRouteExample.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(fixture,fixture.exports);
 const {LANDING_ROUTE_DISTANCE_METERS:distance,LANDING_ROUTE_EXAMPLE_SECONDS:seconds,LANDING_ROUTE_OVERVIEW:route}=fixture.exports;
 assert.equal(distance,8872);assert.equal(route.points.at(-1)[3],distance);assert.equal(route.elevation.profile.at(-1)[0],distance);
 assert.equal(route.elevation.gain,176);assert.deepEqual([route.elevation.min,route.elevation.max],[247,307]);
 assert.ok(route.points.length<=80&&route.points.length>10);assert.ok(route.elevation.profile.length>10);
 assert.ok(Math.abs(seconds-distance*.36)<1);
 assert.doesNotMatch(read('app/lib/landingRouteExample.ts'),/gpxUrl|createdBy|Verča|cloudinary|<time>/);
});
test('continuous carousel traverses both directions without pauses or jumps',()=>{
 const m={exports:{}};
 new Function('module','exports',ts.transpileModule(read('app/lib/previewCarousel.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports);
 const {advancePreviewPhase,previewPosition,phaseForPreviewPosition}=m.exports;
 assert.equal(previewPosition(0),0);assert.equal(previewPosition(1),1);assert.equal(previewPosition(2),0);
 let phase=0,previous=0;
 for(let i=1;i<=200;i++){
  phase=advancePreviewPhase(phase,.01);
  const position=previewPosition(phase);
  assert.ok(i<=100?position>previous:position<previous,JSON.stringify({i,position,previous}));
  assert.ok(Math.abs(position-previous)<.016);
  previous=position;
 }
 for(const p of [0,.25,.5,.75,1]) for(const dir of [1,-1]){
   const restored=phaseForPreviewPosition(p,dir);
   assert.ok(Math.abs(previewPosition(restored)-p)<1e-8);
 }
});

test('touch and native horizontal momentum preserve offset without recentering',()=>{
 const preview=read('app/components/LandingAppPreview.tsx');
 assert.match(preview,/onTouchStart=\{\(\)=>\{touching.current=true;beginInteraction\(\);/);
 assert.match(preview,/onTouchEnd=\{event=>\{touching.current=event.touches.length>0/);
 assert.match(preview,/event.pointerType!=="touch"/);
 assert.match(preview,/phaseForPreviewPosition\(row.scrollLeft\/distance,direction.current\)/);
 assert.match(preview,/previewDirectionAfterScroll\(lastScrollLeft.current,offset,direction.current\)/);
 assert.doesNotMatch(preview,/moveTo\(activeRef.current,false\)|MANUAL_RESUME_MS/);
 const m={exports:{}};
 new Function('module','exports',ts.transpileModule(read('app/lib/previewCarousel.ts'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports);
 const {previewCanResume,previewDirectionAfterScroll,phaseForPreviewPosition,previewPosition,advancePreviewPhase}=m.exports;
 assert.equal(previewCanResume(1000,0),true);
 assert.equal(previewCanResume(1100,1000),false);
 assert.equal(previewCanResume(1180,1000),true);
 assert.equal(previewDirectionAfterScroll(460,460,-1),-1);
 assert.equal(previewDirectionAfterScroll(460,760,-1),1);
 assert.equal(previewDirectionAfterScroll(760,460,1),-1);
 for(const dir of [1,-1]){
   const exactPosition=.41, resumed=phaseForPreviewPosition(exactPosition,dir);
   assert.ok(Math.abs(previewPosition(resumed)-exactPosition)<1e-10);
   assert.equal(Math.sign(previewPosition(advancePreviewPhase(resumed,.002))-exactPosition),dir);
 }
});
test('public landing crest retains the original shape and highlights start and finish',()=>{
 const asset=read('public/lhota-brand-landing.svg'),css=read('app/landing.css');
 assert.match(css,/\.app-crest\.route-logo \{[^}]*mask:none;background:none/);
 assert.match(read("app/page.tsx"),/<RouteLogo\/>/);
 assert.match(asset,/cx="185" cy="365" r="20" fill="#17bb85"/);
 assert.match(asset,/cx="330" cy="329" r="20" fill="#ef6578"/);
 assert.match(asset,/fill="white">START<\/text>/);assert.match(asset,/fill="white">CÍL<\/text>/);
});

test('logo traces the original boundary clockwise from the existing start to finish',()=>{
 const asset=read('public/lhota-brand-landing.svg');
 const outline=asset.match(/<path d="(M185 365[^"]+ Z)"/)[1];
 const course=asset.match(/id="clockwise-course" d="([^"]+)"/)[1];
 const pairs=path=>[...path.matchAll(/(-?\d+) (-?\d+)/g)].map(([,x,y])=>x+' '+y);
 const original=pairs(outline),end=original.indexOf('330 329');
 assert.deepEqual(pairs(course),[original[0],...original.slice(end).reverse()]);
 assert.match(course,/^M185 365 L195 333/);
 assert.match(course,/L330 329$/);
 assert.match(asset,/<animateMotion dur="10s" repeatCount="indefinite" calcMode="linear" keyTimes="0;\.04;\.86;1" keyPoints="0;0;1;1"><mpath href="#clockwise-course"/);
 assert.match(asset,/attributeName="stroke-dashoffset" dur="10s" repeatCount="indefinite" calcMode="linear" keyTimes="0;\.04;\.86;1" values="1000;1000;0;0"/);
 assert.match(asset,/@media \(prefers-reduced-motion: reduce\)/);
 assert.match(asset,/class="static-course" href="#clockwise-course"/);
});

test('all branded screens reuse one theme-aware animated crest with unique IDs',()=>{
 const asset=read('public/lhota-brand-landing.svg'),component=read('app/components/RouteLogo.tsx'),css=read('app/landing.css');
 assert.equal(component.match(/id=\{courseId\} d="([^"]+)"/)[1],asset.match(/id="clockwise-course" d="([^"]+)"/)[1]);
 assert.match(component,/useId\(\)/);
 assert.match(component,/id=\{maskId\}/);
 assert.match(component,/<animateMotion dur=\{duration\} repeatCount=\{repeats\}[^>]*><mpath href=\{.*?courseId/);
 assert.match(component,/attributeName="stroke-dashoffset"/);
 assert.match(component,/animation==="once"\?"6s":"10s"/);
 assert.match(component,/animation==="once"\?"1":"indefinite"/);
 assert.match(component,/cx="185" cy="365" r="20" fill="var\(--route-logo-start\)"/);
 assert.match(component,/cx="330" cy="329" r="20" fill="var\(--route-logo-finish\)"/);
 assert.match(component,/fill="currentColor">START<\/text>/);assert.match(component,/fill="currentColor">CÍL<\/text>/);
 assert.match(css,/color:var\(--hierarchy-text,var\(--ui-text,#fff\)\)/);
 assert.match(css,/--route-logo-accent:var\(--hierarchy-accent,#8be2ed\)/);
 assert.match(css,/@media\(prefers-reduced-motion:reduce\)\{\.route-logo .course-animation\{display:none\}/);
 for(const name of ['app/page.tsx','app/login/page.tsx','app/about/page.tsx','app/ClientLayout.tsx','app/components/Sidebar.tsx']){
  assert.match(read(name),/<RouteLogo\b/,name);
  assert.doesNotMatch(read(name),/<span className="app-crest/,name);
 }
 assert.match(read('app/components/Sidebar.tsx'),/<RouteLogo animation="once"\/>/);
 assert.match(read('app/layout.tsx'),/crest-192.png/);
});

test('simultaneous crest instances have isolated SVG references and optional animation',()=>{
 const React=require('react'),{renderToStaticMarkup}=require('react-dom/server');
 const m={exports:{}};
 new Function('module','exports','require',ts.transpileModule(read('app/components/RouteLogo.tsx'),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022}}).outputText)(m,m.exports,require);
 const Logo=m.exports.default;
 const html=renderToStaticMarkup(React.createElement(React.Fragment,null,
  React.createElement(Logo),React.createElement(Logo,{animation:'once'}),React.createElement(Logo,{animation:'static'})));
 const ids=[...html.matchAll(/id="(logo-(?:course|mask)-[^"]+)"/g)].map(x=>x[1]);
 assert.equal(ids.length,6);assert.equal(new Set(ids).size,6);
 const parts=html.split('</svg>').filter(Boolean);
 assert.equal(parts.length,3);
 for(const part of parts){
  const localIds=[...part.matchAll(/id="([^"]+)"/g)].map(x=>x[1]);
  for(const [,ref] of part.matchAll(/(?:href="#|url\(#)([^")]+)/g)) assert.ok(localIds.includes(ref),ref);
 }
 assert.match(parts[0],/dur="10s" repeatCount="indefinite"/);
 assert.match(parts[1],/dur="6s" repeatCount="1"/);
 assert.doesNotMatch(parts[2],/<animate/);
});

test('public account screens use the landing palette without inheriting member themes',()=>{
 const css=read('app/landing.css'),layout=read('app/layout.tsx'),shell=read('app/ClientLayout.tsx'),login=read('app/login/page.tsx'),reset=read('app/components/PasswordResetForm.tsx');
 assert.match(css,/:is\(\.landing-page,\.auth-page,\.entry-auth-gate--public\) \{[^}]*--landing-background:/);
 assert.match(css,/\.auth-page,\.entry-auth-gate--public \{[^}]*--hierarchy-accent:var\(--landing-accent\)[^}]*background:var\(--landing-background\)[^}]*min-height:100dvh/);
 assert.match(css,/\.auth-page \{[^}]*align-items:safe center[^}]*safe-area-inset-bottom/);
 assert.match(css,/html body \.auth-page \.auth-card \{[^}]*background:var\(--overlay-surface\)!important/);
 assert.match(css,/\.auth-page \.privacy-auth-footer \{[^}]*grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
 assert.match(css,/@media\(max-height:740px\) and \(max-width:560px\)/);
 assert.match(layout,/if\(\["\/","\/login","\/obnoveni-hesla"\]\.includes\(location.pathname\)\)return/);
 assert.match(shell,/authPage \? "entry-auth-gate entry-auth-gate--public"/);
 assert.match(shell,/\{!authPage && <WeatherEffects\/>\}/);
 assert.match(login,/className="auth-page"/);
 assert.match(reset,/className="auth-page"/);
 assert.doesNotMatch(login,/style=\{\{position:"relative"\}\}.*name="passwordConfirmation"/);
});

test('public landing retains app accents but uses independent high-contrast copy and unframed caption-free previews',()=>{
 const css=read('app/landing.css'),preview=read('app/components/LandingAppPreview.tsx'),appearance=read('app/appearance.css'),hierarchy=read('app/visual-hierarchy.css');
 assert.match(hierarchy,/--hierarchy-accent:\s*#8be2ed/);
 assert.match(appearance,/--page-color-end:\s*#22264f/);
 assert.match(css,/--landing-accent:#8be2ed/);
 assert.match(css,/--landing-background:linear-gradient\([^;]+#22264f 100%\);/);
 assert.match(css,/\.landing-hero-copy>p \{[^}]*color:var\(--landing-copy\)/);
 assert.match(css,/\.landing-about p\.landing-story-thought \{[^}]*color:var\(--landing-ink\)/);
 assert.match(css,/\.landing-showcase \{[^}]*background:none;border:0;border-radius:0/);
 assert.match(css,/\.landing-showcase\{width:calc\(100% \+ 40px\);margin-inline:-20px/);
 assert.match(css,/\.landing-showcase\{width:calc\(100% \+ 28px\);margin-inline:-14px/);
 assert.doesNotMatch(preview,/<figcaption\b/);
 assert.doesNotMatch(css,/\.landing-preview figcaption/);
 assert.match(preview,/aria-label=\{`Zobrazit \$\{screen.label\}`\}/);
 assert.match(preview,/Pozastavit automatické posouvání/);
});


test('landing actions reflect Firebase restoration, session and sign-out without opening registration for existing members',()=>{
 for(const variant of ['header','primary']){
   assert.deepEqual(landingEntryAction('checking',variant),{href:'/login',label:'Do aplikace'});
   assert.deepEqual(landingEntryAction('signed-in',variant),{href:'/app',label:'Do aplikace'});
 }
 assert.deepEqual(landingEntryAction('signed-out','header'),{href:'/login',label:'Přihlásit se'});
 assert.deepEqual(landingEntryAction('signed-out','primary'),{href:'/login?register=1',label:'Přidat se k nám'});
 const component=read('app/components/LandingSession.tsx'),landing=read('app/page.tsx');
 assert.match(component,/useEffect\(\(\)=>onAuthStateChanged\(auth,user=>/);
 assert.match(component,/setState\(user\?"signed-in":"signed-out"\)/);
 assert.match(component,/useState<LandingAuthState>\("checking"\)/);
 assert.match(component,/state==="signed-out"\?<p className="landing-registration-help"/);
 assert.doesNotMatch(component,/getUserProfile|localStorage|useSharedFirestoreQuery|firebase\/firestore|signOut\(/);
 assert.match(landing,/<LandingRegistrationHint\/>/);
 assert.match(landing,/<LandingSessionProvider>[\s\S]*<\/LandingSessionProvider>/);
});

test('public landing highlights the original crest and proportional village outline while reserving room for account entry',()=>{
 const css=read('app/landing.css'),page=read('app/page.tsx'),logo=read('app/components/RouteLogo.tsx');
 assert.match(css,/\.landing-brand \.app-crest \{width:138px;height:auto;aspect-ratio:584 \/ 446;min-width:100px[^}]*flex:0 1 auto/);
 assert.match(css,/\.landing-brand \.app-crest\{width:clamp\(96px,32vw,136px\);min-width:83px\}/);
 assert.match(css,/\.landing-brand \.app-crest\{width:96px;min-width:76px\}/);
 assert.match(css,/\.landing-brand>span \{flex:none;white-space:nowrap;\}/);
 assert.match(css,/\.landing-nav \{[^}]*flex-shrink:0/);
 assert.match(page,/<RouteLogo\/><span>Dolní Lhota<small>v pohybu<\/small><\/span>/);
 assert.match(logo,/viewBox="0 -12 584 446"/);
});

test('public feature icons follow the member menu and the inert previews show the mobile chat launcher outside GPS forms',()=>{
 const landing=read('app/page.tsx'),preview=read('app/components/LandingAppPreview.tsx'),css=read('app/landing.css'),chat=read('app/chat.css');
 assert.match(landing,/NAVIGATION_ITEMS\.map\(\(\{id,Icon\}\)=>\[id,Icon\]\)/);
 for(const id of ['myrun','progress','teams','routes','weather'])assert.match(landing,new RegExp('icon: menuIcons\\.'+id));
 assert.match(landing,/icon: MessageCircle, title: "Buď v kontaktu"/);
 assert.match(landing,/Sleduj aktuální počasí a předpověď/);
 assert.doesNotMatch(landing,/Motivuj se s ostatními|Zaznamenej si svou trasu|Předem zjisti, jaké bude počasí/);
 assert.match(preview,/screen\.id!=="gps"&&<span className="landing-preview-chat" aria-hidden="true"><MessageCircle size=\{23\}\/>/);
 assert.match(css,/\.landing-demo-app \.landing-preview-chat \{position:absolute;[^}]*width:48px;height:48px/);
 assert.doesNotMatch(css,/\.landing-demo-app:has\([^)]*\.landing-preview-chat[^)]*\)\s*\{[^}]*padding(?:-bottom|-block|-block-end)?\s*:/);
 assert.match(chat,/\.floating-chat,\.landing-preview-chat\{position:fixed/);
 assert.doesNotMatch(preview,/<FloatingChat\b/);
});

test('public editorial typography uses one body size, one supporting size and clear emphasis',()=>{
 const css=read('app/landing.css'),landing=read('app/page.tsx');
 assert.match(css,/--landing-body-size:1rem/);
 assert.match(css,/--landing-small-size:\.875rem/);
 for(const selector of ['.landing-hero-copy>p','.landing-about p','.landing-feature p','.landing-footer-note']){
   const rule=css.split(selector+' {')[1]?.split('}')[0];
   assert.ok(rule?.includes('font-size:var(--landing-body-size)'),selector);
 }
 for(const selector of ['.landing-story h2','.landing-hero-note','.landing-registration-help']){
   const rule=css.split(selector+' {')[1]?.split('}')[0];
   assert.ok(rule?.includes('font-size:var(--landing-small-size)'),selector);
 }
 assert.match(css,/\.landing-about p\.landing-story-thought \{[^}]*font-size:var\(--landing-thought-size\)/);
 assert.match(css,/\.landing-section h2 \{[^}]*font-size:var\(--landing-heading-size\)/);
 assert.match(css,/\.landing-join h2 \{[^}]*font-size:var\(--landing-heading-size\)/);
 assert.doesNotMatch(landing+css,/landing-independent/);
 assert.ok(landing.indexOf('className="landing-hero-note"')<landing.indexOf('id="projekt"'));
 assert.ok(landing.indexOf('className="landing-footer-note"')>landing.indexOf('</main>'));
});
