const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const ts = require('typescript');
require.extensions['.ts'] = (m,f) => m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'), {compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const { parseActivityDate }=require('../app/lib/runData.ts');
const { gpxDistanceLabel, MAX_GPX_SIZE }=require('../app/lib/gpx.ts');
const formatTime=require('../app/lib/formatTime.ts').default;
const { isValidPushSubscription }=require('../app/lib/validation.ts');
function loadIsolated(file, dependencies={}, globals={}) {
  const filename=path.resolve(file), testModule={exports:{}};
  const source=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX}}).outputText;
  vm.runInNewContext(source,{module:testModule,exports:testModule.exports,require:name=>{if(dependencies[name])return dependencies[name];if(name==='./villageWeatherClient')return {fetchVillageWeather:async signal=>{const response=await globals.fetch('/api/weather',{signal});if(!response.ok)throw Error('Weather unavailable');return response.json();}};if(name==='./Metric')return loadIsolated('app/components/Metric.tsx');return require(require.resolve(name,{paths:[path.dirname(filename)]}));},console,Date,Intl,URL,URLSearchParams,TextDecoder,AbortController,Response,Request,setTimeout,clearTimeout,...globals},{filename});
  return testModule.exports;
}
test('activity dates accept both Firestore JSON and ISO, reject invalid or missing dates',()=>{
  assert.equal(parseActivityDate({seconds:1700000000,nanoseconds:123000000}).toISOString(),'2023-11-14T22:13:20.123Z');
  assert.equal(parseActivityDate('2026-11-16T10:30:00+01:00').toISOString(),'2026-11-16T09:30:00.000Z');
  for(const bad of [null,undefined,'bad',{},0])assert.equal(parseActivityDate(bad),null);
});
test('duration rounding carries seconds to the next minute',()=>{
  assert.equal(formatTime(1.999),'2:00');assert.equal(formatTime(NaN),'0:00');assert.equal(formatTime(-1),'0:00');
});
test('GPX accepts namespace prefixes and reversed coordinates; segments are not joined',()=>{
  const part='<g:trkseg><g:trkpt lon="18" lat="49"/><g:trkpt lon="18.001" lat="49"/></g:trkseg>';
  const gpx=`<g:gpx>${part}${part.replaceAll('49','50')}</g:gpx>`;
  const length=gpxDistanceLabel(gpx);
  assert.ok(Number.parseInt(length)>100 && Number.parseInt(length)<200,length);
  assert.equal(gpxDistanceLabel('<gpx><trkpt lat="1000" lon="18"/><trkpt lat="49" lon="18"/></gpx>'),null);
  assert.equal(gpxDistanceLabel('<html>not a route</html>'),null);
});
test('GPX proxy accepts a valid file over the old 2 MB limit and rejects off-site redirects',async()=>{
  let redirect=false;
  const api=loadIsolated('app/lib/fetchGpx.ts',{}, {fetch:async()=>redirect?new Response(null,{status:302,headers:{location:'https://evil.example/file'}}):new Response(' '.repeat(2_000_001)+'<gpx/>')});
  assert.ok((await api.fetchGpx('https://res.cloudinary.com/demo/raw/upload/route.gpx')).length>2_000_000);
  redirect=true;
  await assert.rejects(()=>api.fetchGpx('https://res.cloudinary.com/demo/raw/upload/route.gpx'),error=>error.status===400);
  redirect=false;
  const oversized=loadIsolated('app/lib/fetchGpx.ts',{}, {fetch:async()=>new Response('x',{headers:{'content-length':String(MAX_GPX_SIZE+1)}})});
  await assert.rejects(()=>oversized.fetchGpx('https://res.cloudinary.com/large'),error=>error.status===413);
});
test('weather distinguishes rain showers from snow and preserves absolute forecast times',async()=>{
  let requested;
  const data={current:{time:1794852900,weather_code:80,temperature_2m:10,precipitation:1,wind_speed_10m:20},hourly:{time:[1794852000,1794855600,1794859200],weather_code:[80,81,85],temperature_2m:[10,11,12],precipitation:[1,2,3],precipitation_probability:[50,60,70]}};
  class WeatherClock extends Date { static now(){return data.current.time * 1000;} }
  const weather=loadIsolated('app/api/weather/route.ts',{}, {Date:WeatherClock,fetch:async url=>{requested=String(url);return Response.json(data);}});
  const response=await weather.GET(), body=await response.json();
  assert.equal(response.status,200);assert.equal(body.current.weatherCondition.type,'RAIN');
  assert.equal(body.hourly[0].weatherCondition.type,'RAIN');assert.equal(body.hourly[1].weatherCondition.type,'SNOW');
  assert.equal(body.hourly[0].interval.startTime,new Date(1794852000*1000).toISOString());
  assert.equal(new URL(requested).searchParams.get('timeformat'),'unixtime');
});
function appearanceDocument() {
  const values = {};
  const document = {
    documentElement: {
      dataset: {},
      style: { setProperty: (key, value) => values[key] = value, removeProperty: key => delete values[key] },
      toggleAttribute: (key, enabled) => values[key] = enabled,
    },
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible',
  };
  return { document, values };
}

