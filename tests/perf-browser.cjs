const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright-core');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {mkdirSync,writeFileSync,readdirSync,statSync,readFileSync}=require('node:fs');
const {join}=require('node:path');
const {gzipSync}=require('node:zlib');
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const base='http://127.0.0.1:3100';
const mode=process.env.PERF_LABEL;
assert.ok(['before','after'].includes(mode));
assert.equal(process.env.NEXT_PUBLIC_FIREBASE_E2E,'1');
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
async function seed(){
 const app=initializeApp({projectId:'demo-run-challenge'}),auth=getAuth(app),db=getFirestore(app);
 const today=new Date();today.setHours(0,0,0,0);
 const batch=db.batch();
 for(let i=0;i<20;i++){const uid='perf-'+i;const name='Sportovec '+i;
 if(i===0)await auth.createUser({uid,email:'perf@example.test',password:'Performance-1234'});
 batch.set(db.doc('users/'+uid),{nickname:name,role:'user',email:i===0?'perf@example.test':uid+'@example.test',blocked:false,defaultActivity:'běh',theme:'weather',customColor:'#36D1DC',gradientEnabled:true});
 batch.set(db.doc('publicProfiles/'+uid),{nickname:name,avatarUrl:'',activityType:'běh'});
 for(let j=0;j<20;j++){const time=new Date(today.getTime()-j*86400000);batch.set(db.doc('runs/perf-'+i+'-'+j),{uid,nickname:name,type:'běh',activityType:'běh',km:5,minuty:30,tempo:6,timestamp:Timestamp.fromDate(time),createdAt:Timestamp.fromDate(time),description:'Testovací záznam',likeCount:0,commentCount:0,teamIds:[]});}}
 batch.set(db.doc('chatMeta/community'),{enabled:true,revision:'initial'});await batch.commit();
}
function assets(dir){return readdirSync(dir).flatMap(name=>{const p=join(dir,name);return statSync(p).isDirectory()?assets(p):[p];});}
function sizes(){const files=assets('.next/static');return Object.fromEntries(['js','css'].map(ext=>{const list=files.filter(p=>p.endsWith('.'+ext));return [ext,{files:list.length,bytes:list.reduce((s,p)=>s+statSync(p).size,0),gzip:list.reduce((s,p)=>s+gzipSync(readFileSync(p)).length,0)}]}));}
async function ready(server){for(let i=0;i<90;i++){if(server.exitCode!==null)throw Error('server exited');try{if((await fetch(base+'/login')).ok)return;}catch{}await sleep(1000);}throw Error('server unavailable');}
async function main(){await seed();const server=spawn(process.execPath,['node_modules/next/dist/bin/next','start','--hostname','127.0.0.1','--port','3100'],{stdio:'inherit',env:process.env});let browser;
try{await ready(server);browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});const samples=[];
for(let i=0;i<3;i++){const context=await browser.newContext({viewport:{width:360,height:800},timezoneId:'Europe/Prague',locale:'cs-CZ',serviceWorkers:'block'});const page=await context.newPage();const counters={};let measure=false;
 await context.route('**/*',async route=>{const u=new URL(route.request().url());if(!['127.0.0.1','localhost'].includes(u.hostname))return route.abort();if(measure&&u.port==='3100'&&u.pathname.startsWith('/api/'))counters[u.pathname]=(counters[u.pathname]||0)+1;
 if(u.pathname==='/api/weather'){const now=new Date().toISOString();await sleep(100);return route.fulfill({json:{configured:true,source:'Fixture',observedAt:now,fetchedAt:now,current:{isDay:true,temperature:{degrees:4},weatherCondition:{type:'CLOUDY',description:{text:'Zataženo'}}},hourly:[]}});}return route.continue();});
 await page.goto(base+'/login');await page.getByLabel('E-mail',{exact:true}).fill('perf@example.test');await page.getByLabel('Heslo',{exact:true}).fill('Performance-1234');await page.getByRole('button',{name:'Přihlásit',exact:true}).click();await page.waitForURL(base+'/app');await page.locator('#run-perf-0-0').waitFor({timeout:30000});
 // Fresh document; Firebase auth persisted, no SW, routed HTTP disables browser cache.
 const cdp=await context.newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
 for(const [path,selector] of [['/app','#run-perf-0-0'],['/statistics','.results-person'],['/myruns','.activity-card-modern'],['/progress','.progress-section-title'],['/weather','.weather-hour-section']]){
  for(const k of Object.keys(counters))delete counters[k];measure=true;const start=performance.now();await page.goto(base+path,{waitUntil:'domcontentloaded'});if(path==='/weather'){await page.waitForFunction(()=>document.body.textContent.includes('Zataženo'),{},{timeout:30000});}else await page.locator(selector).first().waitFor({timeout:30000});const readyMs=performance.now()-start;
  await sleep(1200);const metrics=await page.evaluate(()=>{const entries=performance.getEntriesByType('resource');const nav=performance.getEntriesByType('navigation')[0];return {js:entries.filter(e=>new URL(e.name).pathname.endsWith('.js')).reduce((s,e)=>s+e.encodedBodySize,0),css:entries.filter(e=>new URL(e.name).pathname.endsWith('.css')).reduce((s,e)=>s+e.encodedBodySize,0),resources:entries.length,dom:document.querySelectorAll('*').length,domContentLoaded:nav?.domContentLoadedEventEnd||0,heap:performance.memory?.usedJSHeapSize||null};});
  measure=false;samples.push({path,iteration:i,readyMs:Math.round(readyMs),api:{...counters},...metrics});}
 await context.close();
}
const report={mode,build:sizes(),samples};mkdirSync('test-artifacts',{recursive:true});writeFileSync('test-artifacts/performance-'+mode+'.json',JSON.stringify(report,null,2));console.log('PERFORMANCE REPORT',JSON.stringify(report));
}finally{await browser?.close();server.kill('SIGTERM');}}
main().catch(e=>{console.error(e);process.exitCode=1;});
