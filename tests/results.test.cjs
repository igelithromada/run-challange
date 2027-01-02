const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),Module=require('node:module'),ts=require('typescript'),React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
function load(file,deps={}){const filename=path.resolve(file),module={exports:{}},req=Module.createRequire(filename);const code=ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;vm.runInNewContext(code,{module,exports:module.exports,require:name=>{if(name==="react"&&deps[name])return {...deps[name],useSyncExternalStore:(_subscribe,_getSnapshot,getServerSnapshot)=>getServerSnapshot()};if(deps[name])return deps[name];if(name.endsWith('.module.css'))return Object.fromEntries([...fs.readFileSync(path.resolve(path.dirname(filename),name),'utf8').matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m=>[m[1],m[1]]));if(name.endsWith('/useRunningPointsRules'))return {useRunningPointsRules:()=>({rules:load('app/lib/runningPointsConfig.ts').RUN_POINTS,error:false})};if(name.startsWith('.'))for(const ext of ['.ts','.tsx']){const f=path.resolve(path.dirname(filename),name+ext);if(fs.existsSync(f))return load(f,deps);}return req(name);},Date,Map,Set,console},{filename});return module.exports;}
const api=load('app/lib/results.ts');
const run=(uid,km,minuty,date='2026-11-16T10:00:00',type='běh')=>({id:uid+km,uid,km,minuty,type,timestamp:new Date(date)});
const runs=[run('a',1,10),run('a',3,15),run('b',2,20),run('c',8,80,'2026-11-15T12:00:00','chůze'),run('d',10,50,'2026-10-01T12:00:00')];
const profiles={a:{id:'a',nickname:'Radek Pešák'},b:{id:'b',nickname:'Čeněk Novák'}};
test('merged results preserve activity, participant, kilometre, duration and weighted pace calculations with all date/type filters',()=>{
 const filtered=api.resultRuns(runs,'běh','2026-11-16','2026-11-16'),people=api.resultPeople(filtered,profiles,'km');
 assert.equal(filtered.length,3);assert.equal(people.length,2);assert.equal(people[0].km,4);assert.equal(people[0].minutes,25);assert.equal(people[0].count,2);assert.equal(people[0].pace,6.25);
 const metrics=load('app/lib/activityMetrics.ts').activityMetrics(filtered);assert.equal(metrics.km,6);assert.equal(metrics.minutes,45);assert.equal(metrics.pace,7.5);assert.equal(metrics.count,3);
 assert.equal(api.resultRuns(runs,'chůze','','').length,1);assert.equal(api.resultRuns(runs,'běh','2026-11-17','2026-11-16').length,0);
 assert.equal(api.resultRuns(runs,'běh','2026-11-16','').filter(r=>r.uid==='a').length,2);
});
test('search is accent-insensitive, supports partial names and keeps original ranking',()=>{
 const people=api.resultPeople(api.resultRuns(runs,'běh','2026-11-16','2026-11-16'),profiles,'km');
 const found=api.visiblePeople(people,'cEN nOV',false);assert.equal(found.length,1);assert.equal(found[0].uid,'b');assert.equal(found[0].rank,2);
 assert.equal(api.visiblePeople(people,'pes RAD',false)[0].uid,'a');
});
test('Czech alphabetical grouping handles CH, accented consonants and nonletters',()=>{
 for(const [name,letter] of [['Čeněk','Č'],['Řehoř','Ř'],['Šárka','Š'],['Žaneta','Ž'],['Ďábel','D'],['Ája','A'],['Chalupa','CH'],['123','#']])assert.equal(api.resultLetter(name),letter);
 const people=['Iva','Chalupa','Hana','Čeněk','Cyril'].map((name,i)=>({name,uid:String(i)}));
 assert.deepEqual(Array.from(api.visiblePeople(people,'',true),p=>p.name),['Cyril','Čeněk','Hana','Chalupa','Iva']);
});
test('pace ranking puts unknown pace last and duration rounding carries into hours',()=>{
 const people=api.resultPeople([run('missing',1,0),run('known',1,5)],{},'tempo');assert.equal(people[0].uid,'known');assert.equal(people[1].uid,'missing');
 assert.equal(api.formatResultDuration(59.999),'1 h 0 min');
});
function renderResults(overrides={},dataset=runs){let i=0;const initial=[false,'a','běh','jednotlivci','km','rank','2026-11-16','2026-11-16','',profiles,'',null,false,true,0,false,false];for(const [key,value]of Object.entries(overrides))initial[Number(key)]=value;const hooks={...React,useState:()=>[initial[i++],()=>{}]};const blank={__esModule:true,default:()=>null};const Page=load('app/statistics/page.tsx',{react:hooks,'next/navigation':{useRouter:()=>({push(){}})},'firebase/auth':{onAuthStateChanged(){return()=>{};}},'../lib/firebase':{auth:{}},'../lib/useAdminGuard':{__esModule:true,default:()=> 'denied'},'../lib/useCommunityResults':{useCommunityResults:()=>({status:'fallback'})},'../lib/useSharedFirestoreQuery':{useSharedFirestoreQuery:()=>({data:dataset,loading:false,error:null})},'../lib/services/runs':{filteredRunsQuery:()=>({})},'../lib/services/publicProfiles':{getPublicProfiles:async()=>profiles},'../lib/services/community':{readCommunity:async()=>({bySport:{},joinedIds:[]})},'../components/Navbar':blank,'../components/Sidebar':blank,'../components/LoadingSkeleton':blank,'../components/DateTimeField':{__esModule:true,default:function DateTimeField(props){return React.createElement('button',{'aria-label':props.label},props.value||'Vybrat datum');}}}).default;return renderToStaticMarkup(React.createElement(Page));}
test('merged screen retains every existing filter and all five summary values',()=>{
 const html=renderResults();for(const text of ['Já','Jednotlivci','Týmy','Kilometry','Tempo','Od data','Do data','Vzdálenost','Čas','Průměrné tempo','Aktivity','Účastníci','Hledat uživatele podle přezdívky','Abecedně'])assert.ok(html.includes(text),text);
 assert.match(html,/6\u00a0<small class="app-metric-unit">km<\/small>/);assert.match(html,/Stupně vítězů/);
 const mine=renderResults({3:'já'});assert.match(mine,/4\u00a0<small class="app-metric-unit">km<\/small>/);assert.doesNotMatch(mine,/Stupně vítězů/);
});
test('search and alphabetical mode hide the podium without relabelling a found user as the winner',()=>{
 const searched=renderResults({8:'cenek'});assert.doesNotMatch(searched,/Stupně vítězů/);assert.match(searched,/Čeněk Novák/);assert.doesNotMatch(searched,/Radek Pešák/);
 const alpha=renderResults({5:'alpha'});assert.match(alpha,/Abecední navigace/);assert.match(alpha,/data-letter="Č"/);assert.doesNotMatch(alpha,/Stupně vítězů/);
});
test('legacy participants slot opens the personal gallery and results remain unified',()=>{
 let target;load('app/participants/page.tsx',{'next/navigation':{redirect:path=>target=path}}).default();assert.equal(target,'/gallery');
 const items=load('app/lib/navigation.ts').NAVIGATION_ITEMS;assert.equal(items.filter(i=>i.id==='statistics').length,1);assert.equal(items.some(i=>i.id==='participants'),false);
});

