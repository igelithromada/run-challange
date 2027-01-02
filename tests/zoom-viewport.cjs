// Run with npm run test:visual after installing Chromium with npx playwright-core install chromium.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const { chromium } = require('playwright-core');

function loadTs(module, filename) {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  module._compile(outputText, filename);
}
require.extensions['.tsx'] = require.extensions['.ts'] = loadTs;
require.extensions['.css'] = (module, filename) => { module.exports=Object.fromEntries([...fs.readFileSync(filename,'utf8').matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m=>[m[1],m[1]])); };
const css = ['styles','professional-ui','visual-hierarchy','chat','appearance','icon-palette','weather-effects','activity-track','landing','project-author','design-polish','overlay-viewport'].map(name => fs.readFileSync('app/'+name+'.css','utf8')).join('\n') + '\n*, *::before, *::after { transition: none !important; animation: none !important; }';

test('pinch zoom preserves foreground layouts and allows native panning like the page', async () => {
  const {bindVisibleViewport}=require('../app/lib/visibleViewport');
  const {measureSidebarTiles}=require('../app/lib/sidebarGeometry');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const context=await browser.newContext({viewport:{width:393,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    const page=await context.newPage();
    const cdp=await context.newCDPSession(page);
    const button=(text,cls='run-secondary-button')=>'<button type="button" class="'+cls+'">'+text+'</button>';
    const calendar='<div class="picker-heading"><h2>Datum a čas aktivity</h2>'+button('×','picker-icon')+'</div><div class="picker-body"><div class="picker-calendar"><div class="picker-month-nav">'+button('«','picker-icon')+button('‹','picker-icon')+button('Leden 2027','calendar-month-trigger')+button('›','picker-icon')+button('»','picker-icon')+'</div><div class="picker-days">'+['Po','Út','St','Čt','Pá','So','Ne'].map(x=>'<span class="picker-weekday">'+x+'</span>').join('')+Array.from({length:35},(_,i)=>'<button class="picker-day" type="button" aria-pressed="'+(i===23)+'">'+(i%31+1)+'</button>').join('')+'</div></div><p class="picker-summary">24. 1. 2027 · 12:00</p></div><div class="picker-actions">'+button('Zrušit')+button('Potvrdit','run-primary-button')+'</div>';
    const form='<div class="entry-form-panel"><div class="run-form-heading"><h3>Upravit aktivitu</h3>'+button('×')+'</div><div class="entry-form-fields">'+Array.from({length:8},(_,i)=>'<label>Údaj '+i+'<input value="123"></label>').join('')+button('Uložit aktivitu','run-primary-button')+'</div></div>';
    const navigation='<div class="site-sidebar-header"><div class="site-sidebar-identity"><span class="site-sidebar-name">Dolní Lhota v pohybu</span></div>'+button('×','site-sidebar-icon-button')+'</div><div class="site-sidebar-groups"><section class="site-sidebar-section"><div class="site-sidebar-grid">'+['Domovská stránka','Moje záznamy','Tréninkový plán','Společné aktivity','Doporučené trasy','Administrace'].map(x=>'<button class="site-sidebar-item"><span class="sidebar-item-label">'+x+'</span></button>').join('')+'</div></section></div>';
    await page.setContent('<html data-theme="white"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body><main class="container" style="min-height:1800px"><div style="height:600px"></div><dialog class="app-date-time-dialog" id="date">'+calendar+'</dialog><dialog class="entry-form-dialog" id="form">'+form+'</dialog><dialog class="app-confirm-dialog" id="confirm"><h2>Uložit změny?</h2><p>Potvrď uložení změn.</p><div class="app-confirm-actions">'+button('Zrušit')+button('Potvrdit','run-primary-button')+'</div></dialog><dialog class="route-detail-modal" id="route"><header class="route-detail-header"><h2>Doporučená trasa</h2>'+button('×')+'</header><p>Popis trasy</p>'+button('Stáhnout GPX')+'</dialog></main><div class="site-sidebar-overlay" id="sidebar" style="display:none!important"><nav class="site-sidebar-panel">'+navigation+'</nav></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:'window.bindVisibleViewport='+bindVisibleViewport.toString()+'; window.measureSidebarTiles='+measureSidebarTiles.toString()+';'});
    const open=async id=>page.evaluate(id=>{
      const element=document.getElementById(id);
      document.body.style.overflow='hidden';
      if(id==='sidebar'){
        element.style.removeProperty('display');
        window.disposeViewport=window.bindVisibleViewport(element,'sidebar-viewport');
        window.measureSidebarTiles(element.querySelector('nav'));
      }else{
        window.disposeViewport=window.bindVisibleViewport(element);
        element.showModal();
      }
    },id);
    const close=async id=>page.evaluate(id=>{
      window.disposeViewport();const element=document.getElementById(id);
      if(id==='sidebar')element.style.setProperty('display','none','important');else element.close();
      document.body.style.overflow='';
    },id);
    const scale=async value=>{
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:value});
      await page.waitForFunction(value=>Math.abs(window.visualViewport.scale-value)<.03,value);
      await page.waitForTimeout(70);
    };
    const geometry=async id=>page.evaluate(id=>{
      const element=document.getElementById(id);
      const nodes=[element,...element.querySelectorAll('button,input,nav,.picker-days,.picker-month-nav,.entry-form-panel')];
      return nodes.map(node=>{
        const r=node.getBoundingClientRect();
        return {x:r.x,y:r.y,w:r.width,h:r.height};
      });
    },id);
    const assertUnchanged=async(id,before)=>{
      const after=await geometry(id);
      assert.equal(after.length,before.length);
      for(let i=0;i<before.length;i++)for(const key of ['x','y','w','h'])
        assert.ok(Math.abs(after[i][key]-before[i][key])<2,
          id+' element '+i+' '+key+' moved: '+before[i][key]+' -> '+after[i][key]);
    };
    const nativePan=async id=>{
      const offset=()=>page.evaluate(()=>({x:visualViewport.offsetLeft,y:visualViewport.offsetTop}));
      const before=await offset();
      for(const distance of [-130,130]){
        await cdp.send('Input.synthesizeScrollGesture',{x:145,y:250,xDistance:distance,yDistance:0,speed:500,gestureSourceType:'touch',preventFling:true});
        await page.waitForTimeout(100);
        if(Math.abs((await offset()).x-before.x)>8)return;
      }
      // A real one-finger drag as a second check if synthesized scrolling
      // chooses a non-scrollable inner node instead of the visual viewport.
      for(const direction of [1,-1]){
        const start=direction===1?150:25,end=direction===1?25:150;
        await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start,y:250}]});
        for(let i=1;i<=8;i++){
          await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start+(end-start)*i/8,y:250}]});
          await page.waitForTimeout(20);
        }
        await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
        await page.waitForTimeout(150);
        if(Math.abs((await offset()).x-before.x)>8)return;
      }
      assert.fail(id+' did not permit horizontal native pan: '+JSON.stringify({before,after:await offset()}));
    };
    // First establish the actual browser's ordinary page-panning behavior.
    await scale(2);await nativePan('ordinary page');await scale(1);
    for(const id of ['sidebar','date','form','confirm','route']){
      await scale(1);await open(id);
      const before=await geometry(id);
      await scale(1.5);await assertUnchanged(id,before);
      await scale(2);await assertUnchanged(id,before);
      if(id==='sidebar'||id==='date'||id==='form'){
        await nativePan(id);await assertUnchanged(id,before);
      }
      await scale(3);await assertUnchanged(id,before);
      await scale(1);await assertUnchanged(id,before);
      assert.equal(await page.locator('#'+id).getAttribute('data-viewport-zoomed'),null);
      await close(id);
    }
    await scale(1);await open('date');const normalDate=await geometry('date');await close('date');
    await scale(2.5);
    await open('date');await assertUnchanged('date',normalDate);await close('date');
    await context.close();
  } finally {await browser.close();}
});