test('theme startup preserves cache timestamp so a newer remote theme wins', async () => {
  let cache = JSON.stringify({ uid: 'u', theme: 'light', customColor: '#36D1DC', gradientEnabled: true, savedAt: 1000 });
  const effects = [];
  const { document } = appearanceDocument();
  const theme = loadIsolated('app/lib/useThemeLoader.ts', {
    react: { useEffect: fn => effects.push(fn) },
    'firebase/auth': { onAuthStateChanged: (_, fn) => { queueMicrotask(() => fn({ uid: 'u' })); return () => {}; } },
    './firebase': { auth: { currentUser: { uid: 'u' } } },
    './services/users': { getUserProfile: async () => ({ theme: 'dark', themeUpdatedAt: new Date(2000) }) },
  }, { localStorage: { getItem: () => cache, setItem: (_, value) => cache = value },
    window: { setInterval: () => 1, clearInterval() {}, setTimeout, clearTimeout }, document });
  theme.default();
  effects.forEach(effect => effect());
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.documentElement.dataset.theme, 'dark');
  assert.equal(JSON.parse(cache).savedAt, 2000);
});

test('a slow weather theme cannot overwrite a subsequent manual selection', async () => {
  let resolveFetch;
  const { document, values } = appearanceDocument();
  const theme = loadIsolated('app/lib/useThemeLoader.ts', { './firebase': {}, './services/users': {}, 'firebase/auth': {} }, {
    fetch: () => new Promise(resolve => resolveFetch = resolve), window: { setTimeout, clearTimeout }, document,
  });
  theme.applyAppearance({ theme: 'weather', customColor: '#36D1DC', gradientEnabled: true });
  theme.applyAppearance({ theme: 'custom', customColor: '#FF0000', gradientEnabled: false });
  resolveFetch(Response.json({ current: { weatherCondition: { type: 'RAIN' } } }));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(values['--custom-theme-color'], '#FF0000');
  assert.equal(values['data-solid-theme'], true);
  assert.equal(document.documentElement.dataset.appearance, 'custom');
  assert.equal(document.documentElement.dataset.theme, 'white');
  assert.equal(document.documentElement.dataset.weather, undefined);
});