test('results show distance and pace without the former award tally',()=>{
 const html=renderResults();assert.doesNotMatch(html,/Odznaky|Ranní ptáče|Noční běh/);
 assert.match(html,/6\u00a0<small class="app-metric-unit">km<\/small>/);
});

test('results keep date filters collapsed and all calculations visible without duplicates',()=>{
 const html=renderResults();assert.match(html,/id="results-filters"[^>]*hidden/);assert.match(html,/aria-controls="results-filters"/);assert.doesNotMatch(html,/<summary>Podrobný souhrn<\/summary>|<summary>Podrobnosti<\/summary>/);assert.doesNotMatch(html,/class="unified-results-summary"/);
});
const treeText=n=>typeof n==='string'?n:typeof n==='number'?String(n):Array.isArray(n)?n.map(treeText).join(''):n?.props?treeText(n.props.children):'';
function findNode(n,p){if(!n)return;if(Array.isArray(n)){for(const c of n){const r=findNode(c,p);if(r)return r;}return;}if(p(n))return n;return findNode(n.props?.children,p);}
test('filter panel opens, personal/date filters apply, ranking mode switches, and reset restores all participants',()=>{
 let index=0;const initial=[false,'a','běh','jednotlivci','km','rank','','','',profiles,'',null,false,true,0,false,false],slots=[];
 const hooks={...React,useState:value=>{const i=index++;if(!(i in slots))slots[i]=i<initial.length?initial[i]:typeof value==='function'?value():value;return[slots[i],next=>slots[i]=typeof next==='function'?next(slots[i]):next];},useEffect(){},useMemo:fn=>fn(),useRef:value=>({current:value})};
 const blank={__esModule:true,default:()=>null};
 const Page=load('app/statistics/page.tsx',{react:hooks,'next/navigation':{useRouter:()=>({push(){}})},'firebase/auth':{onAuthStateChanged(){return()=>{};}},'../lib/firebase':{auth:{}},'../lib/useAdminGuard':{__esModule:true,default:()=> 'denied'},'../lib/useCommunityResults':{useCommunityResults:()=>({status:'fallback'})},'../lib/useSharedFirestoreQuery':{useSharedFirestoreQuery:()=>({data:runs,loading:false,error:null})},'../lib/services/runs':{filteredRunsQuery:()=>({})},'../lib/services/publicProfiles':{getPublicProfiles:async()=>profiles},'../lib/services/community':{readCommunity:async()=>({bySport:{},joinedIds:[]})},'../components/Navbar':blank,'../components/Sidebar':blank,'../components/LoadingSkeleton':blank,'../components/DateTimeField':{__esModule:true,default:function DateTimeField(props){return React.createElement('button',{'aria-label':props.label},props.value||'Vybrat datum');}}}).default;
 const render=()=>{index=0;return Page();};
 let tree=render();assert.equal(findNode(tree,n=>n.props?.id==='results-filters').props.hidden,true);
 findNode(tree,n=>n.type==='button'&&treeText(n).startsWith('Filtry')).props.onClick();tree=render();assert.equal(findNode(tree,n=>n.props?.id==='results-filters').props.hidden,false);
 const input=label=>findNode(tree,n=>n.type?.name==='DateTimeField'&&n.props.label===label);
 input('Od data').props.onChange('2026-11-16');tree=render();input('Do data').props.onChange('2026-11-16');tree=render();
 assert.equal(findNode(tree,n=>typeof n.type==='function'&&n.type.name==='ResultsSummary').props.runs.length,4,'draft dates must not change the active query');
 findNode(tree,n=>n.type==='button'&&treeText(n)==='Hotovo').props.onClick();tree=render();
 findNode(tree,n=>n.type==='button'&&treeText(n)==='Já').props.onClick();
 tree=render();let summary=findNode(tree,n=>typeof n.type==='function'&&n.type.name==='ResultsSummary');assert.equal(summary.props.mine,true);assert.equal(summary.props.runs.length,2);assert.ok(summary.props.runs.every(r=>r.uid==='a'));
 findNode(tree,n=>n.type==='button'&&treeText(n)==='Jednotlivci').props.onClick();tree=render();findNode(tree,n=>n.type==='button'&&treeText(n)==='Tempo').props.onClick();tree=render();summary=findNode(tree,n=>typeof n.type==='function'&&n.type.name==='ResultsSummary');assert.equal(summary.props.metric,undefined);
 findNode(tree,n=>n.type==='button'&&treeText(n).startsWith('Filtry')).props.onClick();tree=render();
 findNode(tree,n=>n.type==='button'&&treeText(n)==='Zrušit filtry').props.onClick();tree=render();findNode(tree,n=>n.type==='button'&&treeText(n)==='Hotovo').props.onClick();tree=render();summary=findNode(tree,n=>typeof n.type==='function'&&n.type.name==='ResultsSummary');assert.equal(summary.props.mine,false);assert.equal(summary.props.runs.length,4);assert.equal(findNode(tree,n=>n.type==='button'&&treeText(n)==='Tempo').props['aria-pressed'],true);
});

