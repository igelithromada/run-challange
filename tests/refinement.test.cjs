const {test}=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module'),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function load(file,deps={},globals={}){const filename=path.resolve(file),module={exports:{}},req=Module.createRequire(filename);const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;vm.runInNewContext(code,{module,exports:module.exports,require:n=>{if(n==="react"&&deps[n])return {...deps[n],useSyncExternalStore:(_subscribe,_getSnapshot,getServerSnapshot)=>getServerSnapshot()};if(deps[n])return deps[n];if(n.endsWith('.module.css'))return Object.fromEntries([...fs.readFileSync(path.resolve(path.dirname(filename),n),'utf8').matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m=>[m[1],m[1]]));if(n.endsWith('/useAuthUid'))return {useAuthUid:()=>deps['../lib/firebase']?.auth?.currentUser?.uid||''};if(n.endsWith('/useRunningPointsRules'))return {useRunningPointsRules:()=>({rules:load('app/lib/runningPointsConfig.ts').RUN_POINTS,error:false})};if(n.startsWith('.'))for(const ext of ['.ts','.tsx']){const target=path.resolve(path.dirname(filename),n+ext);if(fs.existsSync(target))return load(target,deps,globals);}return req(n);},console,Date,Map,Set,URL,File,Blob,AbortController,setTimeout,clearTimeout,process:{env:{}},...globals},{filename});return module.exports;}
function find(n,p){if(!n)return;if(Array.isArray(n)){for(const c of n){const r=find(c,p);if(r)return r;}return;}if(p(n))return n;return find(n.props?.children,p);}
function all(n,p){if(!n)return[];if(Array.isArray(n))return n.flatMap(c=>all(c,p));return [...(p(n)?[n]:[]),...all(n.props?.children,p)];}
const text=n=>typeof n==='string'?n:typeof n==='number'?String(n):Array.isArray(n)?n.map(text).join(''):typeof n?.type==='function'&&n.type.name==='Metric'?text(n.type(n.props)):n?.props?text(n.props.children):'';
function hooks(){let i=0;const slots=[],effects=[];return {api:{...React,useState:initial=>{const index=i++;if(!(index in slots))slots[index]=typeof initial==='function'?initial():initial;return[slots[index],value=>slots[index]=typeof value==='function'?value(slots[index]):value];},useRef:initial=>{const index=i++;return slots[index]||(slots[index]={current:initial});},useMemo:fn=>fn(),useCallback:fn=>fn,useEffect:(fn,deps)=>{const index=i++,old=slots[index];if(!old||deps.some((d,j)=>d!==old.deps[j]))effects.push(()=>{old?.cleanup?.();slots[index]={deps,cleanup:fn()};});}},render(fn){i=0;const tree=fn();effects.splice(0).forEach(fn=>fn());return tree;}};}
const blank={__esModule:true,default:()=>null};
const memory=()=>{const values=new Map();return {getItem:k=>values.get(k)||null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};};
const day=d=>new Date(d+'T12:00:00');
const run=(id,type='běh',amount=1,date='2026-11-16')=>({id,uid:'owner',type,km:type==='běh'||type==='chůze'?amount:0,repetitions:type==='dřepy'||type==='kliky'?amount:0,minuty:10,tempo:10,timestamp:day(date)});
test('personal totals and date filters use full history while only 30 activity cards render initially',()=>{
 const h=hooks(),runs=Array.from({length:45},(_,i)=>run(String(i),'běh',1,i<30?'2026-11-16':'2026-10-01'));
 const Card=()=>null;
 const Page=load('app/myruns/page.tsx',{react:h.api,'../lib/uploadPhoto':{},'next/navigation':{useRouter:()=>({push(){}})},'firebase/auth':{onAuthStateChanged:(auth,fn)=>{fn({uid:'owner'});return()=>{};}},'../lib/firebase':{auth:{currentUser:{uid:'owner'}}},'../lib/services/users':{getUserProfile:async()=>({})},'../lib/services/runs':{personalHistoryQuery:uid=>{assert.equal(uid==='owner'||uid==='__no_user__',true);return{};}},'../lib/useSharedFirestoreQuery':{useSharedFirestoreQuery:(key)=>{assert.ok(key.startsWith('personal-history:v2:'));return{data:runs,loading:false,error:null};}},'../components/ActivityCard':{__esModule:true,default:Card},'../components/Navbar':blank,'../components/Sidebar':blank,'../components/AppToast':{showAppToast(){}}},{localStorage:memory()}).default;
 const render=()=>h.render(()=>Page());render();let tree=render();const summary=find(tree,n=>n.props?.className==='tile-group activity-summary-grid');assert.deepEqual(Array.from(summary.props.children).filter(Boolean).map(item=>item.props.label ?? (item.props.children?.props?.label)),["Celkem km","Čas","Prům. tempo","Počet aktivit"]);assert.match(renderToStaticMarkup(summary),/45/);assert.match(renderToStaticMarkup(summary),/45 <small class="app-metric-unit">km<\/small>/);assert.equal(all(tree,n=>n.type===Card).length,30);
 find(tree,n=>n.type==='button'&&text(n)==='Zobrazit další záznamy').props.onClick();tree=render();assert.equal(all(tree,n=>n.type===Card).length,45);assert.match(renderToStaticMarkup(find(tree,n=>n.props?.className==='tile-group activity-summary-grid')),/45 <small class="app-metric-unit">km<\/small>/);
 const dates=all(tree,n=>n.type?.name==='DateTimeField'&&n.props.type==='date');dates[0].props.onChange('2026-10-01');dates[1].props.onChange('2026-10-01');tree=render();assert.equal(all(tree,n=>n.type===Card).length,15);assert.match(renderToStaticMarkup(find(tree,n=>n.props?.className==='tile-group activity-summary-grid')),/15 <small class="app-metric-unit">km<\/small>/);
});
test('recovery snapshots are isolated by account and activity and reject malformed data',()=>{
 const storage=memory(),api=load('app/lib/activityRecovery.ts',{}, {localStorage:storage});const draft={km:'5',minutes:'30',seconds:'00',date:'2026-11-17T12:00',description:'Les',submissionId:'same-retry-id',savedAt:1};
 assert.equal(api.saveFormDraft('owner','běh',draft),true);assert.equal(api.readFormDraft('other','běh'),null);assert.equal(api.readFormDraft('owner','chůze'),null);assert.equal(api.readFormDraft('owner','běh').submissionId,'same-retry-id');
 api.saveRecorderDraft('owner','běh',{elapsed:120,distance:400,running:true,savedAt:1});assert.equal(api.readRecorderDraft('owner','běh').distance,400);api.clearRecovery('form','owner','běh');assert.equal(api.readFormDraft('owner','běh'),null);assert.equal(api.readRecorderDraft('owner','běh').elapsed,120);
 api.saveRecorderDraft('owner','běh',{elapsed:-1,distance:400,running:true,savedAt:1});assert.equal(api.readRecorderDraft('owner','běh'),null);assert.equal(api.saveFormDraft(undefined,'běh',draft),false);
});
test('camera photos survive IndexedDB recovery with filenames and stay scoped to their owner',async()=>{
 const {IDBFactory}=require('fake-indexeddb'),api=load('app/lib/activityRecovery.ts',{}, {indexedDB:new IDBFactory()});const files=[new File([new Uint8Array(1024*1024)],'camera.jpg',{type:'image/jpeg',lastModified:1234})];
 await api.draftPhotos('owner','běh',files);const restored=await api.draftPhotos('owner','běh');assert.equal(restored.length,1);assert.equal(restored[0].name,'camera.jpg');assert.equal(restored[0].size,1024*1024);assert.equal(restored[0].lastModified,1234);assert.equal((await api.draftPhotos('other','běh')).length,0);assert.equal((await api.draftPhotos('owner','chůze')).length,0);await api.draftPhotos('owner','běh',null);assert.equal((await api.draftPhotos('owner','běh')).length,0);
});
test('photo zoom stays bounded, pans after zooming and preserves the pinch anchor',()=>{
 const {movePhoto,clampPhoto}=load('app/lib/photoGesture.ts');const initial={zoom:1,x:0,y:0};const zoomed=movePhoto(initial,[{x:-20,y:0},{x:20,y:0}],[{x:-40,y:0},{x:40,y:0}],300,200);assert.equal(zoomed.zoom,2);assert.equal(zoomed.x,0);const pan=movePhoto(zoomed,[{x:0,y:0}],[{x:50,y:20}],300,200);assert.equal(pan.x,50);assert.equal(pan.y,20);const reset=clampPhoto({zoom:.1,x:999,y:999},300,200);assert.equal(reset.zoom,1);assert.equal(reset.x,0);const max=clampPhoto({zoom:100,x:9999,y:9999},300,200);assert.equal(max.zoom,4);assert.equal(max.x,450);
});
test('remaining goals interpolate actual units and trainer navigation uses the renamed plan',()=>{
 let i=0;const hooks={...React,useEffect(){},useState:initial=>{const state=["25","100",false,false,"",false,{weekly:25,monthly:100}];return[state[i++],()=>{}];}};const Goals=load('app/components/TrainingGoals.tsx',{react:hooks,'../lib/services/users':{getUserProfile:async()=>({}),mergeUserProfile:async()=>{}}}).default;const html=renderToStaticMarkup(React.createElement(Goals,{uid:'owner',type:'běh',runs:[]}));assert.match(html,/Zbývá 25 km/);assert.doesNotMatch(html,/\{unit\}/);
 const nav=load('app/lib/navigation.ts').NAVIGATION_ITEMS;assert.equal(nav.find(item=>item.id==='trainer').label,'Tréninkový plán');assert.equal(nav.find(item=>item.id==='trainer').route,'/trainer');
});
test('GPS restores as paused, never starts tracking automatically, and excludes the closed-app interval',async()=>{
 const {createWebGps}=require('./helpers/web-gps.cjs');
 const gps=createWebGps({saved:{elapsed:120,distance:400,running:true,savedAt:700000}});
 try{
  gps.render();await gps.flush();assert.equal(gps.status().status,'Pozastaveno');assert.equal(gps.metrics().seconds,120);assert.equal(gps.metrics().distanceKm,.4);assert.equal(gps.watchCount,0);assert.equal(gps.locationRequests,0);assert.equal(gps.requests,0);
  gps.advance(5000);await gps.tick(2500);assert.equal(gps.watchCount,0);gps.click('Pokračovat');gps.acquire();gps.advance(1000);await gps.tick(1000);assert.equal(gps.metrics().seconds,121);assert.equal(gps.recovery().elapsed,121);
  await gps.click('Ukončit');assert.equal(gps.recovery().running,false);assert.equal(gps.status().status,'Měření dokončeno');assert.match(gps.text(),/Vytvořit záznam/);
 }finally{gps.dispose();}
});
test('a completed GPS draft opens without requesting location and transfers only on explicit action',async()=>{
 const {createWebGps}=require('./helpers/web-gps.cjs');const handed=[];
 const gps=createWebGps({saved:{elapsed:90,distance:250,running:false,savedAt:700000},onFinished:draft=>{handed.push(draft);return true;}});
 try{
  gps.render();await gps.flush();assert.equal(gps.status().status,'Měření dokončeno');assert.equal(gps.watchCount,0);assert.equal(gps.locationRequests,0);assert.equal(gps.requests,0);assert.equal(handed.length,0);
  gps.click('Vytvořit záznam');assert.equal(handed.length,1);assert.equal(handed[0].seconds,90);assert.equal(handed[0].km,.25);assert.equal(gps.recovery(),null);
 }finally{gps.dispose();}
});
test('form recovery restores typed data and photos and preserves them when merely closing the form',async()=>{
 const {IDBFactory}=require('fake-indexeddb'),storage=memory(),idb=new IDBFactory(),recovery=load('app/lib/activityRecovery.ts',{}, {localStorage:storage,indexedDB:idb});
 recovery.saveFormDraft('owner','kliky',{km:'40',minutes:'',seconds:'',date:'2026-11-17T12:00',description:'Domácí trénink',submissionId:'retry-same',savedAt:1});await recovery.draftPhotos('owner','kliky',[new File(['photo'],'photo.jpg',{type:'image/jpeg'})]);
 const h=hooks();let animation=0;const Form=load('app/components/RunForm.tsx',{react:h.api,'../lib/firebase':{auth:{currentUser:{uid:'owner'}}},'./ActivityRecorder':blank,'./AppToast':{showAppToast(){}},'../lib/services/runs':{createRun:async()=>{}},'../lib/services/users':{getUserProfile:async()=>({})}},{localStorage:storage,indexedDB:idb,window:{setTimeout(){},clearTimeout(){},requestAnimationFrame:()=>++animation,cancelAnimationFrame(){}},navigator:{onLine:false}}).default;
 const render=()=>h.render(()=>Form({type:'kliky'}));render();let tree=render();await find(tree,n=>n.type==='button'&&text(n).includes('Pokračovat v aktivitě')).props.onClick();for(let attempt=0;attempt<100;attempt++){await new Promise(resolve=>setImmediate(resolve));tree=render();if(find(tree,n=>n.type==='input'&&n.props['aria-label']==='Počet opakování'))break;}assert.equal(find(tree,n=>n.type==='input'&&n.props['aria-label']==='Počet opakování').props.value,'40');assert.equal(find(tree,n=>n.type==='textarea').props.value,'Domácí trénink');assert.match(text(tree),/Vybráno fotografií: 1/);
 find(tree,n=>n.type?.name==='EntryFormPanel').props.onClose();render();assert.equal(recovery.readFormDraft('owner','kliky').km,'40');assert.equal((await recovery.draftPhotos('owner','kliky')).length,1);
});