test('appearance labels fresh weather and falls back to the local time when conditions are stale', async () => {
  const { document } = appearanceDocument();
  let observedAt = new Date().toISOString();
  const theme = loadIsolated('app/lib/useThemeLoader.ts', { './firebase': {}, './services/users': {}, 'firebase/auth': {} }, {
    fetch: async () => Response.json({ observedAt, current: { isDay: true, weatherCondition: { type: 'PARTLY_CLOUDY', description: { text: 'Polojasno' } } } }),
    window: { setTimeout, clearTimeout }, document,
  });
  const appearance = { theme: 'weather', customColor: '#36D1DC', gradientEnabled: true };
  theme.applyAppearance(appearance);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.documentElement.dataset.weather, 'partly');
  assert.equal(document.documentElement.dataset.appearanceStatus, 'Polojasno · den · Dolní Lhota');
  observedAt = new Date(Date.now() - 61 * 60_000).toISOString();
  theme.applyAppearance(appearance);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.documentElement.dataset.weather, 'partly', 'retain recent valid observation on transient stale response');
  const staleTheme = loadIsolated('app/lib/useThemeLoader.ts', { './firebase': {}, './services/users': {}, 'firebase/auth': {} }, {
    fetch: async () => Response.json({ observedAt, current: { weatherCondition: { type: 'RAIN' } } }),
    window: { setTimeout, clearTimeout }, document,
  });
  staleTheme.applyAppearance(appearance);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(document.documentElement.dataset.weather, undefined);
  assert.ok(document.documentElement.dataset.autoPeriod);
  assert.match(document.documentElement.dataset.appearanceStatus, /vzhled podle času/);
});

test('non-admin users can view routes while admin pages retain their guard',async()=>{
  for(const redirect of [false,true]){
    const effects=[],paths=[];
    const guard=loadIsolated('app/lib/useAdminGuard.ts',{react:{useState:()=>['loading',()=>{}],useEffect:fn=>effects.push(fn)},'firebase/auth':{onAuthStateChanged:(_,fn)=>{queueMicrotask(()=>fn({uid:'u',getIdTokenResult:async()=>({claims:{}})}));return()=>{};}},'next/navigation':{useRouter:()=>({replace:p=>paths.push(p)})},'./firebase':{auth:{currentUser:{uid:'u'}}},'./services/users':{getUserProfile:async()=>({role:'user'})}},{queueMicrotask});
    guard.default(redirect);effects.forEach(fn=>fn());await new Promise(resolve=>setImmediate(resolve));
    assert.deepEqual(paths,redirect?['/app']:[]);
  }
});
test('push subscriptions reject arbitrary/private HTTP destinations',()=>{
  const keys={p256dh:'public',auth:'auth'};
  assert.ok(isValidPushSubscription({endpoint:'https://fcm.googleapis.com/fcm/send/token',keys}));
  for(const endpoint of ['http://127.0.0.1/private','https://fcm.googleapis.com.evil.example/a','https://example.com/push','https://user:pass@fcm.googleapis.com/a'])assert.equal(isValidPushSubscription({endpoint,keys}),false);
});

test('GPS: cancelling stop preserves measurement and confirmed stop counts each pause once',async()=>{
  const {createWebGps}=require('./helpers/web-gps.cjs');
  let confirmed=false,draft;
  const gps=createWebGps({confirm:()=>confirmed,onFinished:value=>{draft=value;return true;}});
  try{
    gps.render();await gps.flush();gps.click('Spustit běh');gps.acquire();
    gps.advance(10000);gps.click('Pozastavit');gps.render();
    assert.equal(gps.activeWatches,0,'intentionally paused recording releases the GPS watch');
    gps.advance(5000);await gps.click('Ukončit');assert.equal(gps.status().status,'Pozastaveno');assert.equal(draft,undefined);
    // Resume requires fresh fixes; neither wait for a fix nor time spent paused counts.
    gps.click('Pokračovat');gps.acquire();gps.advance(4000);gps.click('Pozastavit');gps.render();
    confirmed=true;gps.advance(5000);await gps.click('Ukončit');
    assert.equal(draft.seconds,14);assert.equal(gps.recovery(),null);
  }finally{gps.dispose();}
});
test('API authentication checks token revocation and rejects accounts during deletion',async()=>{
  let profile={},checked=false;
  const services={
    adminAuth:{verifyIdToken:async(token,revoked)=>{assert.equal(token,'fixture-token');checked=revoked;return {uid:'u'};}},
    adminDb:{collection:()=>({doc:()=>({get:async()=>({exists:true,data:()=>profile})})})}
  };
  const api=loadIsolated('app/lib/apiAuth.ts',{'./firebaseAdmin':{getAdminServices:()=>services}});
  const request=new Request('https://example.test',{headers:{Authorization:'Bearer fixture-token'}});
  await api.requireUser(request);assert.equal(checked,true);
  profile={deleting:true};await assert.rejects(()=>api.requireUser(request),error=>error.code==='DELETING');
  await api.requireUser(request,{allowBlocked:true});
  await assert.rejects(()=>api.requireUser(new Request('https://example.test')),error=>error.code==='UNAUTHORIZED');
});