test('ranking does not change order or content of summary metrics',()=>{const a=renderResults(),b=renderResults({4:'tempo'});const summary=html=>html.match(/<article[^>]*results-overview[\s\S]*?<\/article>/)[0];assert.equal(summary(a),summary(b));assert.doesNotMatch(a,/PDF celkových výsledků/);});
test('report uses Prague dates and escapes names, includes every sport and separates rankings',()=>{const report=load('app/lib/resultsReport.ts');const at=new Date('2026-11-16T23:30:00Z');const data=[{...run('a',2,10),timestamp:at},{...run('b',3,20),timestamp:at},{...run('c',1,5),timestamp:at,deleting:true}];const html=report.resultsReport(data,{a:{nickname:'<script>alert(1)</script>'},b:{nickname:'Čeněk'}},'2026-11-17','2026-11-17',new Date('2026-12-01'));assert.match(html,/2 aktivit · 2 účastníků/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<script>/);for(const type of ['Běh','Chůze','Dřepy','Kliky'])assert.match(html,new RegExp('<h2>'+type+'</h2>'));assert.equal(report.validReportDate('2026-02-30'),false);});

test('community report keeps whole overlapping events, saved challenge outcomes and late entry rules separate from totals',()=>{const r=load('app/lib/resultsReport.ts');const start=Date.parse('2026-11-16T10:00:00Z'),end=start+3600000;const record={...run('a',5,30),timestamp:new Date(start),createdAt:new Date(end+3600000)};const late={...record,id:'late',km:100,createdAt:new Date(end+49*3600000)};const challenge={id:'c',name:'Společný cíl',kind:'sharedDistance',activityType:'běh',state:'completed',goal:10,sharedProgress:12,startDate:'2026-11-15',endDate:'2026-11-17',participants:[{id:'a',active:true,finalResult:12,result:5,nickname:'Radek'}]};const event={id:'e',name:'Sraz <test>',type:'běh',place:'Hřiště',startsAt:start,endsAt:end,members:{a:'Radek',b:'Čeněk'}};const html=r.resultsReport([record],{},'2026-11-16','2026-11-16',new Date('2026-11-20'),{challenges:[challenge],events:[event],eventRuns:[record,late]});assert.match(html,/1 aktivit · 1 účastníků/);assert.match(html,/12 km \(120 %\)/);assert.match(html,/Sraz &lt;test&gt;/);assert.match(html,/Společný výkon: <b>5 km/);assert.match(html,/Bez záznamu/);assert.doesNotMatch(html,/105 km/);});

