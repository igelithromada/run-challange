const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript");
function setup(overflow=""){
  const document={body:{style:{overflow}}},module={exports:{}};
  const source=ts.transpileModule(fs.readFileSync("app/lib/overlayScrollLock.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText;
  vm.runInNewContext(source,{module,exports:module.exports,document});
  return {style:document.body.style,lock:module.exports.lockOverlayScroll};
}
test("nested overlays keep background locked even when the first closes first",()=>{
  const {style,lock}=setup("auto");
  const first=lock(),second=lock();
  assert.equal(style.overflow,"hidden");
  first();assert.equal(style.overflow,"hidden");
  second();assert.equal(style.overflow,"auto");
});
test("overlay cleanup is idempotent and preserves preexisting overflow",()=>{
  const {style,lock}=setup("scroll");
  const first=lock(),second=lock();
  second();second();assert.equal(style.overflow,"hidden");
  first();first();assert.equal(style.overflow,"scroll");
  const third=lock();third();assert.equal(style.overflow,"scroll");
});

test('shared route dialog locks scrolling and restores the opener only when safe',()=>{
  for(const otherDialogOpen of [false,true]){
    const effects=[],refSlots=[],window=Object.assign(new EventTarget(),{innerHeight:740,innerWidth:393,visualViewport:Object.assign(new EventTarget(),{height:690,width:393,offsetTop:10,offsetLeft:0,scale:1})});
    let focused=0,opens=0,closes=0;const style=new Map();
    class Element {isConnected=true;closest(){return null;}focus(options){assert.equal(options.preventScroll,true);focused++;}}
    const opener=new Element(),body={style:{overflow:'auto'}};
    const document={body,activeElement:opener,querySelector:()=>otherDialogOpen?{}:null};
    const attributes=new Map();const dialog={style:{getPropertyValue:name=>style.get(name)||"",setProperty:(name,value)=>style.set(name,value)},toggleAttribute:(name,value)=>attributes.set(name,value),showModal(){opens++;document.activeElement=this;},close(){closes++;document.activeElement=body;}};
    const react={useRef(initial){const ref={current:refSlots.length===0?dialog:initial};refSlots.push(ref);return ref;},useEffect(fn){effects.push(fn);}};
    const locking={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/lib/overlayScrollLock.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:locking,exports:locking.exports,document});
    const binder={exports:{}};vm.runInNewContext(ts.transpileModule(fs.readFileSync('app/lib/visibleViewport.ts','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:binder,exports:binder.exports,window});
    const m={exports:{}};const src=ts.transpileModule(fs.readFileSync('app/components/OverlayDialog.tsx','utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,jsx:ts.JsxEmit.ReactJSX}}).outputText;
    vm.runInNewContext(src,{module:m,exports:m.exports,require:n=>n==='react'?react:n==='../lib/overlayScrollLock'?locking.exports:n==='../lib/visibleViewport'?binder.exports:require(n),document,window,HTMLElement:Element});
    const tree=m.exports.default({className:'route-detail-modal',label:'Trasa',onDismiss(){},children:'Detail'});
    assert.equal(tree.type,'dialog');assert.equal(tree.props['aria-label'],'Trasa');const cleanup=effects[0]();assert.equal(opens,1);assert.equal(body.style.overflow,'hidden');assert.equal(style.get('--overlay-height'),'690px');assert.equal(style.get('--overlay-top'),'10px');
    window.visualViewport.height=650;window.visualViewport.dispatchEvent(new Event('resize'));assert.equal(style.get('--overlay-height'),'650px');
    Object.assign(window.visualViewport,{width:190,offsetLeft:80,offsetTop:120,scale:2});window.visualViewport.dispatchEvent(new Event('scroll'));
    assert.equal(style.get('--overlay-width'),'393px');assert.equal(style.get('--overlay-left'),'0px');assert.equal(style.get('--overlay-top'),'10px');assert.equal(style.get('--overlay-height'),'650px');assert.equal(attributes.get('data-viewport-zoomed'),true);
    cleanup();assert.equal(closes,1);assert.equal(body.style.overflow,'auto');assert.equal(focused,otherDialogOpen?0:1);
    window.visualViewport.height=500;window.visualViewport.dispatchEvent(new Event('resize'));assert.equal(style.get('--overlay-height'),'650px');
  }
});