test('chat keeps a draft and sends its text with the selected record', async () => {
 const h = hooks();
 const record = { id: 'shared', nickname: 'Verča', type: 'kliky', repetitions: 25 };
 const sent = [];
 const document = { activeElement: null,body:{style:{overflow:""}} };
 const field = {
   value: 'Pěkný výkon! ',
   blur() {},
   focus() { document.activeElement = this; },
   setSelectionRange() {},
   scrollIntoView() {},
 };
 const Composer = load('app/components/ChatComposer.tsx', {
   react: h.api,
   '../lib/firebase': { auth: { currentUser: { uid: 'owner', getIdToken: async () => 'test-token' } } },
   './ChatActivityPreview': blank,
 }, {
   document, window: Object.assign(new EventTarget(),{innerHeight:768,innerWidth:393}),
   requestAnimationFrame: callback => callback(),
   crypto: { randomUUID: () => 'request-id' },
   fetch: async url => {
     assert.equal(url, '/api/chat?picker=records');
     return { ok: true, json: async () => ({ records: [record] }) };
   },
 }).default;
 const panel={open:false,style:{getPropertyValue(){return "";},setProperty(){}},toggleAttribute(){},showModal(){this.open=true;},close(){this.open=false;}};
 const render = () => h.render(() => {const tree=Composer({
   uid: 'owner', reply: null, onCancelReply() {},
   onSend: async (...args) => { sent.push(args); return true; },
 });const dialog=find(tree,node=>node.type==='dialog');if(dialog)dialog.props.ref.current=panel;return tree;});
 const textarea = tree => find(tree, node => node.type === 'textarea');
 let tree = render();
 textarea(tree).props.ref.current = field;
 textarea(tree).props.onChange({ target: { value: 'Pěkný výkon! @' } });
 tree = render();
 assert.equal(textarea(tree).props.value, 'Pěkný výkon! @');
 assert.equal(find(tree, node => node.type === 'dialog'), undefined);
 textarea(tree).props.onChange({ target: { value: 'Pěkný výkon! ' } });
 tree = render();
 find(tree, node => node.type === 'button' && node.props['aria-label'] === 'Připojit záznam').props.onClick();
 render();
 assert.equal(document.body.style.overflow,"hidden");
 await new Promise(resolve => setImmediate(resolve));
 tree = render();
 find(tree, node => node.type === 'button' && node.props['aria-label'] === 'Připojit záznam: Verča, Kliky').props.onClick();
 tree = render();
 assert.equal(document.activeElement, field);
 assert.equal(textarea(tree).props.value, 'Pěkný výkon! ');
 assert.equal(textarea(tree).props.placeholder, 'Napiš něco k záznamu…');
 textarea(tree).props.onChange({ target: { value: 'Pěkný výkon! Příště se přidám.' } });
 tree = render();
 find(tree, node => node.type === 'form').props.onSubmit({ preventDefault() {} });
 await new Promise(resolve => setImmediate(resolve));
 assert.deepEqual(sent, [['Pěkný výkon! Příště se přidám.', 'shared', undefined, 'request-id']]);
 assert.equal(textarea(render()).props.value, '');
});