test('personal results replace duplicate participant metrics with actual ranking and pace selector',()=>{
 const html=renderResults({3:'já'});
 assert.match(html,/Moje umístění/);
 assert.match(html,/1\. místo/);
 assert.match(html,/z 2 účastníků/);
 assert.match(html,/Tempo/);
 assert.doesNotMatch(html,/Seznam účastníků a výsledků/);
 const pace=renderResults({3:'já',4:'tempo'});
 assert.match(pace,/podle tempa/);
});
test('alphabet contains all letters, unavailable letters are disabled',()=>{
 const html=renderResults({5:'alpha'});
 assert.match(html,/aria-label="Přejít na Č"/);
 assert.match(html,/<button[^>]*disabled[^>]*aria-label="Přejít na Z"/);
});

test('community report prints team places and results without treating teams as individuals', () => {
 const report = load('app/lib/resultsReport.ts');
 const teamChallenge = {
  id:'team', name:'Běh týmů', kind:'distance', scope:'teams', activityType:'běh', state:'completed',
  startDate:'2026-11-15', endDate:'2026-11-17', participants:[],
  teamStandings:[{id:'a',name:'Tým <Alfa>',rank:1,result:18},{id:'b',name:'Beta',rank:2,result:12}],
 };
 const html = report.resultsReport([], {}, '', '', new Date('2026-11-20'), {
  challenges:[teamChallenge], events:[], eventRuns:[],
 });
 assert.match(html, /Týmová výzva/);
 assert.match(html, /<td>1<\/td><th scope="row">Tým &lt;Alfa&gt;<\/th><td>18 km<\/td>/);
 assert.match(html, /<td>2<\/td><th scope="row">Beta<\/th><td>12 km<\/td>/);
});


test('Prague calendar boundaries are exact in winter, summer and both DST transitions',()=>{
 const {pragueMidnight}=load('app/lib/calendarDates.ts');
 for(const [day,start,end,hours] of [
  ['2026-01-15','2026-01-14T23:00:00.000Z','2026-01-15T23:00:00.000Z',24],
  ['2026-07-15','2026-07-14T22:00:00.000Z','2026-07-15T22:00:00.000Z',24],
  ['2026-03-29','2026-03-28T23:00:00.000Z','2026-03-29T22:00:00.000Z',23],
  ['2026-10-25','2026-10-24T22:00:00.000Z','2026-10-25T23:00:00.000Z',25],
 ]){
  assert.equal(pragueMidnight(day).toISOString(),start);
  assert.equal(pragueMidnight(day,true).toISOString(),end);
  assert.equal((+pragueMidnight(day,true)-+pragueMidnight(day))/3600000,hours);
  const items=[-1,0,hours*3600000-1,hours*3600000].map((delta,i)=>({...run('a',1,5),id:String(i),timestamp:new Date(Date.parse(start)+delta)}));
  assert.deepEqual(Array.from(api.resultRuns(items,'běh',day,day),x=>x.id),['1','2']);
 }
 assert.ok(Number.isNaN(+pragueMidnight('2026-02-30')));
});


