const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript");
const m={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/lib/photoLimits.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports});
const {PHOTO_LIMITS,photoSizeStatus,photoKind}=m.exports;
test("all image kinds accept exact limits and flag excess bytes",()=>{
 for(const kind of ["avatar","cover","activity"]){
 const limit=PHOTO_LIMITS[kind].bytes;
 assert.equal(photoSizeStatus(limit,[kind]).oversized,false);
 assert.equal(photoSizeStatus(limit+1,[kind]).oversized,true);
 }
 assert.equal(photoSizeStatus(200000,["activity","avatar"]).sizeLimit,150000);
 assert.equal(photoSizeStatus(1500000,[]).oversized,true);
 assert.equal(photoSizeStatus(100000,[]).sizeKind,"unknown");
 assert.equal(photoKind("unexpected"),"activity");
});