test('trainer keeps daily edits as a draft and sends removal only when requested',async()=>{
 const h = hooks();
 const today = new Date();
 const date = `${today.getFullYear()}-${String(today.getMonth()+1).padStart(2,'0')}-${String(today.getDate()).padStart(2,'0')}`;
 const plan = {type:'běh',monthKey:date.slice(0,7),dates:[date],dayKm:{[date]:5},monthlyKm:5};
 const user = {uid:'owner',getIdToken:async()=> 'token'};
 const sent=[];
 const Page = load('app/trainer/page.tsx',{
  react:h.api,
  'next/navigation':{useRouter:()=>router},
  'firebase/auth':{onAuthStateChanged:(_,callback)=>{callback(user);return()=>{};}},
  '../lib/firebase':{auth:{currentUser:user}},
  '../lib/services/runs':{personalHistoryQuery:()=>({})},
  '../lib/services/users':{getUserProfile:async()=>({personalTrainerPlan:plan}),invalidateUserProfileCache(){}},
  '../lib/useSharedFirestoreQuery':{useSharedFirestoreQuery:()=>({data:[{id:'old',type:'běh',km:2,timestamp:date+'T00:00:00'}],loading:false})},
  '../components/Navbar':blank,'../components/Sidebar':blank,'../components/TrainingGoals':blank,
 },{
  window:{},document:{addEventListener(){},removeEventListener(){}},
  fetch:async (_url, request)=>{const {plan}=JSON.parse(request.body);sent.push(plan);return{ok:true,json:async()=>({plan})};},
 }).default;
 const router={push(){}}, render=()=>h.render(()=>Page());
 const summary=tree=>find(tree,node=>node.props?.className==='trainer-plan-summary');
 const modalInput=tree=>find(tree,node=>node.type==='input');
 const todayLabel=today.toLocaleDateString('cs-CZ',{day:'numeric',month:'long',year:'numeric'});
 const open=tree=>find(tree,node=>node.type==='button' && node.props['aria-label']?.startsWith(todayLabel)).props.onClick();
 render();await new Promise(resolve=>setImmediate(resolve));render();let tree=render();
 assert.match(text(summary(tree)),/Naplánováno5 kmSplněno z plánu2 km/);
 open(tree);tree=render();
 modalInput(tree).props.onChange({target:{value:'12'}});
 tree=render();assert.match(text(summary(tree)),/Naplánováno5 km/);
 find(tree,node=>node.props?.label==='Zavřít' && typeof node.props.onClick==='function').props.onClick();
 tree=render();open(tree);tree=render();assert.equal(modalInput(tree).props.value,'5');
 find(tree,node=>node.type==='button' && node.props.className==='trainer-remove-action' && text(node).trim()==='Odebrat trénink').props.onClick();
 await new Promise(resolve=>setImmediate(resolve));
 assert.deepEqual(sent[0].dates,[]);assert.deepEqual(sent[0].dayKm,{});
});