test('result ledgers preserve all sports, weighted pace and arbitrary date ranges',()=>{
 const ledgerApi=load('app/lib/resultsLedger.ts');
 const data=[run('a',2,20,'2026-11-16T10:00:00Z'),run('a',3,15,'2026-11-17T10:00:00Z'),run('a',1,5,'2026-11-17T11:00:00Z','chůze'),{...run('a',0,2,'2026-11-17T11:00:00Z','kliky'),repetitions:40},{...run('a',100,1),deleting:true},run('a',999,2,'2030-01-01T10:00:00Z')];
 const ledger=ledgerApi.buildUserResultLedger(data,Date.parse('2026-12-01T00:00:00Z'));
 assert.equal(ledger.totals['běh'].km,5);assert.equal(ledger.totals['běh'].pace,7);
 assert.equal(ledger.totals['běh'].count,2);assert.equal(ledger.totals['kliky'].repetitions,40);
 assert.equal(ledger.totals['chůze'].km,1);
 assert.equal(ledger.nextFutureAt,Date.parse('2030-01-01T10:00:00Z'));
 const selected=ledgerApi.selectLedgerSports(ledger.days,'2026-11-17','2026-11-17');
 assert.equal(selected['běh'].km,3);assert.equal(selected['běh'].pace,5);
 assert.equal(selected['kliky'].minutes,2);
 const people=ledgerApi.ledgerPeople([{uid:'a',sports:selected}]);
 assert.equal(people['běh'][0].uid,'a');assert.equal(people['dřepy'].length,0);
 assert.equal(ledgerApi.mergeSportMetrics([{km:2,minutes:20,count:1,repetitions:0,pace:10},{km:3,minutes:15,count:1,repetitions:0,pace:5}],'běh').pace,7);
});

test('server summary renders the same metrics while the full-history listener is disabled',()=>{
 let i=0;
 const initial=[false,'a','běh','jednotlivci','km','rank','2026-11-16','2026-11-16','',profiles,'',null,false,true,0,false,false];
 const hooks={...React,useState:()=>[initial[i++],()=>{}]};
 const blank={__esModule:true,default:()=>null};
 const people=api.resultPeople(api.resultRuns(runs,'běh','2026-11-16','2026-11-16'),profiles,'km');
 const Page=load('app/statistics/page.tsx',{react:hooks,'next/navigation':{useRouter:()=>({push(){}})},'firebase/auth':{onAuthStateChanged(){return()=>{};}},'../lib/firebase':{auth:{}},'../lib/useAdminGuard':{__esModule:true,default:()=> 'denied'},'../lib/useCommunityResults':{useCommunityResults:()=>({status:'ready',bySport:{'běh':people,'chůze':[],'dřepy':[],'kliky':[]}})},'../lib/useSharedFirestoreQuery':{useSharedFirestoreQuery:(key,query,enabled)=>{assert.equal(enabled,false);return{data:[],loading:true,error:null};}},'../lib/services/runs':{filteredRunsQuery:()=>({})},'../lib/services/publicProfiles':{getPublicProfiles:async()=>profiles},'../lib/services/community':{readCommunity:async()=>({bySport:{},joinedIds:[]})},'../components/Navbar':blank,'../components/Sidebar':blank,'../components/LoadingSkeleton':blank,'../components/DateTimeField':{__esModule:true,default:function DateTimeField(props){return React.createElement('button',{'aria-label':props.label},props.value||'Vybrat datum');}}}).default;
 const html=renderToStaticMarkup(React.createElement(Page));assert.match(html,/6\u00a0<small class="app-metric-unit">km<\/small>/);assert.match(html,/Stupně vítězů/);assert.match(html,/Obnovit výsledky/);
});