test('shared queries return a stable empty snapshot while authentication is loading',()=>{
  let index=0;const slots=[];
  const hooks={useMemo:fn=>{const i=index++;return slots[i]??(slots[i]=fn());},useState:initial=>{const i=index++;if(!(i in slots))slots[i]=typeof initial==='function'?initial():initial;return [slots[i],value=>slots[i]=value];},useEffect:()=>{index++;},useCallback:fn=>fn,useSyncExternalStore:(_subscribe,getSnapshot)=>getSnapshot()};
  const hook=loadIsolated('app/lib/useSharedFirestoreQuery.ts',{react:hooks,'firebase/auth':{},'./firebase':{auth:{currentUser:null}},'firebase/firestore':{}}).useSharedFirestoreQuery;
  const source={};index=0;const first=hook('runs',source);index=0;const second=hook('runs',source);
  assert.equal(first.data,second.data);assert.equal(first.loading,true);
});

test('notification navigation is limited to encoded internal detail IDs',()=>{
 const {notificationTarget}=require('../app/lib/notifications/target.ts');
 assert.equal(notificationTarget({teamId:'t'}),'/teams/t');
 assert.equal(notificationTarget({challengeId:'výzva?x=1'}),'/challenges/v%C3%BDzva%3Fx%3D1');
 assert.equal(notificationTarget({runId:'r'}),'/app#run-r');
 assert.equal(notificationTarget({teamId:'https://evil.example'}),null);
 assert.equal(notificationTarget({}),null);
});

test('a notification can load an activity outside the current feed, including walking activities',async()=>{
 let reads=0;
 const runs=loadIsolated('app/lib/services/runs.ts',{'../../components/AppToast':{showAppToast:()=>{}},'../firebase':{auth:{},db:{}},'firebase/firestore':{doc:(_,collection,id)=>({collection,id}),getDoc:async ref=>{reads++;return {id:ref.id,exists:()=>ref.id!=='deleted',data:()=>({type:'chůze',km:3})};}}});
 const run=await runs.fetchRunById('older-walk');assert.equal(run.id,'older-walk');assert.equal(run.type,'chůze');
 assert.equal(await runs.fetchRunById('deleted'),null);
 await assert.rejects(()=>runs.fetchRunById('bad/id'));assert.equal(reads,2);
});

test('activity feed keeps newest first and fresh records override paged copies', () => {
 const { mergeActivityFeed } = require('../app/lib/runData.ts');
 const older = [
  { id: 'old', timestamp: '2026-11-01T12:00:00Z' },
  { id: 'updated', timestamp: '2026-11-02T12:00:00Z' },
  { id: 'deleted', timestamp: '2026-11-03T12:00:00Z' },
 ];
 const latest = [
  { id: 'new', timestamp: '2026-11-06T12:00:00Z' },
  { id: 'updated', timestamp: '2026-11-05T12:00:00Z' },
  { id: 'deleted', timestamp: '2026-11-03T12:00:00Z', deleting: true },
 ];
 assert.deepEqual(mergeActivityFeed(older, latest).map(run => run.id), ['new', 'updated', 'old']);
 assert.equal(mergeActivityFeed(older, latest)[1].timestamp, latest[1].timestamp);
});

test('recommended route distances sort in consistent kilometres',()=>{const {parseDistanceKm}=require('../app/lib/routes.ts');for(const [v,n] of [['900 m',.9],['12 km',12],['2,5 km',2.5],['~ 3.2 km',3.2],['—',null],['GPX',null]])assert.equal(parseDistanceKm(v),n,v);});