test('activity duration accepts a single field and rejects impossible values',()=>{
 const {parseActivityDuration}=load('app/lib/activity.ts');
 assert.equal(parseActivityDuration('30',''),1800);
 assert.equal(parseActivityDuration('','45'),45);
 assert.equal(parseActivityDuration('',''),0);
 assert.equal(parseActivityDuration('5','60'),null);
 assert.equal(parseActivityDuration('5.1','1'),null);
 assert.equal(parseActivityDuration('1440','1'),null);
});

test('selecting or removing a cover is local and retry reuses the uploaded photo for the same draft', async () => {
 const h = hooks(), uploads = [];
 const { useCoverDraft } = load('app/components/CoverField.tsx', {
   react: h.api, '../lib/uploadPhoto': { uploadPhoto: async (file, kind) => {
     uploads.push([file.name, kind]); return { secureUrl:'https://example.invalid/image', publicId:'photo-id' };
   } },
 });
 const render = scope => h.render(() => useCoverDraft(scope));
 render('owner/team').select(new File(['image'], 'cover.jpg'));
 let draft = render('owner/team');
 assert.equal(uploads.length, 0);
 const image = await draft.resolve();
 assert.equal(image.avatarPublicId, 'photo-id');
 assert.equal((await draft.resolve()).avatarUrl, image.avatarUrl);
 assert.deepEqual(uploads, [['cover.jpg','cover']]);
 assert.equal((await render('other/team').resolve()).avatarUrl, '');
 draft = render('owner/team'); draft.select(null);
 assert.equal((await render('owner/team').resolve(image)).avatarUrl, '');
 assert.equal(uploads.length, 1);
});