test('walking uses speed calculated from original distance and full duration, including historical records',()=>{
 const m=load('app/lib/activityMetrics.ts');
 const record={km:11.39,minuty:148+17/60,tempo:13.01};
 const pace=m.recordDisplayPace(record,'chůze');
 assert.ok(Math.abs(m.activityRateValue('chůze',pace)-11.39/(148/60+17/3600))<1e-10);
 assert.equal(m.activityRateMetric('chůze',pace).value,'4,6');
 assert.equal(m.activityRateMetric('chůze',pace).unit,'km/h');
 assert.equal(m.activityRateMetric('chůze',pace,'calculated').label,'Vypočítaná rychlost');
 assert.equal(m.activityRateMetric('běh',m.recordDisplayPace({km:5,minuty:30,tempo:6.1},'běh')).value,'6′06″');
 for(const [km,minutes] of [[0,60],[5,0],[NaN,60],[-1,30],[3,Infinity]]){
   const rate=m.activityRateMetric('chůze',m.paceFromDistance(km,minutes));
   assert.equal(rate.value,'—');assert.equal(rate.unit,undefined);
 }
});

test('walking summary, team and GPS measurement share the correct metrics; running is unchanged',()=>{
 const m=load('app/lib/activityMetrics.ts'),Card=load('app/components/ActivityCardContent.tsx').ActivityCardStats,Gps=load('app/components/ActivityMeasurementMetrics.tsx').default,Summary=load('app/components/ResultMetrics.tsx').default;
 const record={km:11.39,minuty:148+17/60,tempo:13.01};
 const html=renderToStaticMarkup(React.createElement(Card,{run:record,activityType:'chůze'}));
 assert.match(html,/Rychlost/);assert.match(html,/4,6 <small class="app-metric-unit">km\/h<\/small>/);assert.doesNotMatch(html,/Tempo|>\/km</);
 const gps=renderToStaticMarkup(React.createElement(Gps,{distanceKm:record.km,seconds:record.minuty*60,activityType:'chůze'}));
 assert.match(gps,/4,6 <small class="app-metric-unit">km\/h<\/small>/);
 const running=renderToStaticMarkup(React.createElement(Gps,{distanceKm:5,seconds:1800,activityType:'běh'}));
 assert.match(running,/Tempo/);assert.match(running,/6′00″ <small class="app-metric-unit">\/km<\/small>/);
 const totals=m.activityMetrics([run('a',2,20,undefined,'chůze'),run('a',8,120,undefined,'chůze')]);
 // 10 km in 140 minutes = 4.2857 km/h, not the arithmetic mean of 6 and 4.
 const summary=renderToStaticMarkup(React.createElement(Summary,{totals,type:'chůze'}));
 assert.match(summary,/Průměrná rychlost/);assert.match(summary,/4,3\u00a0<small class="app-metric-unit">km\/h<\/small>/);
 assert.doesNotMatch(summary,/Průměrné tempo|>\/km</);
 const gap=m.activityRateGap('chůze',15,12);
 assert.equal(gap,'1 km/h'); // 5 minus 4, not 60 / (15 - 12)
 assert.equal(m.activityRateGap('běh',7,6),'1′00″ /km');
 const ranked=api.resultPeople([run('slow',4,60,undefined,'chůze'),run('fast',5,60,undefined,'chůze'),run('no-time',2,0,undefined,'chůze')],{},'tempo');
 assert.deepEqual(Array.from(ranked,p=>p.uid),['fast','slow','no-time']);
});

test('walking weekly chart shows weighted speed and no running pace',()=>{
 const Chart=load('app/components/ProgressChart.tsx').default;
 const html=renderToStaticMarkup(React.createElement(Chart,{activityType:'chůze',referenceDate:'2026-11-18',runs:[run('a',2,20),run('b',8,120)] .map(r=>({...r,type:'chůze'}))}));
 assert.match(html,/Průměrná rychlost/);assert.match(html,/4,3\u00a0<small class="app-metric-unit">km\/h<\/small>/);
 assert.doesNotMatch(html,/Průměrné tempo|>\/km</);
});

test('walking statistics uses speed filter, fastest participant and speed gap in personal results',()=>{
 const walks=[run('a',4,60,undefined,'chůze'),run('b',5,60,undefined,'chůze')];
 const html=renderResults({2:'chůze',4:'tempo'},walks);
 assert.match(html,/>Rychlost<\/button>/);assert.match(html,/Průměrná rychlost/);assert.doesNotMatch(html,/Průměrné tempo|>\/km</);
 const mine=renderResults({2:'chůze',3:'já',4:'tempo'},walks);
 assert.match(mine,/2\. místo/);assert.match(mine,/podle rychlosti/);assert.match(mine,/Ztráta na první místo<\/span><strong>1 km\/h/);
});

