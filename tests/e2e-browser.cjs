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
let db;
async function seed(){
 assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
 const app=initializeApp({projectId:'demo-run-challenge'}),auth=getAuth(app);db=getFirestore(app);
 const users=[['me','Radek Test'],['a','Adam Test'],['b','Čeněk Test'],['c','Veronika s dlouhou přezdívkou'],['d','Chalupa Test'],['admin','Správce Test']];
 for(const [uid,nickname] of users){await auth.createUser({uid,email:uid==='me'?email:uid+'@example.test',password});await db.doc('users/'+uid).set({nickname,role:uid==='admin'?'admin':'user',email:uid==='me'?email:uid+'@example.test',blocked:false,defaultActivity:'běh'});await db.doc('publicProfiles/'+uid).set({nickname,avatarUrl:'',activityType:'běh'});}
 await db.doc('chatMeta/community').set({enabled:true,revision:'initial'});
 for(const [id,name,distance] of [['short','Krátká testovací','900 m'],['long','Dlouhá testovací','12 km']])await db.doc('recommendedRoutes/'+id).set({name,distance,description:'Testovací trasa',gpxUrl:'https://example.test/'+id+'.gpx',createdAt:Timestamp.now()});
 const date=new Date();date.setHours(0,0,0,0); // current calendar day, never future
 const runs=[['me','běh',5,30,0],['a','běh',8,56,0],['b','běh',3,12,0],['c','běh',10,65,0],['d','běh',2,14,0],['me','chůze',4,60,0],['me','dřepy',0,2,30],['me','kliky',0,1,15]];
 for(const [i,[uid,type,km,minuty,repetitions]] of runs.entries())await db.doc('runs/e2e-'+i).set({uid,nickname:users.find(u=>u[0]===uid)[1],type,activityType:type,km,minuty,repetitions,timestamp:Timestamp.fromDate(date),createdAt:Timestamp.fromDate(date),description:'Testovací záznam',likeCount:0,commentCount:0,teamIds:[]});
}
async function ready(server){for(let i=0;i<180;i++){if(server.exitCode!==null)throw Error('Next dev skončil: '+server.exitCode);try{const r=await fetch(base+'/login');if(r.ok)return;}catch{}await sleep(1000);}throw Error('Testovací server není dostupný');}
async function stable(page){await page.waitForFunction(()=>document.querySelector('.results-overview')&&document.querySelector('.results-person, .results-my-ranking'));await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));}
async function geometry(page){return page.evaluate(()=>{const main=document.querySelector('main'),card=document.querySelector('.results-overview'),grid=card?.querySelector('.app-metric-grid');const rect=e=>{const r=e.getBoundingClientRect();return {x:r.x,w:r.width}};return {main:rect(main),card:rect(card),grid:rect(grid),overflow:document.documentElement.scrollWidth>innerWidth};});}
function compare(a,b,label){for(const k of ['main','card','grid'])for(const p of ['x','w'])assert.ok(Math.abs(a[k][p]-b[k][p])<2,label+' '+k+' '+p+': '+JSON.stringify([a,b]));assert.equal(b.overflow,false,label);}
test('real app: results, social interactions, chat and navigation',{timeout:720000},async(t)=>{
 await seed();mkdirSync('test-artifacts',{recursive:true});const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3100'],{stdio:'inherit',env:{...process.env,NEXT_PUBLIC_FIREBASE_E2E:'1'}});
 let browser;
 try{await ready(server);browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});const page=await browser.newPage({viewport:{width:393,height:800},timezoneId:'Europe/Prague',locale:'cs-CZ'});await page.route('**/*',route=>{const url=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(url.hostname)?route.continue():route.abort();});
 // Public home stays public and no private dashboard HTML is sent before auth.
 await page.goto(base+'/');await page.getByRole('heading',{name:'Každý pohyb se počítá.'}).waitFor();
 assert.equal(await page.locator('.landing-demo-app .home-activity-feed').count(),1);
 assert.equal(await page.locator('.home-activity-feed:not(.landing-demo-app *)').count(),0);
 assert.equal(await page.locator('.landing-preview-slide').count(),5);
 assert.equal(await page.locator('.landing-demo-app .challenges-page .record-summary-card').count(),2);
 assert.equal(await page.locator('.landing-demo-app .weather-hour-card').count(),24);
 assert.equal(await page.locator('.landing-demo-app .activity-measurement-metrics').count(),1);
 await page.getByRole('link',{name:'Přihlásit se',exact:true}).waitFor();
 assert.equal(await page.getByRole('link',{name:'Přidat se k nám',exact:true}).count(),2);
 assert.equal(await page.getByRole('link',{name:'Přihlásit se',exact:true}).count(),1);
 await page.getByRole('button',{name:'Pozastavit automatické posouvání'}).click();
 for(const name of ['Měření trasy','Můj pokrok','Výzvy','Počasí','Záznamy']){
   const control=page.getByRole('button',{name:'Zobrazit '+name,exact:true});
   await control.click();
   await page.waitForFunction(label=>Array.from(document.querySelectorAll('.landing-preview-dots button')).some(btn=>btn.getAttribute('aria-label')===label&&btn.getAttribute('aria-pressed')==='true'),'Zobrazit '+name);
 }
 for(const width of [320,393,768,1280]){
   await page.setViewportSize({width,height:800});
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   const headerGeometry=await page.evaluate(()=>{
     const rect=selector=>document.querySelector(selector).getBoundingClientRect();
     const logo=rect('.landing-brand .app-crest'),title=rect('.landing-brand>span'),button=rect('.landing-nav .landing-button'),header=rect('.landing-header');
     return {logoWidth:logo.width,logoRatio:logo.width/logo.height,logoRight:logo.right,titleLeft:title.left,titleRight:title.right,buttonLeft:button.left,buttonRight:button.right,headerRight:header.right};
   });
   assert.ok(headerGeometry.logoWidth>=(width===320?76:width===393?112:100),JSON.stringify({width,headerGeometry}));
   assert.ok(Math.abs(headerGeometry.logoRatio-584/446)<.035,JSON.stringify({width,headerGeometry}));
   assert.ok(headerGeometry.logoRight<=headerGeometry.titleLeft+1&&headerGeometry.titleRight<=headerGeometry.buttonLeft+1&&headerGeometry.buttonRight<=headerGeometry.headerRight+1,JSON.stringify({width,headerGeometry}));
   const previewGaps=await page.locator('.landing-demo-app > .container').evaluateAll(nodes=>nodes.map(el=>parseFloat(getComputedStyle(el).paddingTop)));
   assert.ok(previewGaps.every(gap=>gap<=8),JSON.stringify({width,previewGaps}));
   const heights=await page.locator('.landing-phone').evaluateAll(nodes=>nodes.map(el=>el.getBoundingClientRect().height));
   assert.ok(Math.max(...heights)-Math.min(...heights)<2,JSON.stringify({width,heights}));
 }
 await page.setViewportSize({width:393,height:800});
 await page.locator('.landing-hero-actions').getByRole('link',{name:'Přidat se k nám',exact:true}).click();
 await page.getByRole('heading',{name:'Přidej se k nám',exact:true}).waitFor();
 const privateHtml=await (await page.request.get(base+'/app')).text();
 assert.doesNotMatch(privateHtml,/<section[^>]*class="home-activity-feed"/);
 await page.goto(base+'/app');await page.waitForURL(base+'/login',{timeout:30000});
 assert.equal(await page.locator('.home-activity-feed').count(),0);
 await page.getByLabel('E-mail',{exact:true}).fill(email);await page.getByLabel('Heslo',{exact:true}).fill(password);await page.getByRole('button',{name:'Přihlásit',exact:true}).click();await page.waitForURL(base+'/app',{timeout:30000});
 // A returning member sees the public marketing page but all entry actions open /app.
 await page.goto(base+'/');
 await page.locator('.landing-nav a[href="/app"]').waitFor();
 assert.equal(await page.getByRole('link',{name:'Do aplikace',exact:true}).count(),3);
 assert.equal(await page.getByRole('link',{name:'Přihlásit se',exact:true}).count(),0);
 assert.equal(await page.getByRole('link',{name:'Přidat se k nám',exact:true}).count(),0);
 assert.equal(await page.locator('.landing-registration-help').count(),0);
 await page.reload();
 await page.locator('.landing-nav a[href="/app"]').waitFor();
 await page.locator('.landing-nav').getByRole('link',{name:'Do aplikace',exact:true}).click();
 await page.waitForURL(base+'/app');
 const failures=[];
 async function stage(name,fn){try{await fn();console.log('AUDIT PASS: '+name);}catch(error){failures.push(name+': '+error.message);console.error('AUDIT FAIL: '+name,error);await page.screenshot({path:'test-artifacts/failure-'+name+'.png',fullPage:true}).catch(()=>{});}}
 await stage('results',async()=>{
 await page.goto(base+'/statistics');await stable(page);
 const button=name=>page.getByRole('button',{name,exact:true});
 await button('Běh').waitFor();
 for(const width of [320,360,393,430,768]){await page.setViewportSize({width,height:800});await button('Kilometry').click();await stable(page);const initial=await geometry(page);assert.equal(initial.overflow,false);
 await button('Abecedně').click();await page.getByRole('navigation',{name:'Abecední navigace'}).waitFor();compare(initial,await geometry(page),'abecedně '+width);
 await button('Tempo').click();await stable(page);compare(initial,await geometry(page),'tempo '+width);
 await button('Já').click();await stable(page);assert.equal(await page.getByRole('searchbox').count(),0);assert.equal(await page.locator('.results-person').count(),0);assert.equal(await page.locator('.results-my-ranking').count(),1);
 await page.getByRole('button',{name:/^Filtry/}).click();await page.getByRole('button',{name:'Zrušit filtry'}).click();assert.equal(await button('Já').getAttribute('aria-pressed'),'true');await button('Hotovo').click();
 await button('Jednotlivci').click();await button('Abecedně').click();await page.getByRole('searchbox').fill('cenek');assert.equal(await page.locator('.results-person').count(),1);await page.getByRole('button',{name:/^Filtry/}).click();await button('Zrušit filtry').click();assert.equal(await button('Abecedně').getAttribute('aria-pressed'),'true');assert.equal(await page.getByRole('searchbox').inputValue(),'cenek');await button('Hotovo').click();await page.getByRole('searchbox').fill('');
 for(const sport of ['Chůze','Dřepy','Kliky','Běh']){await button(sport).click();await stable(page);assert.equal((await geometry(page)).overflow,false,sport+' '+width);}
 }
 await page.screenshot({path:'test-artifacts/results-browser.png',fullPage:true});
 });
 async function until(fn,label){for(let i=0;i<60;i++){if(await fn())return;await sleep(250);}throw Error(label);}
 const errors=[];page.on('pageerror',e=>errors.push(e.message));
 const second=await browser.newPage({viewport:{width:360,height:800},timezoneId:'Europe/Prague',locale:'cs-CZ'});
 await second.route('**/*',route=>{const url=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(url.hostname)?route.continue():route.abort();});
 await second.goto(base+'/login');await second.getByLabel('E-mail',{exact:true}).fill('a@example.test');await second.getByLabel('Heslo',{exact:true}).fill(password);await second.getByRole('button',{name:'Přihlásit',exact:true}).click();await second.waitForURL(base+'/app',{timeout:30000});
 second.on('pageerror',e=>errors.push(e.message));
 await stage('compact-activity-entry',async()=>{
  await page.setViewportSize({width:393,height:720});await page.goto(base+'/app');
  await page.getByRole('button',{name:'Přidat záznam',exact:true}).click();
  const form=page.locator('.activity-entry-compact .run-form-panel'),save=form.getByRole('button',{name:'Uložit aktivitu',exact:true});
  await save.waitFor();
  // Both entry methods and the manual fields are immediately available.
  const gps=form.getByRole('button',{name:/Změřit trasu mobilem/});
  const manual=form.getByText('Aktivitu už mám změřenou',{exact:true});
  await gps.waitFor();await manual.waitFor();
  for(const viewport of [{width:320,height:640},{width:360,height:720},{width:393,height:720}]){
   await page.setViewportSize(viewport);
   await page.waitForFunction(()=>{const gps=document.querySelector('.activity-entry-method-gps'),heading=document.querySelector('.activity-entry-manual-heading'),amount=document.querySelector('input[aria-label="Vzdálenost v kilometrech"]'),footer=document.querySelector('.activity-entry-footer');return [gps,heading,amount,footer].every(el=>{if(!el)return false;const r=el.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});});
   assert.equal(await form.locator('.activity-entry-unit').count(),3);
   assert.equal(await form.getByLabel('Vzdálenost v kilometrech',{exact:true}).inputValue(),'');
  }
  await page.waitForFunction(()=>{const e=document.querySelector('.activity-entry-footer .run-primary-button');if(!e)return false;const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
  await page.screenshot({path:'test-artifacts/compact-activity-entry.png'});
  await form.getByLabel('Vzdálenost v kilometrech',{exact:true}).fill('4.52');
  await form.getByLabel('Minuty',{exact:true}).fill('32');
  await form.getByLabel('Sekundy',{exact:true}).fill('25');
  await page.waitForFunction(()=>{const e=document.querySelector('.activity-entry-footer .run-primary-button');const r=e?.getBoundingClientRect();return r&&r.top>=0&&r.bottom<=innerHeight;});
  await page.screenshot({path:'test-artifacts/compact-activity-entry-filled.png'});
  await form.getByRole('button',{name:'Zahodit',exact:true}).click();await page.getByRole('dialog',{name:'Zahodit aktivitu?'}).getByRole('button',{name:'Zahodit záznam'}).click();
  await form.waitFor({state:'hidden'});
  await page.setViewportSize({width:393,height:800});
 });
 await stage('social',async()=>{
 await page.goto(base+'/app');const card=page.locator('#run-e2e-1');await card.waitFor({timeout:30000});
 const like=card.getByRole('button',{name:/^To se mi líbí/});await like.click();
 await page.waitForFunction(()=>document.querySelector('#run-e2e-1 .activity-social-button')?.getAttribute('aria-pressed')==='true');
 await until(async()=>{const r=(await db.doc('runs/e2e-1').get()).data();return r.likeCount===1&&r.likedBy.includes('me');},'like not persisted');
 const ownerCard=second.locator('#run-e2e-1');await ownerCard.getByRole('button',{name:'To se mi líbí · 1',exact:true}).waitFor();
 await card.locator('.activity-social-button').first().click({delay:750});await page.locator('.social-user-list').getByText('Radek Test',{exact:true}).waitFor();await page.locator('.social-modal').getByRole('button',{name:'Zavřít',exact:true}).click();
 await card.getByRole('button',{name:/^Komentáře/}).click();await page.locator('.social-modal').waitFor();await page.locator('.social-modal-header h2').click();assert.ok(await page.locator('.social-modal').isVisible());await page.mouse.click(4,4);await page.locator('.social-modal').waitFor({state:'hidden'});
 await card.getByRole('button',{name:/^Zrušit To se mi líbí/}).click();await until(async()=>(await db.doc('runs/e2e-1').get()).data().likeCount===0,'unlike not persisted');
 await ownerCard.getByRole('button',{name:'To se mi líbí · 0',exact:true}).waitFor();
 await card.getByRole('button',{name:/^Komentáře/}).click();await page.getByLabel('Nový komentář').fill('Skvělý běh, test!');await page.getByRole('button',{name:'Odeslat komentář'}).click();await page.locator('.social-comment').getByText('Skvělý běh, test!',{exact:true}).waitFor();
 await ownerCard.getByRole('button',{name:'Komentáře · 1',exact:true}).click();await second.locator('.social-comment').getByText('Skvělý běh, test!',{exact:true}).waitFor();assert.equal(await second.getByRole('button',{name:'Smazat komentář'}).count(),0);
 await page.getByRole('button',{name:'Upravit komentář'}).click();await page.getByLabel('Upravit text komentáře').fill('Upravený komentář');await page.locator('.social-comment-edit').getByRole('button',{name:'Uložit',exact:true}).click();await page.locator('.social-comment').getByText('Upravený komentář',{exact:true}).waitFor();
 await second.locator('.social-modal').getByRole('button',{name:'Zavřít',exact:true}).click();await ownerCard.getByRole('button',{name:'Komentáře · 1',exact:true}).click();await second.locator('.social-comment').getByText('Upravený komentář',{exact:true}).waitFor();
 await page.screenshot({path:'test-artifacts/comments-browser.png'});await page.getByRole('button',{name:'Smazat komentář'}).click();await page.getByRole('dialog',{name:'Smazat komentář'}).getByRole('button',{name:'Zrušit'}).click();assert.ok(await page.locator('.social-comment').getByText('Upravený komentář',{exact:true}).isVisible());await page.getByRole('button',{name:'Smazat komentář'}).click();await page.getByRole('dialog',{name:'Smazat komentář'}).getByRole('button',{name:'Smazat komentář'}).click();await page.getByText('Zatím žádné komentáře.',{exact:true}).waitFor();await until(async()=>(await db.doc('runs/e2e-1').get()).data().commentCount===0,'comment count not cleared');
 });
 await stage('chat',async()=>{
 await page.goto(base+'/chat');await second.goto(base+'/chat');await page.getByLabel('Zpráva do společného chatu').waitFor();await second.getByLabel('Zpráva do společného chatu').waitFor();
 await page.getByLabel('Zpráva do společného chatu').fill('Ahoj z testu chatu');await page.getByRole('button',{name:'Odeslat zprávu'}).click();
 const received=second.locator('.chat-message').filter({hasText:'Ahoj z testu chatu'});await received.waitFor({timeout:30000});assert.equal(await received.getByRole('button',{name:'Odstranit zprávu'}).count(),0);
 await received.getByRole('button',{name:'Odpovědět'}).click();await second.getByLabel('Zpráva do společného chatu').fill('Odpověď z druhého účtu');await second.getByRole('button',{name:'Odeslat zprávu'}).click();
 const reply=page.locator('.chat-message').filter({hasText:'Odpověď z druhého účtu'});await reply.waitFor({timeout:30000});await reply.locator('blockquote').getByText('Ahoj z testu chatu',{exact:true}).waitFor();
 await sleep(3200); // respect the production anti-spam interval, without bypassing it
 await page.getByRole('button',{name:'Připojit záznam',exact:true}).click();await page.locator('.chat-record-option').first().getByRole('button').click();await page.getByRole('button',{name:'Odeslat zprávu'}).click();await second.locator('.chat-message.has-records').first().waitFor({timeout:30000});
 await page.screenshot({path:'test-artifacts/chat-browser.png'});await page.locator('.chat-message').filter({has:page.getByText('Ahoj z testu chatu',{exact:true})}).filter({has:page.getByRole('button',{name:'Odstranit zprávu'})}).first().getByRole('button',{name:'Odstranit zprávu'}).click();await second.getByText('Zpráva byla odstraněna.',{exact:true}).waitFor({timeout:30000});
 });
 await page.setViewportSize({width:320,height:780});
 for(const path of ['/myruns','/progress','/teams','/challenges','/gallery','/trainer','/routes','/weather','/profile','/settings','/about','/participants']){
  await stage('page-'+path.slice(1),async()=>{console.log('AUDIT: opening '+path);await page.goto(base+path);if(path==='/participants')await page.waitForURL('**/gallery');await page.locator('main, .container').first().waitFor();assert.equal(new URL(page.url()).pathname,path==='/participants'?'/gallery':path,'unexpected redirect '+path);
  // Capture the loaded view, not just the first skeleton. Weather can legitimately be unavailable in the emulator.
  if(path!=='/weather')await page.waitForFunction(()=>{const main=document.querySelector('main')||document.querySelector('.container');return main&&!main.querySelector('.loading-skeleton-list')&&!Array.from(main.querySelectorAll('p[role=status],p')).some(p=>/^Načítám (obsah|fotografie|tvoje fotografie|profil|tréninkový plán|doporučené trasy|pravidla bodování|uživatele)/.test(p.textContent.trim())&&p.getClientRects().length);},{},{timeout:20000});
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,path+' horizontal overflow');
  if(path==='/myruns'){const pace=page.locator('.activity-card-modern [data-metric-tone=pace] .app-metric-value').first();await pace.waitFor();assert.match(await pace.innerText(),/6[′']00[″"]/,'legacy run pace is derived from distance and time');}
  await page.screenshot({path:'test-artifacts/'+path.slice(1)+'.png',fullPage:true});console.log('AUDIT: basic page '+path);});
 }
 // Separate admin account: no privileges given to the normal test users.
 const admin=await browser.newPage({viewport:{width:360,height:800},timezoneId:'Europe/Prague',locale:'cs-CZ'});
 await admin.route('**/*',route=>{const url=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(url.hostname)?route.continue():route.abort();});
 await admin.goto(base+'/login');await admin.getByLabel('E-mail',{exact:true}).fill('admin@example.test');await admin.getByLabel('Heslo',{exact:true}).fill(password);await admin.getByRole('button',{name:'Přihlásit',exact:true}).click();await admin.waitForURL(base+'/app');
 admin.on('pageerror',e=>errors.push(e.message));
 await stage('admin-overview-and-services',async()=>{
 await admin.goto(base+'/admin');const nav=admin.getByRole('navigation',{name:'Sekce administrace'});await nav.waitFor();
 await admin.locator('.admin-usage').waitFor();
 assert.equal(await admin.getByRole('heading',{name:'Automatická upozornění'}).count(),0,'technical notification controls belong to services');
 assert.equal(await admin.locator('.admin-usage .admin-disclosure').evaluate(el=>el.open),false,'usage details must start closed');
 assert.equal(await admin.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'admin overview overflow');
 await nav.getByRole('button',{name:'Služby',exact:true}).click();
 await admin.locator('.admin-infrastructure summary').waitFor();
 assert.equal(await admin.locator('.admin-infrastructure').evaluate(el=>el.open),false,'infrastructure details start closed');
 await admin.locator('.admin-infrastructure summary').click();
 await admin.getByRole('link',{name:/Seznam Email Profi/}).waitFor();
 assert.equal(await admin.getByRole('link',{name:/Resend –/}).getAttribute('href'),'https://resend.com/domains');
 await admin.setViewportSize({width:320,height:780});
 assert.equal(await admin.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'infrastructure directory overflow');
 await admin.locator('.admin-infrastructure summary').click();
 await admin.setViewportSize({width:360,height:800});
 await admin.getByRole('heading',{name:'Kontrola obrázků'}).waitFor();await admin.getByRole('heading',{name:'Automatická upozornění'}).waitFor();
 await admin.getByRole('heading',{name:'Oznámení v telefonu'}).waitFor();
 await admin.getByRole('heading',{name:'E-mailová upozornění'}).waitFor();
 assert.equal(await admin.locator('.admin-notification-channel').count(),2,'separate phone and email channels');

 await admin.locator('.admin-usage .admin-disclosure summary').click();
 assert.equal(await admin.locator('.admin-usage .admin-disclosure').evaluate(el=>el.open),true);
 await admin.screenshot({path:'test-artifacts/admin-services.png',fullPage:true});
 await admin.setViewportSize({width:320,height:780});
 assert.equal(await admin.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'admin services overflow');
 await admin.setViewportSize({width:360,height:800});
 });
 await stage('admin-users',async()=>{
 await admin.goto(base+'/admin');await admin.getByRole('navigation',{name:'Sekce administrace'}).getByRole('button',{name:'Uživatelé',exact:true}).click();await admin.locator('.admin-user-row').first().waitFor();
 await admin.getByRole('button',{name:/Typ účtu:/}).click();await admin.getByRole('dialog',{name:'Typ účtu'}).getByRole('button',{name:'Aktivní',exact:true}).click();await admin.getByPlaceholder('Jméno nebo e-mail').fill('cenek');await admin.locator('.admin-user-row').filter({hasText:'Čeněk Test'}).click();assert.equal(await admin.locator('.admin-danger-zone').evaluate(e=>e.open),false,'destructive controls start collapsed');await admin.getByRole('button',{name:'Zablokovat uživatele'}).click();await admin.getByRole('dialog',{name:'Zablokovat',exact:true}).getByRole('button',{name:'Zablokovat',exact:true}).click();await until(async()=>(await db.doc('users/b').get()).data().blocked===true,'admin block failed');
 await admin.getByRole('button',{name:'Odblokovat uživatele'}).click();await admin.getByRole('dialog',{name:'Odblokovat',exact:true}).getByRole('button',{name:'Odblokovat',exact:true}).click();await until(async()=>(await db.doc('users/b').get()).data().blocked===false,'admin unblock failed');
 await admin.getByRole('button',{name:'Přidat jako admin'}).click();await admin.getByRole('dialog',{name:'Přidělit roli',exact:true}).getByRole('button',{name:'Přidělit roli',exact:true}).click();await until(async()=>(await db.doc('users/b').get()).data().role==='admin','admin promotion failed');
 await admin.getByRole('button',{name:'Odebrat roli admin'}).click();await admin.getByRole('dialog',{name:'Odebrat roli',exact:true}).getByRole('button',{name:'Odebrat roli',exact:true}).click();await until(async()=>(await db.doc('users/b').get()).data().role!=='admin','admin demotion failed');await admin.getByRole('button',{name:'Zpět na seznam'}).click();
 });
 await stage('admin-scoring',async()=>{
 await admin.goto(base+'/admin');await admin.getByRole('navigation',{name:'Sekce administrace'}).getByRole('button',{name:'Nastavení',exact:true}).click();await admin.getByText('Aktivity a bodování',{exact:true}).click();await admin.locator('input[name=perKm]').fill('10');await admin.getByRole('button',{name:'Uložit nastavení',exact:true}).click();await admin.getByText('Bodování bylo uloženo.',{exact:true}).waitFor();assert.equal((await db.doc('appSettings/runningPoints').get()).data().perKm,10);
 await admin.screenshot({path:'test-artifacts/admin-browser.png',fullPage:true});
 // Real backend scoring after changing rules; compare with the authoritative record.
 await page.goto(base+'/app');const scoreCard=page.locator('#run-e2e-0');await scoreCard.waitFor();await scoreCard.scrollIntoViewIfNeeded();const points=scoreCard.locator('.activity-run-points');await points.waitFor({timeout:30000});await page.waitForFunction(()=>document.querySelector('#run-e2e-0 .activity-run-points strong')?.textContent?.trim()==='+54 bodů');
 });
 await stage('appearance',async()=>{
 await page.goto(base+'/settings');const appearance=page.locator('.appearance-settings');await appearance.waitFor();
 for(const [theme,label] of [['light','Světlý'],['dark','Tmavý'],['default','Výchozí'],['auto','Podle času'],['weather','Podle počasí'],['kids','Dětský']]){
  await appearance.getByRole('button',{name:label,exact:true}).click();await until(async()=>(await db.doc('users/me').get()).data().theme===theme,'theme not saved '+theme);await page.waitForFunction(t=>document.documentElement.dataset.appearance===t,theme);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,theme);await page.screenshot({path:'test-artifacts/theme-'+theme+'.png',fullPage:true});
 }
 await appearance.getByRole('button',{name:/^Vlastní barva/}).click();await appearance.getByLabel('Kód barvy').fill('#FFFFFF');await appearance.getByRole('button',{name:'Použít barvu'}).click();await until(async()=>(await db.doc('users/me').get()).data().customColor.toUpperCase()==='#FFFFFF','custom color not saved');
 await page.reload();await appearance.getByRole('switch',{name:'Barevný přechod'}).waitFor();await page.waitForFunction(()=>document.documentElement.dataset.appearance==='custom');const gradient=appearance.getByRole('switch',{name:'Barevný přechod'});await gradient.scrollIntoViewIfNeeded();await gradient.click();await until(async()=>(await db.doc('users/me').get()).data().gradientEnabled===false,'gradient not saved');
 });
 await stage('trainer-settings',async()=>{
 await page.goto(base+'/settings');
 await page.getByRole('button',{name:/Čas upozornění na dnešní plán/}).click();const picker=page.getByRole('dialog',{name:'Čas upozornění na dnešní plán'});const wheel=picker.getByRole('spinbutton',{name:'Hodiny'});await wheel.waitFor();await wheel.press('Home');for(let i=0;i<9;i++)await wheel.press('ArrowUp');await picker.getByRole('button',{name:'Potvrdit'}).click();await until(async()=>(await db.doc('users/me').get()).data().trainerNotifications?.todayTime==='09:00','trainer time not persisted');await page.getByLabel('Zapnout upozornění na dnešní plán').check();await until(async()=>(await db.doc('users/me').get()).data().trainerNotifications?.today===true,'trainer preference not persisted');
 });
 await stage('routes-user',async()=>{
 await page.goto(base+'/routes');await page.locator('.route-card').first().waitFor();await page.getByRole('button',{name:'Nejkratší'}).click();await page.locator('.route-card').first().filter({hasText:'Krátká testovací'}).waitFor();await page.getByRole('button',{name:'Nejdelší'}).click();await page.locator('.route-card').first().filter({hasText:'Dlouhá testovací'}).waitFor();await page.getByRole('button',{name:'Otevřít podrobnosti trasy Dlouhá testovací'}).click();await page.getByRole('dialog',{name:'Dlouhá testovací'}).waitFor();await page.getByRole('button',{name:'Zavřít podrobnosti'}).click();
 });
 await stage('routes-admin',async()=>{
 await admin.goto(base+'/routes');const route=admin.locator('.route-card').filter({hasText:'Krátká testovací'});await route.locator('.route-card-management > summary').click();await route.getByRole('button',{name:'Upravit',exact:true}).click();await admin.getByLabel('Název trasy',{exact:true}).fill('Upravená testovací');await admin.getByRole('button',{name:'Uložit změny'}).click();await until(async()=>(await db.doc('recommendedRoutes/short').get()).data().name==='Upravená testovací','route edit failed');
 const updated=admin.locator('.route-card').filter({hasText:'Upravená testovací'});await updated.locator('.route-card-management').evaluate(e=>{e.open=true;});await updated.getByRole('button',{name:'Deaktivovat'}).click();await admin.getByRole('dialog',{name:'Deaktivovat trasu'}).getByRole('button',{name:'Deaktivovat trasu'}).click();await until(async()=>(await db.doc('recommendedRoutes/short').get()).data().disabled===true,'route deactivate failed');await page.reload();await page.locator('.route-card').first().waitFor();assert.equal(await page.locator('.route-card').filter({hasText:'Upravená testovací'}).count(),0);
 await admin.locator('.routes-disabled-panel').evaluate(e=>{e.open=true;});await admin.locator('.routes-disabled-row').filter({hasText:'Upravená testovací'}).getByRole('button',{name:'Aktivovat'}).click();await admin.getByRole('dialog',{name:'Aktivovat trasu'}).getByRole('button',{name:'Aktivovat trasu'}).click();await until(async()=>(await db.doc('recommendedRoutes/short').get()).data().disabled===false,'route activate failed');
 });
 await stage('outage-safe-activity-save',async()=>{
  await page.goto(base+'/app');
  const records=async()=>(await db.collection('runs').where('uid','==','me').get()).size;
  const before=await records();
  const openForm=async(km)=>{
   await page.getByRole('button',{name:'Přidat záznam',exact:true}).click();
   const form=page.locator('.activity-entry-compact .run-form-panel');
   await form.getByLabel('Vzdálenost v kilometrech',{exact:true}).fill(km);
   await form.getByLabel('Minuty',{exact:true}).fill('30');
   return form;
  };
  let form=await openForm('3.21');
  await form.getByRole('button',{name:'Uložit aktivitu',exact:true}).evaluate(button=>{button.click();button.click();});
  await until(async()=>await records()===before+1,'double click must create exactly one record');
  await form.waitFor({state:'hidden'});
  // Hold the server unavailable even after reconnect/reload to verify durable
  // storage, then allow the original submission ID to be retried.
  const failCreate=route=>route.fulfill({status:503,json:{error:'Simulated temporary outage'}});
  await page.route('**/api/runs/create',failCreate);
  form=await openForm('3.22');
  await page.context().setOffline(true);
  try{
   await form.getByRole('button',{name:'Uložit aktivitu',exact:true}).click();
   await page.locator('.activity-outbox').getByText(/Bez internetu/).waitFor();
   assert.equal(await records(),before+1);
  }finally{await page.context().setOffline(false);}
  await page.reload();await page.locator('.activity-outbox').waitFor();
  await page.unroute('**/api/runs/create',failCreate);
  // A 503 may already have scheduled an automatic retry. Allow that retry
  // (or use the explicit retry button once it is visible).
  const retry=page.locator('.activity-outbox').getByRole('button',{name:'Zkusit znovu'});
  if(await retry.isVisible())await retry.click();
  await page.waitForFunction(()=>!document.querySelector('.activity-outbox'),{},{timeout:90000});
  assert.equal(await records(),before+2);
 });
 await stage('partial-photo-outage',async()=>{
  await page.goto(base+'/app');
  const before=(await db.collection('runs').where('uid','==','me').get()).size;
  const png=Buffer.from(await page.evaluate(()=>{const c=document.createElement('canvas');c.width=32;c.height=32;const ctx=c.getContext('2d');ctx.fillStyle='green';ctx.fillRect(0,0,32,32);return c.toDataURL('image/png').split(',')[1];}),'base64');
  let firstUploads=0,secondUploads=0,down=true;
  const upload=async route=>{
   const body=route.request().postData()||'';
   const first=body.includes('fixture-first.jpg');
   if(first)firstUploads++;else secondUploads++;
   if(!first&&down)return route.fulfill({status:503,json:{error:'Simulated media outage'}});
   const publicId='dolni-lhota/users/me/fixture-'+(first?'first':'second');
   return route.fulfill({json:{publicId,secureUrl:'https://res.cloudinary.com/dvb4jm8cw/image/upload/v1/'+publicId+'.jpg'}});
  };
  await page.route('**/api/media/upload',upload);
  try{
   await page.getByRole('button',{name:'Přidat záznam',exact:true}).click();
   const form=page.locator('.activity-entry-compact .run-form-panel');
   await form.getByLabel('Vzdálenost v kilometrech',{exact:true}).fill('3.23');
   await form.getByLabel('Minuty',{exact:true}).fill('30');
   await form.locator('input[type=file]').setInputFiles([{name:'fixture-first.png',mimeType:'image/png',buffer:png},{name:'fixture-second.png',mimeType:'image/png',buffer:png}]);
   await form.getByRole('button',{name:'Uložit aktivitu',exact:true}).click();
   await page.locator('.activity-outbox').waitFor();
   assert.equal((await db.collection('runs').where('uid','==','me').get()).size,before);
   assert.equal(firstUploads,1);assert.ok(secondUploads>=1);
   down=false;
   const retry=page.locator('.activity-outbox').getByRole('button',{name:'Zkusit znovu'});
   if(await retry.isVisible())await retry.click();
   await page.waitForFunction(()=>!document.querySelector('.activity-outbox'),{},{timeout:90000});
   const records=await db.collection('runs').where('uid','==','me').get();
   assert.equal(records.size,before+1);
   const saved=records.docs.find(d=>d.data().km===3.23).data();
   assert.equal(saved.imageUrls.length,2);
   assert.equal(firstUploads,1,'confirmed upload must not repeat after a failed second photo');
  }finally{await page.unroute('**/api/media/upload',upload);}
 });
 await stage('community-capacity',async()=>{
  // Synthetic Firestore data only: 100 additional participants and 3,000
  // activities. Existing tests have already checked correctness on tiny data.
  const today=new Date();today.setHours(0,0,0,0);
  for(let offset=0;offset<100;offset+=10){
   const batch=db.batch();
   for(let i=offset;i<offset+10;i++){
    const uid='capacity-'+i,nickname='Test sportovec '+i;
    batch.set(db.doc('users/'+uid),{nickname,role:'user',email:uid+'@example.test',blocked:false,defaultActivity:'běh'});
    batch.set(db.doc('publicProfiles/'+uid),{nickname,avatarUrl:'',activityType:'běh'});
    for(let j=0;j<30;j++){
     const date=new Date(today.getTime()-j*3600000);
     batch.set(db.doc('runs/capacity-'+i+'-'+j),{uid,nickname,type:'běh',activityType:'běh',km:5,minuty:30,tempo:6,timestamp:Timestamp.fromDate(date),createdAt:Timestamp.fromDate(date),description:'Syntetický záznam',likeCount:0,commentCount:0,teamIds:[]});
    }
   }
   await batch.commit();
  }
  const metrics=[];
  for(const [path,selector] of [['/app','.home-activity-feed .activity-card-modern'],['/statistics','.results-person, .results-my-ranking']]){
   const start=Date.now();await page.goto(base+path,{waitUntil:'domcontentloaded'});await page.locator(selector).first().waitFor({timeout:90000});
   metrics.push({path,readyMs:Date.now()-start});
   for(const width of [320,393]){
    await page.setViewportSize({width,height:720});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,path+' '+width);
   }
  }
  console.log('CAPACITY 100 users / 3000 records',JSON.stringify(metrics));
  require('node:fs').writeFileSync('test-artifacts/capacity.json',JSON.stringify({syntheticProfiles:100,syntheticActivities:3000,metrics},null,2));
  await page.setViewportSize({width:393,height:800});
 });
 await stage('manual-logout-navigation',async()=>{
  // Ordinary browser logout returns to the signed-out public introduction.
  await page.goto(base+'/profile');
  await page.getByRole('button',{name:'Odhlásit se',exact:true}).click();
  await page.waitForURL(base+'/',{timeout:30000});
  await page.getByRole('link',{name:'Přihlásit se',exact:true}).waitFor();
  // A protected URL still requires sign-in (logout intent must not leak).
  await page.goto(base+'/profile');
  await page.waitForURL(url=>url.pathname==='/login',{timeout:30000});
  await page.getByRole('heading',{name:'Vítej zpět',exact:true}).waitFor();
  // Simulate the standalone indicator used by installed iOS web apps.
  await second.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true,configurable:true}));
  await second.goto(base+'/profile');
  await second.getByRole('button',{name:'Odhlásit se',exact:true}).click();
  await second.waitForURL(base+'/login',{timeout:30000});
  await second.getByRole('heading',{name:'Vítej zpět',exact:true}).waitFor();
 });
 assert.deepEqual([...failures,...errors],[],'Failed scenarios or uncaught browser errors');
 }finally{if(browser)await browser.close();server.kill('SIGTERM');}
});

