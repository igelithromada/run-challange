const assert=require('node:assert/strict');
const fs=require('node:fs');
const {spawn}=require('node:child_process');
const {chromium}=require('playwright-core');
const {initializeApp}=require('firebase-admin/app');
const {getAuth}=require('firebase-admin/auth');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
const base='http://127.0.0.1:3100',password='Audit-only-1234';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const output='test-artifacts/design-audit';
const date=(offset=0)=>{const d=new Date();d.setDate(d.getDate()+offset);return d.toLocaleDateString('sv-SE',{timeZone:'Europe/Prague'});};
async function seed(){
 assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,'127.0.0.1:9099');
 assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8080');
 const app=initializeApp({projectId:'demo-run-challenge'}),auth=getAuth(app),db=getFirestore(app),now=Timestamp.now(),joined=Timestamp.fromMillis(Date.now()-14*86400000);
 for(const [uid,nickname] of [['me','Radek Test'],['a','Veronika s dlouhou přezdívkou'],['b','Adam Test'],['admin','Správce Test']]){
  await auth.createUser({uid,email:uid+'@example.test',password});
  await db.doc('users/'+uid).set({nickname,email:uid+'@example.test',role:uid==='admin'?'admin':'user',blocked:false,defaultActivity:'běh',theme:'default',gradientEnabled:true});
  await db.doc('publicProfiles/'+uid).set({nickname,avatarUrl:'',activityType:'běh'});
 }
 await db.doc('chatMeta/community').set({enabled:true,revision:'initial'});
 const team={name:'Lhotecké běžecké naděje',nameKey:'lhotecke',description:'Chodíme a běháme společně v okolí obce. Přidej se k nám!',createdBy:'me',managerId:'me',memberCount:2,createdAt:joined,stats:{runningKm:31,runningActivities:6,walkingKm:12,walkingActivities:3}};
 await db.doc('teams/team-a').set(team);
 for(const uid of ['me','a']){await db.doc('teams/team-a/members/'+uid).set({userId:uid,joinedAt:joined,active:true});await db.doc('teams/team-a/membershipHistory/'+uid).set({userId:uid,joinedAt:joined,active:true});}
 await db.doc('teams/team-b').set({...team,name:'Sousedé na procházce',nameKey:'sousede',createdBy:'b',managerId:'b',memberCount:1});
 await db.doc('teams/team-b/members/b').set({userId:'b',joinedAt:joined,active:true});
 for(const [i,[uid,kind,km,minuty,repetitions]] of [['me','běh',6.22,49.87,0],['a','běh',8.4,64,0],['b','běh',3.14,18,0],['me','chůze',12.15,165,0],['me','dřepy',0,2,35],['me','kliky',0,1.5,15],['me','běh',5.21,30.23,0]].entries()){
  const timestamp=Timestamp.fromMillis(Date.now()-i*86400000-3600000);
  await db.doc('runs/audit-'+i).set({uid,nickname:uid==='a'?'Veronika s dlouhou přezdívkou':uid==='b'?'Adam Test':'Radek Test',type:kind,activityType:kind,km,minuty,repetitions,timestamp,createdAt:timestamp,description:'Zkušební záznam z výletu kolem Dolní Lhoty.',likeCount:i,commentCount:i===0?2:0,teamIds:[]});
 }
 for(const [id,name,kind,goal] of [['run','Lednová běžecká výzva s delším názvem','distance',100],['shared','Společně kolem světa','sharedDistance',200]]){
  await db.doc('challenges/'+id).set({name,nameKey:id,description:'Každý kilometr se počítá. Cílem je pravidelnost a radost z pohybu.',createdBy:'me',kind,activityType:'běh',goal,startDate:date(-1),endDate:date(30),startMonth:date(-1).slice(0,7),state:'active',participantCount:2,sharedProgress:14.62,createdAt:joined});
  for(const uid of ['me','a'])await db.doc('challenges/'+id+'/participants/'+uid).set({userId:uid,joinedAt:joined,active:true,result:uid==='me'?6.22:8.4});
 }
 await db.doc('communityEvents/event-a').set({name:'Společný nedělní běh',place:'U hřiště v Dolní Lhotě',description:'Pohodové tempo, přátelská atmosféra.',type:'běh',startsAt:Date.now()+86400000,endsAt:Date.now()+90000000,distance:'6 km',pace:'7:00 min/km',repetitions:'',owner:'me',author:'Radek Test',members:{me:'Radek Test',a:'Veronika s dlouhou přezdívkou'}});
 for(const [id,name,distance,difficulty] of [['short','Dolnolhotský okruh','6,3 km','moderate'],['long','Lesní trasa s delším názvem','12 km','hard']])await db.doc('recommendedRoutes/'+id).set({name,distance,difficulty,activity:'běh i chůze',description:'Trasa lesem a kolem obce. Vhodná pro výlet s rodinou, s krásnými výhledy do okolí.',gpxUrl:'https://example.test/'+id+'.gpx',createdAt:now});
 return db;
}
async function ready(server){for(let i=0;i<120;i++){if(server.exitCode!==null)throw Error('server exited');try{if((await fetch(base+'/login')).ok)return;}catch{}await sleep(1000);}throw Error('server unavailable');}
const report=[];
async function capture(page,name,selector,options={}){
 try{
  if(options.path)await page.goto(base+options.path);
  if(options.protected!==false){
   await page.locator('.entry-auth-gate').waitFor({state:'hidden',timeout:30000});
   await page.locator('.app-content-layer').waitFor({state:'visible',timeout:30000});
  }
  if(selector)await page.locator(selector).first().waitFor({state:'visible',timeout:25000});
  await page.waitForFunction(()=>!document.querySelector('.entry-auth-gate')&&!document.querySelector('.loading-skeleton-list'),{},{timeout:20000}).catch(()=>{});
  await page.evaluate(()=>document.fonts.ready);
  await sleep(350);
  const metrics=await page.evaluate(()=>{
   const el=document.documentElement;
   const selectors='button, [role=button], input, textarea, select, a[href]';
   const small=[...document.querySelectorAll(selectors)].filter(x=>{const r=x.getBoundingClientRect();return r.width>0&&r.height>0&&r.width<44&&r.height<44&&getComputedStyle(x).visibility!=='hidden';}).map(x=>({text:(x.getAttribute('aria-label')||x.textContent||'').trim().slice(0,70),w:Math.round(x.getBoundingClientRect().width),h:Math.round(x.getBoundingClientRect().height),cls:x.className?.toString().slice(0,100)})).slice(0,35);
   return {width:innerWidth,height:el.scrollHeight,overflow:el.scrollWidth>innerWidth,theme:el.dataset.appearance,small,headings:[...document.querySelectorAll('h1,h2,h3')].map(e=>e.textContent?.trim().slice(0,100)).slice(0,25),visibleText:document.body.innerText.slice(0,220)};
  });
  await page.screenshot({path:output+'/'+name+'.png',fullPage:true,animations:'disabled'});
  report.push({name,ok:true,...metrics});console.log('AUDIT',name,metrics.width,metrics.overflow,metrics.visibleText.replaceAll('\n',' ').slice(0,80));
 }catch(e){report.push({name,ok:false,error:String(e).slice(0,240)});console.error('AUDIT FAILURE',name,String(e).slice(0,200));await page.screenshot({path:output+'/failed-'+name+'.png',fullPage:true}).catch(()=>{});}
}
async function main(){
 const db=await seed();fs.mkdirSync(output,{recursive:true});
 const server=spawn(process.execPath,['node_modules/next/dist/bin/next','dev','--hostname','127.0.0.1','--port','3100'],{stdio:'inherit',env:{...process.env,NEXT_PUBLIC_FIREBASE_E2E:'1'}});
 let browser;
 try{
  await ready(server);browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});
  const page=await browser.newPage({viewport:{width:393,height:800},timezoneId:'Europe/Prague',locale:'cs-CZ'});
  await page.route('**/*',route=>{const u=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort();});
  await capture(page,'public-home','.landing-hero',{path:'/',protected:false});
  await capture(page,'login','#auth-title',{path:'/login',protected:false});
  await page.getByLabel('E-mail',{exact:true}).fill('me@example.test');await page.getByLabel('Heslo',{exact:true}).fill(password);await page.getByRole('button',{name:'Přihlásit',exact:true}).click();
  await page.waitForURL(base+'/app',{timeout:30000});await page.locator('.home-activity-feed').waitFor();
  const views=[['home','/app','.home-activity-feed'],['myrecords','/myruns','.myruns-page'],['progress','/progress','.progress-page'],['teams','/teams','.teams-page'],['team-detail','/teams/team-a','.team-detail-page'],['challenges','/challenges','.challenges-page'],['challenge-detail','/challenges/run','.challenge-detail-page'],['shared-detail','/challenges/shared','.challenge-detail-page'],['event-detail','/challenges/events/event-a','.challenge-detail-page'],['gallery','/gallery','.my-gallery-page'],['trainer','/trainer','.trainer-page'],['routes','/routes','.routes-page'],['weather','/weather','.weather-page'],['profile','/profile','.profile-page'],['settings','/settings','.settings-page'],['about','/about','.about-page'],['results','/statistics','.statistics-page'],['public-profile','/user/a','.user-page-modern'],['chat','/chat','.chat-page'],['android','/android','main'],['terms','/terms','main'],['privacy','/privacy','main']];
  for(const [name,path,selector] of views)await capture(page,name,selector,{path,protected:!['android','terms','privacy'].includes(name)});
  await page.goto(base+'/app');await page.locator('.home-activity-feed').waitFor();await page.getByRole('button',{name:'Přidat záznam',exact:true}).click();await capture(page,'entry-dialog','.run-form-panel');
  await page.goto(base+'/app');await page.locator('.home-activity-feed').waitFor();
  for(const width of [320,360,768,1280]){
   await page.setViewportSize({width,height:800});
   for(const [name,path,sel] of [['home','/app','.home-activity-feed'],['results','/statistics','.statistics-page'],['team','/teams/team-a','.team-detail-page'],['progress','/progress','.progress-page']])await capture(page,name+'-'+width,sel,{path});
  }
  await page.setViewportSize({width:393,height:800});
  for(const theme of ['auto','weather','light','dark','kids','custom']){
   await db.doc('users/me').update({theme,customColor:'#fdca42'});
   await page.goto(base+'/settings');await page.locator('.appearance-settings').waitFor();
   await page.waitForFunction(t=>document.documentElement.dataset.appearance===t,theme,{timeout:10000}).catch(()=>{});
   await capture(page,'theme-'+theme,'.appearance-settings');
   await capture(page,'feed-'+theme,'.home-activity-feed',{path:'/app'});
  }
  const admin=await browser.newPage({viewport:{width:360,height:800},timezoneId:'Europe/Prague',locale:'cs-CZ'});
  await admin.route('**/*',route=>{const u=new URL(route.request().url());return ['127.0.0.1','localhost'].includes(u.hostname)?route.continue():route.abort();});
  await admin.goto(base+'/login');await admin.getByLabel('E-mail',{exact:true}).fill('admin@example.test');await admin.getByLabel('Heslo',{exact:true}).fill(password);await admin.getByRole('button',{name:'Přihlásit',exact:true}).click();await admin.waitForURL(base+'/app');
  await capture(admin,'admin-overview','.admin-page',{path:'/admin'});
  for(const label of ['Služby','Uživatelé','Nastavení']){
   await admin.getByRole('navigation',{name:'Sekce administrace'}).getByRole('button',{name:label,exact:true}).click();await capture(admin,'admin-'+label,'.admin-page');
  }
  for(const [name,path,sel] of [['admin-logo','/admin/logo','main'],['admin-records','/admin/me/records','.admin-records-page'],['admin-gallery','/admin/me/gallery','.admin-gallery-page']])await capture(admin,name,sel,{path});
 }finally{fs.writeFileSync(output+'/report.json',JSON.stringify(report,null,2));await browser?.close();server.kill('SIGTERM');}
}
main().catch(e=>{console.error(e);process.exitCode=1;});