test('public profile renders activity cards incrementally, preserves totals and skips unused legacy team reads',()=>{
 const h=hooks(), runs=Array.from({length:45},(_,i)=>run(String(i),'běh',1));
 const Card=()=>null, enabled=[];
 const Page=load('app/user/[id]/page.tsx',{
   react:h.api,'next/navigation':{useParams:()=>({id:'owner'}),useRouter:()=>({push(){},replace(){}})},
   'firebase/auth':{onAuthStateChanged:(auth,fn)=>{fn({uid:'viewer'});return()=>{};}},
   '../../lib/firebase':{auth:{currentUser:{uid:'viewer'}}},
   '../../lib/services/publicProfiles':{getPublicProfile:async()=>({nickname:'Test'})},
   '../../lib/services/runs':{userRunsQuery:()=>({})},
   '../../lib/services/teams':{allTeamsQuery:()=>({})},
   '../../lib/useSharedFirestoreQuery':{useSharedFirestoreQuery:(key,query,active=true)=>{if(key.startsWith('teams:')){enabled.push(active);return {data:[],loading:false,error:null};}return{data:runs,loading:false,error:null};}},
   '../../lib/useScoringDay':{useScoringDay:()=>1},
   '../../components/ActivityCard':{__esModule:true,default:Card},
   '../../components/Navbar':blank,'../../components/Sidebar':blank,'../../components/ActivityLevelButton':blank
 },{localStorage:memory()}).default;
 const render=()=>h.render(()=>Page());
 render();let tree=render();
 assert.equal(all(tree,n=>n.type===Card).length,30);
 assert.match(text(tree),/45 aktivit · 45 km/);
 assert.equal(enabled.at(-1),false);
 find(tree,n=>n.type==='button'&&text(n).startsWith('Načíst další záznamy')).props.onClick();
 tree=render();
 assert.equal(all(tree,n=>n.type===Card).length,45);
 assert.match(text(tree),/45 aktivit · 45 km/);
 runs[0].teamId='legacy';
 render();
 assert.equal(enabled.at(-1),true);
});