test('planned walking speed converts legacy plans without reinterpreting or modifying unchanged stored pace',()=>{
 const e=load('app/lib/eventPace.ts');
 assert.equal(e.eventPaceInput('chůze','12:00'),'5');
 assert.equal(e.eventPaceMetric('chůze','13:20').value,'4,5');
 assert.equal(e.eventPaceMetric('chůze','13:20').unit,'km/h');
 assert.equal(e.eventPaceForStorage('chůze','4,5'),'13:20');
 assert.equal(e.eventPaceForStorage('chůze','4.5'),'13:20');
 assert.equal(e.eventPaceForStorage('chůze','4,6',{type:'chůze',pace:'13:01'}),'13:01');
 assert.equal(e.eventPaceForStorage('chůze','6:30'),null);
 assert.equal(e.eventPaceForStorage('chůze','0'),null);
 assert.equal(e.eventPaceForStorage('chůze',''),'');
 assert.equal(e.eventPaceForStorage('běh','6:30'),'6:30');
 assert.equal(e.eventPaceMetric('chůze','volně').unit,undefined);
 assert.equal(e.eventPaceForStorage('chůze','volně',{type:'chůze',pace:'volně'}),'volně');
});

test('legacy free-form walking plans with explicit pace or speed units show only km/h',()=>{
 const e=load('app/lib/eventPace.ts');
 for(const legacy of ['13:20 min/km','13′20″ /km','13,333333 min/km','4,5 km/h','4.5km / h']){
   assert.equal(e.eventPaceInput('chůze',legacy),'4,5',legacy);
   assert.equal(e.eventPaceMetric('chůze',legacy).value,'4,5',legacy);
   assert.equal(e.eventPaceMetric('chůze',legacy).unit,'km/h',legacy);
   assert.equal(e.eventPaceForStorage('chůze','4,5',{type:'chůze',pace:legacy}),legacy);
 }
 assert.equal(e.eventPaceMetric('chůze','volně').value,'volně');
 assert.equal(e.eventPaceMetric('běh','6:30').value,'6:30');
});

test('PDF export displays walking speed, walking rank and walking event speed while running keeps pace',()=>{
 const report=load('app/lib/resultsReport.ts');
 const start=Date.parse('2026-11-16T10:00:00Z'),end=start+3600000;
 const walk={...run('a',5,60,undefined,'chůze'),timestamp:new Date(start),createdAt:new Date(end)};
 const jog={...run('b',5,30),timestamp:new Date(start)};
 const event={id:'w',name:'Procházka',type:'chůze',place:'Hřiště',startsAt:start,endsAt:end,members:{a:'Radek'}};
 const html=report.resultsReport([walk,jog],{},'','',new Date('2026-11-20'),{events:[event],eventRuns:[walk],challenges:[]});
 const walking=html.match(/<h2>Chůze<\/h2>[\s\S]*?<\/section>/)[0];
 assert.match(walking,/Průměrná rychlost<\/span><b>5 km\/h/);assert.match(walking,/<th>Rychlost km\/h<\/th><th>Pořadí rychlosti<\/th>/);assert.doesNotMatch(walking,/Tempo| \/km/);
 const running=html.match(/<h2>Běh<\/h2>[\s\S]*?<\/section>/)[0];
 assert.match(running,/Průměrné tempo<\/span><b>6′00″ \/km/);
 assert.match(html,/Průměrná rychlost: 5 km\/h/);
});


test('community event labels do not duplicate km or min/km, and preserve legacy text',()=>{
 const e=load('app/lib/eventPace.ts');
 const metric=(actual,expected)=>assert.deepEqual({...actual},expected);
 for(const distance of ['6','6 km','6km','6 km km'])metric(e.eventDistanceMetric(distance),{value:'6',unit:'km'});
 metric(e.eventDistanceMetric('6–8 km'),{value:'6–8',unit:'km'});
 metric(e.eventDistanceMetric('podle nálady'),{value:'podle nálady',unit:undefined});
 metric(e.eventPaceMetric('běh','6:30 min/km'),{label:'Tempo',value:'6:30',unit:'min/km'});
 metric(e.eventPaceMetric('běh','volně'),{label:'Tempo',value:'volně',unit:undefined});
 assert.equal(e.eventPaceMetric('chůze','13:20 min/km').unit,'km/h');
});
