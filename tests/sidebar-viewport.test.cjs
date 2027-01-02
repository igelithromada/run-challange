const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const vm=require('node:vm');
const postcss=require('postcss');
const source=fs.readFileSync('app/lib/sidebarGeometry.ts','utf8');
function model(viewport){
 const window=Object.assign(new EventTarget(),{visualViewport:viewport,innerHeight:740,innerWidth:393});
 const values=new Map(),attributes=new Map();const overlay={style:{getPropertyValue:name=>values.get(name)||"",setProperty:(name,value)=>values.set(name,value)},toggleAttribute:(name,value)=>attributes.set(name,value)};
 const binder={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/lib/visibleViewport.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{window,module:binder,exports:binder.exports});
 const module={exports:{}};
 vm.runInNewContext(ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{window,module,exports:module.exports,require:n=>n==="./visibleViewport"?binder.exports:require(n)});
 return {window,values,attributes,cleanup:module.exports.bindSidebarViewport(overlay)};
}
test('sidebar preserves its original rectangle while pinching and panning, then adapts at normal scale',()=>{
 const viewport=Object.assign(new EventTarget(),{height:720,width:393,offsetTop:0,offsetLeft:0,scale:1});
 const {window,values,attributes,cleanup}=model(viewport);
 assert.equal(values.get('--sidebar-viewport-height'),'720px');
 viewport.height=704;viewport.dispatchEvent(new Event('resize'));
 assert.equal(values.get('--sidebar-viewport-height'),'704px');
 Object.assign(viewport,{height:352,width:196.5,offsetTop:75,offsetLeft:120,scale:2});viewport.dispatchEvent(new Event('resize'));
 assert.equal(values.get('--sidebar-viewport-height'),'704px');assert.equal(values.get('--sidebar-viewport-top'),'0px');
 assert.equal(values.get('--sidebar-viewport-width'),'393px');assert.equal(values.get('--sidebar-viewport-left'),'0px');assert.equal(attributes.get('data-viewport-zoomed'),true);
 Object.assign(viewport,{offsetTop:210,offsetLeft:190});viewport.dispatchEvent(new Event('scroll'));
 assert.equal(values.get('--sidebar-viewport-height'),'704px');assert.equal(values.get('--sidebar-viewport-left'),'0px');
 Object.assign(viewport,{scale:1,height:650,width:393,offsetTop:10,offsetLeft:0});viewport.dispatchEvent(new Event('resize'));
 assert.equal(values.get('--sidebar-viewport-height'),'650px');assert.equal(values.get('--sidebar-viewport-top'),'10px');assert.equal(attributes.get('data-viewport-zoomed'),false);
 cleanup();viewport.height=500;viewport.dispatchEvent(new Event('resize'));window.dispatchEvent(new Event('resize'));
 assert.equal(values.get('--sidebar-viewport-height'),'650px');
});
test('opening a sidebar on an already magnified page uses the layout viewport, not the zoomed rectangle',()=>{
 const viewport=Object.assign(new EventTarget(),{height:370,width:196.5,offsetTop:100,offsetLeft:70,scale:2});
 const {values,cleanup}=model(viewport);
 assert.equal(values.get('--sidebar-viewport-width'),'393px');assert.equal(values.get('--sidebar-viewport-height'),'740px');
 assert.equal(values.get('--sidebar-viewport-left'),'0px');assert.equal(values.get('--sidebar-viewport-top'),'0px');cleanup();
});
test('sidebar falls back to innerHeight and follows window resizing on older browsers',()=>{
 const {window,values,cleanup}=model(undefined);
 assert.equal(values.get('--sidebar-viewport-height'),'740px');assert.equal(values.get('--sidebar-viewport-top'),'0px');
 window.innerHeight=660;window.innerWidth=360;window.dispatchEvent(new Event('resize'));
 assert.equal(values.get('--sidebar-viewport-height'),'660px');assert.equal(values.get('--sidebar-viewport-width'),'360px');
 cleanup();window.innerHeight=800;window.dispatchEvent(new Event('resize'));assert.equal(values.get('--sidebar-viewport-height'),'660px');
});
test('sidebar panel fits inside safe viewport margins and can scroll all items, independent of theme',()=>{
 const css=postcss.parse(fs.readFileSync('app/professional-ui.css','utf8'));
 const declarations=selector=>{const out={};css.walkRules(selector,rule=>rule.walkDecls(decl=>out[decl.prop]=decl.value));return out;};
 const overlay=declarations('.site-sidebar-overlay'),panel=declarations('.site-sidebar-panel'),groups=declarations('.site-sidebar-groups');
 assert.match(overlay.height,/--sidebar-viewport-height/);assert.match(overlay.inset,/--sidebar-viewport-top/);
 for(const side of ['top','right','bottom','left'])assert.ok(overlay.padding.includes('safe-area-inset-'+side));
 assert.equal(panel['max-height'],'100%');assert.equal(panel.overflow,'hidden auto');
 assert.match(panel['--sidebar-tile-height'],/clamp\(4\.5rem,/);assert.match(panel['--sidebar-uniform-height'],/--sidebar-measured-height/);
 assert.equal(groups.flex,'0 0 auto');assert.equal(groups.overflow,'visible');
 assert.equal(declarations('.site-sidebar-panel > .site-sidebar-header').position,'sticky');
 const component=fs.readFileSync('app/components/Sidebar.tsx','utf8');
 assert.match(component,/return bindSidebarViewport\(overlay.current\)/);assert.match(component,/ref=\{overlay\} className="site-sidebar-overlay"/);
});