function gpsFormFixture(type){
 const storage=memory(),h=hooks(),writes=[],idb=new (require('fake-indexeddb').IDBFactory)();
 const recovery=load('app/lib/activityRecovery.ts',{}, {localStorage:storage,indexedDB:idb});
 let started=0,stopped=0;
 const globals={localStorage:storage,indexedDB:idb,window:{requestAnimationFrame:()=>1,cancelAnimationFrame(){}},document:{visibilityState:'visible'},navigator:{onLine:true,geolocation:{watchPosition(){return ++started;},clearWatch(){stopped++;}}},crypto:require('node:crypto').webcrypto};
 const Form=load('app/components/RunForm.tsx',{react:h.api,'../lib/firebase':{auth:{currentUser:{uid:'owner'}}},'./firebase':{auth:{currentUser:{uid:'owner'},db:{}}},'../lib/uploadPhoto':{},'../lib/activityOutbox':{putQueuedActivity:async()=>{}},'./AppToast':{showAppToast(){}},'../lib/services/runs':{createRun:async run=>writes.push(run)},'../lib/services/users':{getUserProfile:async()=>({})},'./ActivityRecorder':blank},globals).default;
 const render=()=>h.render(()=>Form({type})),button=(tree,label)=>find(tree,n=>n.type==='button'&&text(n).includes(label));
 const complete=draft=>{let tree=render();button(tree,'Přidat záznam').props.onClick();tree=render();button(tree,'Změřit trasu').props.onClick();tree=render();assert.equal(started,1,'user click starts GPS preview');const handoff=find(tree,n=>typeof n.props?.onFinished==='function').props.onFinished;assert.equal(handoff(draft),true);assert.equal(stopped,1,'handoff disposes GPS preview');return render();};
 return {render,button,complete,writes,recovery};
}
test('new run and walk show GPS and the full manual form together without a selection step',async()=>{
 for(const type of ['běh','chůze']){
  const {render,button,writes}=gpsFormFixture(type);
  let tree=render();button(tree,'Přidat záznam').props.onClick();tree=render();
  assert.ok(button(tree,'Změřit trasu mobilem'));
  assert.match(text(tree),/Aktivitu už mám změřenou/);
  assert.match(text(tree),/chytrých hodinek/);
  const field=label=>find(tree,n=>n.type==='input'&&n.props['aria-label']===label);
  assert.equal(field('Vzdálenost v kilometrech').props.value,'');
  assert.equal(field('Vzdálenost v kilometrech').props.placeholder,undefined);
  assert.ok(field('Minuty'));assert.ok(field('Sekundy'));
  assert.ok(find(tree,n=>n.type==='textarea'));
  assert.ok(button(tree,'Uložit aktivitu'));
  field('Vzdálenost v kilometrech').props.onChange({target:{value:'4.52'}});
  field('Minuty').props.onChange({target:{value:'32'}});
  field('Sekundy').props.onChange({target:{value:'25'}});
  tree=render();
  for(const unit of ['km','min','s'])assert.ok(find(tree,n=>n.props?.className==='activity-entry-unit'&&text(n)===unit),'units remain displayed when filled');
  await button(tree,'Uložit aktivitu').props.onClick();
  assert.equal(writes.length,1);assert.equal(writes[0].km,4.52);assert.equal(writes[0].minuty,32+25/60);
 }
});
test('GPS completion opens a short save screen, keeps optional fields and restores a measured draft',async()=>{
 for(const type of ['běh','chůze']){
  const {render,button,complete,writes,recovery}=gpsFormFixture(type);
  let tree=complete({type,km:4.52,seconds:1830});
  const metrics=t=>find(t,n=>n.type?.name==='ActivityMeasurementMetrics');
  const distance=t=>find(t,n=>n.type==='input'&&n.props['aria-label']==='Vzdálenost v kilometrech');
  assert.equal(metrics(tree).props.distanceKm,4.52);assert.equal(metrics(tree).props.seconds,1830);
  assert.match(renderToStaticMarkup(metrics(tree)),/4,52/);assert.match(renderToStaticMarkup(metrics(tree)),/30′30″/);
  assert.equal(distance(tree),undefined);assert.equal(button(tree,'Změřit trasu'),undefined);
  assert.ok(find(tree,n=>n.type==='textarea'),'optional notes remain visible immediately');assert.match(text(tree),/Přidat fotografie/);assert.equal(writes.length,0);
  assert.ok(button(tree,'Uložit aktivitu'));assert.equal(recovery.readFormDraft('owner',type).measured,true);
  find(tree,n=>n.type==='textarea').props.onChange({target:{value:'Výlet'}});tree=render();
  find(tree,n=>n.type?.name==='EntryFormPanel').props.onClose();tree=render();
  button(tree,'Pokračovat v aktivitě').props.onClick();
  for(let i=0;i<100;i++){await new Promise(r=>setImmediate(r));tree=render();if(button(tree,'Uložit aktivitu'))break;}
  assert.ok(button(tree,'Uložit aktivitu'));assert.equal(button(tree,'Změřit trasu'),undefined);assert.equal(find(tree,n=>n.type==='textarea').props.value,'Výlet');
  button(tree,'Upravit vzdálenost a čas').props.onClick();tree=render();assert.equal(metrics(tree),undefined,'no duplicate calculation above editable values');assert.equal(distance(tree).props.value,'4.52');
  assert.ok(find(tree,n=>n.type==='textarea'));button(tree,'Hotovo').props.onClick();tree=render();assert.ok(metrics(tree));assert.equal(distance(tree),undefined);
  await button(tree,'Uložit aktivitu').props.onClick();tree=render();
  assert.equal(writes.length,1);assert.equal(writes[0].km,4.52);assert.equal(writes[0].minuty,30.5);assert.equal(writes[0].description,'Výlet');
  assert.equal(recovery.readFormDraft('owner',type),null);
 }
});
test('zero GPS distance opens editable fields and prevents invalid save',async()=>{
 const {render,button,complete,writes}=gpsFormFixture('běh');
 let tree=complete({type:'běh',km:0,seconds:6,hasGap:true});
 assert.match(text(tree),/GPS nenaměřila vzdálenost/);assert.match(text(tree),/GPS zaznamenala výpadek/);
 const field=find(tree,n=>n.type==='input'&&n.props['aria-label']==='Vzdálenost v kilometrech');assert.ok(field);
 await button(tree,'Uložit aktivitu').props.onClick();assert.equal(writes.length,0);
 field.props.onChange({target:{value:'0.03'}});tree=render();await button(tree,'Uložit aktivitu').props.onClick();assert.equal(writes.length,1);assert.equal(writes[0].km,.03);assert.equal(writes[0].minuty,.1);
});
test('native GPS stop transfers the summary directly and discards only after draft acceptance',async()=>{
 for(const accept of [true,false]){
  const h=hooks(),storage=memory(),commands=[],handoffs=[],dialogs=[];
  const running={phase:'running',seconds:120,meters:440,accuracy:6,gap:false,status:'GPS aktivní',busyOther:false};
  const completed={...running,phase:'finished',seconds:125,meters:460,gap:true,status:'Měření dokončeno'};
  let state=running,confirm=false;
  // Stable callback mirrors React's dependency-aware useCallback for a mounted recorder.
  let savedCallback;
  h.api.useCallback=fn=>savedCallback??(savedCallback=fn);
  const Recorder=load('app/components/NativeGpsRecorder.tsx',{react:h.api,'../lib/nativeGps':{nativeGps:async action=>{commands.push(action);if(action==='stop')state=completed;return state;}},'./AppConfirmation':{requestConfirmation:async(...args)=>{dialogs.push(args);return confirm;}}},{localStorage:storage,window:{setInterval:()=>1,addEventListener(){},removeEventListener(){}},document:{hidden:false,addEventListener(){},removeEventListener(){}}}).default;
  const render=()=>h.render(()=>Recorder({type:'chůze',ownerUid:'owner',onFinished:draft=>{handoffs.push(draft);return accept;}}));
  render();await new Promise(r=>setImmediate(r));let tree=render();
  assert.match(text(tree),/Displej můžeš zamknout/);assert.doesNotMatch(text(tree),/nezamykej displej/);
  const stop=()=>find(tree,n=>n.type==='button'&&text(n).includes('Ukončit')).props.onClick();
  stop();await new Promise(r=>setImmediate(r));assert.equal(commands.includes('stop'),false);assert.equal(dialogs[0][3].cancelLabel,'Pokračovat v měření');
  confirm=true;stop();await new Promise(r=>setImmediate(r));tree=render();
  assert.equal(handoffs.length,1);assert.equal(handoffs[0].seconds,125);assert.equal(handoffs[0].km,.46);assert.equal(handoffs[0].hasGap,true);
  assert.equal(commands.includes('discard'),accept);
  if(!accept){assert.match(text(tree),/Vytvořit záznam/);assert.match(text(tree),/Měření zůstalo zachováno/);}
 }
});

