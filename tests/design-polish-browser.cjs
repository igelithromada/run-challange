// Isolated browser layout regressions for the approved visual audit.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {chromium}=require('playwright-core');
const ts=require('typescript');
require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,p);
const {customPalette}=require('../app/lib/appearance');
const css=['styles','professional-ui','visual-hierarchy','chat','appearance','icon-palette','weather-effects','activity-track','landing','project-author','design-polish'].map(f=>fs.readFileSync('app/'+f+'.css','utf8')).join('\n');
const metric=(label,value,unit='')=>`<div class="app-metric"><div class="app-metric-heading"><span class="app-metric-icon"></span><span>${label}</span></div><strong class="app-metric-value">${value}${unit?'&nbsp;<small class="app-metric-unit">'+unit+'</small>':''}</strong></div>`;
const preset=(name,label)=>`<button class="appearance-preset" data-preview="${name}" aria-pressed="${name==='custom'}"><span class="appearance-preview">◆</span><span>${label}</span></button>`;
const body=`<div class="app-content-layer">
<main class="container"><section class="home-activity-feed"><article class="activity-card activity-card-modern"><header class="activity-card-top record-card-heading"><div class="activity-avatar"></div><div class="activity-person"><div class="record-card-title-row"><div class="activity-person-name"><span>Veronika s dlouhou přezdívkou</span></div><div class="activity-record-byline"><time class="activity-date">1. 1. 2027 15:08</time></div></div></div></header></article></section></main>
<main class="container statistics-page"><div data-metric-layout="summary" class="app-metric-grid">${metric('Vzdálenost','12,35','km')}${metric('Čas','2&nbsp;h 42&nbsp;min 6&nbsp;s')}${metric('Rychlost','4,5','km/h')}</div></main>
<main class="container settings-page"><section class="tile appearance-settings"><div class="appearance-presets">${[['light','Světlý'],['dark','Tmavý'],['default','Výchozí'],['auto','Podle času'],['weather','Podle počasí'],['kids','Dětský'],['custom','Vlastní barva']].map(x=>preset(...x)).join('')}</div></section></main>
<main class="landing-page"><div class="container landing-features-scope"><div class="app-metric-grid landing-features" data-metric-layout="summary"><article class="app-metric landing-feature"><svg width="28" height="28"></svg><h3>Společné aktivity</h3><p>Krátký popis.</p></article><article class="app-metric landing-feature"><svg width="28" height="28"></svg><h3>Trasy</h3><p>Dlouhý popis funkce aplikace pro všechny zájemce.</p></article></div></div></main><main class="container profile-page"><section class="profile-card tile"><label class="settings-field-label">Přezdívka<input placeholder="Přezdívka" value="Radek"/></label></section></main>
<div class="social-modal"><form class="social-comment-form"><textarea placeholder="Napsat komentář"></textarea></form></div>
<div class="app-toast app-toast-success"><div class="app-toast-content"><span>Vzhled uložen.</span></div><button class="app-toast-close">×</button></div>
</div><button class="floating-chat" aria-label="Chat">●</button>`;
const luminance=c=>{const a=c.match(/[\d.]+/g).slice(0,3).map(Number).map(x=>x/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return a[0]*.2126+a[1]*.7152+a[2]*.0722};
(async()=>{
 const browser=await chromium.launch({args:['--no-sandbox']});
 fs.mkdirSync('test-artifacts/design-polish',{recursive:true});
 try {
  const page=await browser.newPage();
  for(const width of [320,360,393,768,1280])for(const theme of ['default','auto','dark','white','custom']){
   await page.setViewportSize({width,height:800});
   const custom=theme==='custom'?Object.entries(customPalette('#fdca42').variables).map(([k,v])=>k+':'+v).join(';'):'';
   await page.setContent('<!DOCTYPE html><html data-theme="'+(theme==='custom'?'white':theme)+'" data-appearance="'+theme+'" style="'+custom+'"><body>'+body+'</body></html>');
   await page.addStyleTag({content:css});
   const layout=await page.evaluate(()=>{
    const rect=s=>{const r=document.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width};};
    const field=s=>{const el=document.querySelector(s),c=getComputedStyle(el),p=getComputedStyle(el,'::placeholder');return{ink:c.color,bg:c.backgroundColor,placeholder:p.color,opacity:p.opacity};};
    const metricRects=[...document.querySelectorAll('.statistics-page .app-metric-value')].map(e=>{
      const t=e.firstChild;const range=document.createRange();range.setStart(t,Math.max(0,t.length-2));range.setEnd(t,t.length);const number=range.getBoundingClientRect();const unit=e.querySelector('small')?.getBoundingClientRect();return{number: number.y,unit:unit?.y,within:e.scrollWidth<=e.clientWidth+1};
    });
    return {overflow:document.documentElement.scrollWidth>innerWidth,date:parseFloat(getComputedStyle(document.querySelector('.activity-date')).fontSize),dateRect:rect('.activity-date'),grid:rect('.appearance-presets'),custom:rect('[data-preview=custom]'),toast:rect('.app-toast'),chat:rect('.floating-chat'),comment:field('textarea'),nickname:field('input'),metricRects,landing:[...document.querySelectorAll(".landing-feature")].map(e=>{const r=e.getBoundingClientRect(),icon=e.querySelector("svg").getBoundingClientRect();return {top:icon.y-r.y,align:getComputedStyle(e).alignItems,justify:getComputedStyle(e).justifyContent};})};
   });
   const label=width+' '+theme;
   assert.equal(layout.overflow,false,label+' horizontal overflow');
   assert.ok(layout.date>=12,label+' date readable');
   assert.ok(Math.abs(layout.custom.width-layout.grid.width)<2,label+' custom full width');
   assert.ok(layout.toast.bottom<=800&&layout.toast.y>400,label+' toast at bottom');
   assert.ok(layout.toast.right<=layout.chat.x||layout.toast.bottom<=layout.chat.y,label+' toast does not obscure chat');
   for(const f of [layout.comment,layout.nickname]){
    for(const ink of [f.ink,f.placeholder]){const a=luminance(ink),b=luminance(f.bg);assert.ok((Math.max(a,b)+.05)/(Math.min(a,b)+.05)>=4.5,label+' field contrast');}
    assert.equal(f.opacity,'1',label+' placeholder opacity');
   }
   for(const feature of layout.landing){assert.ok(["flex-start","flow-start","start"].includes(feature.align),label+" feature alignment");assert.ok(["flex-start","flow-start","start"].includes(feature.justify),label+" feature height alignment");}
   assert.ok(Math.abs(layout.landing[0].top-layout.landing[1].top)<2,label+" aligned feature icons");
   for(const row of layout.metricRects)assert.ok(row.within,label+' metric fits');
   await page.screenshot({path:'test-artifacts/design-polish/'+width+'-'+theme+'.png',fullPage:true,animations:'disabled'});
   console.log('PASS',label);
  }
 }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
