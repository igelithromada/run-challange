const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),ts=require("typescript"),vm=require("node:vm");
const m={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/lib/mediaAuditReferences.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:()=>({cloudinaryPublicIdFromUrl:v=>typeof v==="string"&&v.startsWith("https://test/")?v.slice(13):null}),Date,Map,Set});
const {buildMediaReferences,classifyMedia}=m.exports;
const id=x=>"dolni-lhota/users/a/"+x,url=x=>"https://test/"+id(x);
const docs=JSON.parse(JSON.stringify([
 {path:"users/a",data:{nickname:"Radek",avatarUrl:url("avatar"),avatarPublicId:id("old")}},
 {path:"runs/r",data:{uid:"a",type:"běh",imageUrls:[url("run")],imageUrl:url("run"),imagePublicIds:[id("run")],avatarUrl:url("old")}},
 {path:"teams/t",data:{name:"Tým",avatarUrl:url("team")}},
 {path:"challenges/c",data:{name:"Výzva",avatarUrl:url("challenge")}},
 {path:"photoCleanup/q",data:{publicIds:[id("queue")]}},
 {path:"runs/r/comments/x",data:{avatarUrl:url("comment")}}
]));
test("active purpose comes from actual image fields; historical IDs and queue are not active",()=>{
 const refs=buildMediaReferences(docs);
 for(const [name,kind] of [["avatar","Profilová fotografie"],["run","Fotografie aktivity"],["team","Avatar týmu"],["challenge","Avatar výzvy"]])assert.ok(refs.get(id(name)).some(r=>r.active&&r.kind===kind));
 assert.equal(refs.get(id("run")).find(r=>r.active).label,"Radek · běh");
 assert.equal(classifyMedia(refs.get(id("old")),"2020-01-01",false).status,"historical");
 assert.equal(classifyMedia(refs.get(id("comment")),"2020-01-01",false).canDelete,false);
 assert.equal(classifyMedia(refs.get(id("queue")),"2020-01-01",false).canDelete,true);
});
test("unreferenced recent image appears in review independently of deletion grace",()=>{
 const recent=new Date().toISOString();
 assert.equal(classifyMedia([],recent,false).status,"review");
 assert.equal(classifyMedia([],recent,false).canDelete,false);
 assert.equal(classifyMedia([],"2020-01-01",true).canDelete,false);
 assert.equal(classifyMedia([],"2020-01-01",false).canDelete,true);
});
