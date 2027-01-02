const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {chromium}=require('playwright-core');
require.extensions['.ts']=(mod,filename)=>mod._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,filename);
const {bindVisibleViewport}=require('../app/lib/visibleViewport');
const css=['styles','professional-ui','visual-hierarchy','chat','appearance','icon-palette','weather-effects','activity-track','landing','project-author','design-polish','overlay-viewport'].map(name=>fs.readFileSync('app/'+name+'.css','utf8')).join('\n')+'\n*,*::before,*::after{transition:none!important;animation:none!important}';
const html=(theme,content)=>'<html data-theme="'+theme+'"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body>'+content+'</body></html>';

test('chat composing row meets the visible display edge, including the keyboard, without reflow during zoom',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const context=await browser.newContext({viewport:{width:393,height:740},isMobile:true,hasTouch:true,deviceScaleFactor:2});
  const page=await context.newPage();
  const cdp=await context.newCDPSession(page);
  const markup='<div class="app-content-layer"><main class="container chat-page"><h1 class="sr-only">Společný chat</h1><div class="chat-messages" role="log">'+Array.from({length:20},(_,i)=>'<article class="chat-message"><p>Zpráva číslo '+i+' – text pro zkoušku posunutí.</p><button class="chat-reply-button">Odpovědět</button></article>').join('')+'</div><div class="chat-composer-dock"><small class="chat-hint"><span class="chat-keyboard-hint">Enter odešle</span><span>0/1000</span></small><form class="chat-compose"><button class="ui-icon-button chat-attach-record" type="button">+</button><textarea id="chat-text" rows="2" placeholder="Napiš zprávu…"></textarea><button class="run-primary-button">➤ <span>Odeslat</span></button></form></div></main></div>';
  for(const [width,height] of [[320,600],[360,740],[393,760],[430,800]])for(const theme of ['white','default']){
   await page.setViewportSize({width,height});
   await page.setContent(html(theme,markup));
   await page.addStyleTag({content:css});
   // Simulate Chrome Android's visual-only keyboard resize without changing
   // the layout viewport, which is exactly the case dvh alone cannot cover.
   await page.addScriptTag({content:'window.viewportDescriptor=Object.getOwnPropertyDescriptor(window,"visualViewport");window.testViewport=Object.assign(new EventTarget(),{width:innerWidth,height:innerHeight,offsetTop:0,offsetLeft:0,scale:1});Object.defineProperty(window,"visualViewport",{configurable:true,value:window.testViewport});window.unbind=('+bindVisibleViewport.toString()+')(document.querySelector(".chat-page"),"chat-viewport");'});
   const box=sel=>page.locator(sel).boundingBox();
   const assertBottom=async(bottom)=>{
    const text=await box('#chat-text'),send=await box('.chat-compose .run-primary-button'),attach=await box('.chat-attach-record'),hint=await box('.chat-hint');
    for(const r of [text,send,attach]) {
     const end=r.y+r.height;
     if(bottom-end<0||bottom-end>9) {
      const layout=await page.evaluate(()=>Object.fromEntries(['html','body','.app-content-layer','.chat-page','.chat-messages','.chat-composer-dock','.chat-compose','#chat-text','.chat-compose .run-primary-button','.chat-attach-record'].map(sel=>{const el=document.querySelector(sel),r=el.getBoundingClientRect(),s=getComputedStyle(el);return [sel,{y:r.y,bottom:r.bottom,height:r.height,margin:s.margin,padding:s.padding,align:s.alignItems,flex:s.flex,viewport:[innerHeight,visualViewport.height,scrollY]}]})));
      assert.fail(JSON.stringify({width,height,theme,bottom,end,layout}));
     }
    }
    assert.ok(hint.y+hint.height<=text.y+1,'Character count belongs above the composition row');
    assert.ok(text.width>80&&send.width>=44&&attach.width>=44);
    assert.ok(await page.locator('.chat-messages').evaluate(e=>e.scrollHeight>e.clientHeight),'message area stays scrollable');
   };
   await assertBottom(height);
   await page.locator('#chat-text').focus();
   await page.evaluate(h=>{testViewport.height=h;testViewport.dispatchEvent(new Event('resize'));},Math.round(height*.57));
   await assertBottom(Math.round(height*.57));
   // Closing the keyboard returns the row to the true bottom.
   await page.evaluate(h=>{testViewport.height=h;testViewport.dispatchEvent(new Event('resize'));},height);
   await assertBottom(height);
   // Restore the actual viewport object before testing pinch magnification.
   await page.evaluate(()=>{window.unbind();if(window.viewportDescriptor)Object.defineProperty(window,"visualViewport",window.viewportDescriptor);else delete window.visualViewport;});
   await page.addScriptTag({content:'window.unbind=('+bindVisibleViewport.toString()+')(document.querySelector(".chat-page"),"chat-viewport");'});
   const before=await box('#chat-text');
   await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:2});
   await page.waitForFunction(()=>visualViewport.scale>1.9);
   await page.waitForTimeout(70);
   const after=await box('#chat-text');
   for(const k of ['x','y','width','height'])assert.ok(Math.abs(before[k]-after[k])<2,'zoom changed composer '+k);
   await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:1});
   await page.evaluate(()=>window.unbind());
  }
  await context.close();
 }finally{await browser.close();}
});

test('photo upload has separate tap targets and the save actions stay visible on compact screens',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  const markup='<main class="container"><div class="run-form-shell activity-entry-compact"><dialog class="activity-entry-dialog activity-entry-dialog-form"><section class="run-form-panel entry-form-panel"><div class="run-form-heading"><h3>Přidat běh</h3><button class="run-form-close">×</button></div><div class="professional-form entry-form-fields"><div class="activity-entry-content"><button class="activity-entry-method activity-entry-method-gps">Změřit trasu mobilem</button><div class="activity-entry-manual-heading"><strong>Aktivitu už mám změřenou</strong></div><input value="6"><input value="23"><label class="professional-form-field"><span>Popis</span><textarea rows="1" class="run-form-description"></textarea></label><div class="professional-form-field"><span>Datum a čas aktivity</span><button class="app-date-time-field">2. 1. 2027 · 10:24</button></div><label class="run-form-upload">Přidat fotografie (max. 3)<input type="file"></label></div><div class="activity-entry-footer"><button class="run-danger-button activity-entry-discard">Zahodit</button><button class="run-primary-button">Uložit aktivitu</button></div></div></section></dialog></div></main>';
  for(const [width,height] of [[320,460],[360,640],[393,740],[430,800]])for(const theme of ['white','default','auto']){
   await page.setViewportSize({width,height}); await page.setContent(html(theme,markup)); await page.addStyleTag({content:css});
   await page.locator('dialog').evaluate(e=>e.showModal());
   await page.locator('.activity-entry-content').evaluate(e=>e.scrollTop=e.scrollHeight);
   const date=await page.locator('.app-date-time-field').boundingBox(),photo=await page.locator('.run-form-upload').boundingBox(),save=await page.locator('.activity-entry-footer .run-primary-button').boundingBox();
   assert.ok(photo.y-date.y-date.height>=13,JSON.stringify({width,height,theme,date,photo}));
   assert.ok(save.y-photo.y-photo.height>=22,JSON.stringify({width,height,theme,photo,save}));
   assert.ok(save.y+save.height<=height&&save.height>=44);
   assert.ok(await page.locator('.run-form-upload').evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'photo button remains tappable');
  }
 }finally{await browser.close();}
});