test('live custom color preview is temporary and restores the committed theme', () => {
  const { document, values } = appearanceDocument();
  const theme = loadIsolated('app/lib/useThemeLoader.ts', { './firebase': {}, './services/users': {}, 'firebase/auth': {} }, { document });
  theme.applyAppearance({theme:'default',customColor:'#36D1DC',gradientEnabled:true});
  theme.previewCustomAppearance('#BEF417');
  assert.equal(document.documentElement.dataset.appearance,'custom');
  assert.equal(document.documentElement.dataset.theme,'white');
  assert.equal(values['--custom-theme-color'],'#BEF417');
  theme.previewCustomAppearance('#251047');
  assert.equal(document.documentElement.dataset.theme,'custom');
  theme.previewCustomAppearance('#bad');
  assert.equal(values['--custom-theme-color'],'#251047');
  theme.clearCustomPreview();
  assert.equal(document.documentElement.dataset.appearance,'default');
  theme.previewCustomAppearance('#BEF417');
  theme.applyAppearance({theme:'custom',customColor:'#BEF417',gradientEnabled:true});
  theme.clearCustomPreview();
  assert.equal(document.documentElement.dataset.appearance,'custom');
  assert.equal(values['--custom-theme-color'],'#BEF417');
});


test('browser preference uses the hydration fallback, then a browser snapshot and a deliberate local selection',()=>{
  let selected, browser=false;
  const localStorage={getItem:()=> 'chůze'};
  const hooks={
    useState:()=>[selected,value=>{selected=value;}],
    useSyncExternalStore:(_subscribe,read,server)=>browser?read():server()
  };
  const {useDefaultActivity}=loadIsolated('app/lib/useBrowserPreference.ts',{react:hooks},{localStorage});
  assert.equal(useDefaultActivity()[0],'běh');
  browser=true;
  const [type,choose]=useDefaultActivity();
  assert.equal(type,'chůze');
  choose('kliky');
  assert.equal(useDefaultActivity()[0],'kliky');
});

test('shared query cache notifies subscribers, deduplicates listeners and isolates an account switch',()=>{
  let uid='a', sourceListener, errorListener, subscriptions=0, unsubscribes=0, notified=0;
  let latestSubscribe, latestSnapshot;
  const hooks={
    useMemo:fn=>fn(),
    useState:()=>[uid,()=>{}],
    useEffect:()=>{},
    useCallback:fn=>fn,
    useSyncExternalStore:(subscribe,snapshot)=>{latestSubscribe=subscribe;latestSnapshot=snapshot;return snapshot();}
  };
  const auth={currentUser:{uid}};
  const {useSharedFirestoreQuery}=loadIsolated('app/lib/useSharedFirestoreQuery.ts',{
    react:hooks,'firebase/auth':{},'./firebase':{auth},
    'firebase/firestore':{onSnapshot:(_source,_options,success,error)=>{subscriptions++;sourceListener=success;errorListener=error;return()=>{unsubscribes++;};}}
  });
  const source={};
  assert.equal(useSharedFirestoreQuery('runs',source).loading,true);
  const a=latestSubscribe(()=>notified++);
  const b=latestSubscribe(()=>notified++);
  assert.equal(subscriptions,1);
  const doc={id:'a-only',data:()=>({uid:'a'})};
  sourceListener({docs:[doc],docChanges:()=>[{doc}],metadata:{fromCache:false,hasPendingWrites:false}});
  assert.equal(notified,2);
  assert.equal(latestSnapshot().data[0].id,'a-only');
  errorListener(Object.assign(new Error('permission denied'),{code:'permission-denied'}));
  assert.equal(latestSnapshot().data.length,0);
  assert.equal(notified,4);
  sourceListener({docs:[doc],docChanges:()=>[{doc}],metadata:{fromCache:false,hasPendingWrites:false}});
  a(); assert.equal(unsubscribes,0);
  b(); assert.equal(unsubscribes,1);
  uid='b';auth.currentUser={uid};
  const next=useSharedFirestoreQuery('runs',source);
  assert.equal(next.data.length,0);
  assert.equal(next.loading,true);
  uid=null;auth.currentUser=null;
  assert.equal(useSharedFirestoreQuery('runs',source).data.length,0);
});