test('teams open on All teams by default, with My team selectable and detail return restored',async()=>{
 const teams=[{id:'mine',name:'Moji přátelé'},{id:'other',name:'Rychlíci'}];
 const TeamContent=()=>null;
 async function fixture(joinedIds,previous=null){
  const h=hooks(),user={uid:'owner'},router={push(){}};
  const Page=load('app/teams/page.tsx',{
   react:h.api,'next/navigation':{useRouter:()=>router},'next/link':blank,
   'firebase/auth':{onAuthStateChanged:(_auth,fn)=>{fn(user);return()=>{};}},'../lib/firebase':{auth:{currentUser:user}},
   '../lib/services/teams':{fetchTeamDirectory:async()=>({teams,joinedIds})},
   '../lib/listReturnState':{consumeListReturn:()=>previous,rememberListReturn(){}},
   '../components/EntryFormPanel':blank,'../components/Navbar':blank,'../components/Sidebar':blank,'../components/LoadingSkeleton':blank,
   '../components/CoverField':{...blank,useCoverDraft:()=>({})},'../components/TeamCardContent':{__esModule:true,default:TeamContent},
   '../components/FormField':blank,'../components/AppToast':{showAppToast(){}},
  }).default;
  const render=()=>h.render(()=>Page());
  const tabButtons=tree=>all(tree,n=>n.props?.role==='tab');
  const first=render();assert.deepEqual(tabButtons(first).map(text),['Všechny týmy','Můj tým']);assert.equal(tabButtons(first)[0].props['aria-selected'],true);
  render();await new Promise(resolve=>setImmediate(resolve));
  return{render,tabButtons};
 }
 const mine=await fixture(['mine']);let tree=mine.render();assert.equal(mine.tabButtons(tree)[0].props['aria-selected'],true);assert.deepEqual(all(tree,n=>n.type===TeamContent).map(n=>n.props.team.id),['mine','other']);
 // The directory has just two teams: the common alphabet must still appear below search.
 const alphabet=tree=>find(tree,n=>n.props?.className==='results-alphabet');
 const letterButton=(tree,letter)=>find(alphabet(tree),n=>n.type==='button'&&text(n)===letter);
 const searchInput=tree=>find(tree,n=>n.type==='input'&&n.props.type==='search');
 assert.ok(alphabet(tree));assert.ok(searchInput(tree));
 assert.equal(letterButton(tree,'Vše').props['aria-pressed'],true);
 assert.equal(letterButton(tree,'Z').props.disabled,true);assert.equal(letterButton(tree,'M').props.disabled,false);
 letterButton(tree,'R').props.onClick();tree=mine.render();assert.deepEqual(all(tree,n=>n.type===TeamContent).map(n=>n.props.team.id),['other']);assert.equal(letterButton(tree,'R').props['aria-pressed'],true);
 letterButton(tree,'Vše').props.onClick();tree=mine.render();assert.equal(all(tree,n=>n.type===TeamContent).length,2);
 searchInput(tree).props.onChange({target:{value:'rychlici'}});tree=mine.render();assert.equal(letterButton(tree,'M').props.disabled,true);assert.equal(letterButton(tree,'R').props.disabled,false);
 letterButton(tree,'R').props.onClick();tree=mine.render();assert.deepEqual(all(tree,n=>n.type===TeamContent).map(n=>n.props.team.id),['other']);
 searchInput(tree).props.onChange({target:{value:''}});tree=mine.render();assert.equal(letterButton(tree,'Vše').props['aria-pressed'],true);assert.equal(all(tree,n=>n.type===TeamContent).length,2);
 mine.tabButtons(tree)[1].props.onClick();tree=mine.render();assert.deepEqual(all(tree,n=>n.type===TeamContent).map(n=>n.props.team.id),['mine']);assert.equal(alphabet(tree),undefined);
 const noTeam=await fixture([]);tree=noTeam.render();assert.equal(noTeam.tabButtons(tree)[0].props['aria-selected'],true);assert.equal(all(tree,n=>n.type===TeamContent).length,2);
 noTeam.tabButtons(tree)[1].props.onClick();tree=noTeam.render();assert.match(text(tree),/Zatím nejsi členem žádného týmu/);
 find(tree,n=>n.type==='button'&&text(n)==='Prohlédnout všechny týmy').props.onClick();tree=noTeam.render();assert.equal(noTeam.tabButtons(tree)[0].props['aria-selected'],true);assert.equal(all(tree,n=>n.type===TeamContent).length,2);
 const returning=await fixture(['mine'],{tab:'all',search:'Rychlíci'});tree=returning.render();assert.equal(returning.tabButtons(tree)[0].props['aria-selected'],true);assert.deepEqual(all(tree,n=>n.type===TeamContent).map(n=>n.props.team.id),['other']);
 const returningMine=await fixture(['mine'],{tab:'mine'});tree=returningMine.render();assert.equal(returningMine.tabButtons(tree)[1].props['aria-selected'],true);assert.deepEqual(all(tree,n=>n.type===TeamContent).map(n=>n.props.team.id),['mine']);
});


