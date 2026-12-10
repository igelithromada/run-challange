const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright-core');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const {mkdirSync}=require('node:fs');
const base='http://127.0.0.1:3100';
const email='browser@example.test',password='Browser-test-123';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function seed(){
 assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
 const app=initializeApp({projectId:'demo-run-challenge'}),auth=getAuth(app),db=getFirestore(app);
 const users=[['me','Radek Test'],['a','Adam Test'],['b','Čeněk Test'],['c','Veronika s dlouhou přezdívkou'],['d','Chalupa Test']];
 for(const [uid,nickname] of users){await auth.createUser({uid,email:uid==='me'?email:uid+'@example.test',password});await db.doc('users/'+uid).set({nickname,role:'user',blocked:false,defaultActivity:'běh'});await db.doc('publicProfiles/'+uid).set({nickname,avatarUrl:'',activityType:'běh'});}
 const date=new Date();date.setHours(0,0,0,0); // current calendar day, never future
 const runs=[['me','běh',5,30,0],['a','běh',8,56,0],['b','běh',3,12,0],['c','běh',10,65,0],['d','běh',2,14,0],['me','chůze',4,60,0],['me','dřepy',0,2,30],['me','kliky',0,1,15]];
 for(const [i,[uid,type,km,minuty,repetitions]] of runs.entries())await db.doc('runs/e2e-'+i).set({uid,nickname:users.find(u=>u[0]===uid)[1],type,activityType:type,km,minuty,repetitions,timestamp:Timestamp.fromDate(date),createdAt:Timestamp.fromDate(date),description:'Testovací záznam',likeCount:0,commentCount:0,teamIds:[]});
}
async function ready(server){for(let i=0;i<180;i++){if(server.exitCode!==null)throw Error('Next dev skončil: '+server.exitCode);try{const r=await fetch(base+'/login');if(r.ok)return;}catch{}await sleep(1000);}throw Error('Testovací server není dostupný');}
async function stable(page){await page.waitForFunction(()=>document.querySelector('.results-overview')&&document.querySelector('.results-person'));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function geometry(page){return page.evaluate(()=>{const main=document.querySelector('main'),card=document.querySelector('.results-overview'),grid=card?.querySelector('.app-metric-grid');const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,w:r.width}};return {main:rect(main),card:rect(card),grid:rect(grid),overflow:document.documentElement.scrollWidth>innerWidth};});}
function compare(a,b,label){for(const k of ['main','card','grid'])for(const p of ['x','w'])assert.ok(Math.abs(a[k][p]-b[k][p])<2,label+' '+k+' '+p+': '+JSON.stringify([a,b]));assert.equal(b.overflow,false,label);}
test('real app: login, results sorting, independent filters and responsive geometry',{timeout:240000},async()=>{
 await seed();mkdirSync('test-artifacts',{recursive:true});const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3100'],{stdio:'inherit',env:{...process.env,NEXT_PUBLIC_FIREBASE_E2E:'1'}});
 let browser;
 try{await ready(server);browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage({viewport:{width:393,height:800},timezoneId:'Europe/Prague',locale:'cs-CZ'});await page.route('**/*',route=>{const url=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(url.hostname)?route.continue():route.abort();});
 await page.goto(base+'/login');await page.getByLabel('E-mail',{exact:true}).fill(email);await page.getByLabel('Heslo',{exact:true}).fill(password);await page.getByRole('button',{name:'Přihlásit',exact:true}).click();await page.waitForURL(base+'/',{timeout:30000});
 await page.goto(base+'/statistics');await stable(page);
 const button=name=>page.getByRole('button',{name,exact:true});
 await button('Běh').waitFor();
 for(const width of [320,360,393,430,768]){await page.setViewportSize({width,height:800});await button('Kilometry').click();await stable(page);const initial=await geometry(page);assert.equal(initial.overflow,false);
 await button('Abecedně').click();await page.getByRole('navigation',{name:'Abecední navigace'}).waitFor();compare(initial,await geometry(page),'abecedně '+width);
 await button('Tempo').click();await stable(page);compare(initial,await geometry(page),'tempo '+width);
 await button('Já').click();await stable(page);assert.equal(await page.getByRole('searchbox').count(),0);assert.equal(await page.locator('.results-person').count(),1);
 await page.getByRole('button',{name:/^Filtry/}).click();await page.getByRole('button',{name:'Zrušit filtry'}).click();assert.equal(await button('Já').getAttribute('aria-pressed'),'true');await button('Hotovo').click();
 await button('Jednotlivci').click();await button('Abecedně').click();await page.getByRole('searchbox').fill('cenek');assert.equal(await page.locator('.results-person').count(),1);await page.getByRole('button',{name:/^Filtry/}).click();await button('Zrušit filtry').click();assert.equal(await button('Abecedně').getAttribute('aria-pressed'),'true');assert.equal(await page.getByRole('searchbox').inputValue(),'cenek');await button('Hotovo').click();await page.getByRole('searchbox').fill('');
 for(const sport of ['Chůze','Dřepy','Kliky','Běh']){await button(sport).click();await stable(page);assert.equal((await geometry(page)).overflow,false,sport+' '+width);}
 }
 await page.screenshot({path:'test-artifacts/results-browser.png',fullPage:true});
 }finally{if(browser)await browser.close();server.kill('SIGTERM');}
});
