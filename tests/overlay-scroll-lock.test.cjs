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