test('admin notification channels are distinct and email configuration refreshes without guessing a missing status',async()=>{
 const h=hooks();
 let response={checkedAt:'2027-01-01T14:00:00Z',firestore:null,firestoreIssue:null,cloudinary:null};
 let fetches=0,tests=0,pushTests=0;
 const Usage=load('app/components/AdminUsage.tsx',{
  react:h.api,
  '../lib/firebase':{auth:{currentUser:{uid:'admin',getIdToken:async()=>'fixture-token'}}},
  '../lib/pushNotifications':{getAdminUsagePushStatus:async()=>({enabled:true,ready:true}),registerAdminUsagePush:async()=>{},removeAdminUsagePush:async()=>{},testAdminUsagePush:async()=>{pushTests++;}}
 },{fetch:async(url,options)=>{
  assert.equal(url,'/api/admin/usage');
  assert.equal(options.headers.Authorization,'Bearer fixture-token');
  if(options.method==='POST'){tests++;return Response.json({ok:true,emailConfigured:true,emailRecipient:'alerts@example.test'});}
  fetches++;return Response.json(response);
 }}).default;
 const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
 const render=(showNotifications=true)=>h.render(()=>Usage({showNotifications}));
 const channel=(tree,name)=>all(tree,n=>n.props?.className==='admin-notification-channel').find(n=>text(n).includes(name));
 render();await settle();
 let tree=render();
 assert.match(text(channel(tree,'E-mailová upozornění')),/Neověřeno/);
 assert.doesNotMatch(text(channel(tree,'E-mailová upozornění')),/Nenastaveno/);
 render(false);await settle();
 response={...response,emailConfigured:true,emailRecipient:'alerts@example.test'};
 render();await settle();tree=render();
 assert.ok(fetches>=3);
 const phone=channel(tree,'Oznámení v telefonu'),mail=channel(tree,'E-mailová upozornění');
 assert.match(text(mail),/Zapnuto/);
 assert.match(text(mail),/alerts@example.test/);
 assert.doesNotMatch(text(phone),/Otestovat e-mail/);
 assert.doesNotMatch(text(mail),/Otestovat oznámení/);
 const phoneButton=all(phone,n=>n.type==='button').find(n=>text(n)==='Otestovat oznámení');
 const emailButton=all(mail,n=>n.type==='button').find(n=>text(n)==='Otestovat e-mail');
 assert.ok(phoneButton&&emailButton);
 await phoneButton.props.onClick();await settle();
 assert.equal(pushTests,1);
 await emailButton.props.onClick();await settle();
 assert.equal(tests,1);
 tree=render();
 assert.match(text(channel(tree,'E-mailová upozornění')),/Test odeslán/);
 assert.match(text(channel(tree,'Oznámení v telefonu')),/Zkontroluj oznámení v telefonu/);
});
