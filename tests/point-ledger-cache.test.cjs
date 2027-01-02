const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const {createHash} = require("node:crypto");
require.extensions[".ts"] = (module, filename) => {
  const {outputText}=ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}});
  module._compile(outputText,filename);
};
const { readPointScore, pointBucketHash } = require("../app/lib/pointLedgerServer");
const bucket=id=>createHash("sha256").update(id).digest("hex").slice(0,2);

function fakeDatabase() {
  const docs=new Map([["users/u",{nickname:"Test"}]]);
  const writes=[];
  const snap=(path,value)=>({id:path.split("/").pop(),exists:value!==undefined,data:()=>value});
  const ref=path=>({path,collection:name=>ref(path+"/"+name),doc:name=>ref(path+"/"+name),where:()=>({select:()=>({path,query:true})})});
  const db={doc:ref,collection:ref,runTransaction:async execute=>execute({
    get:async item=>item.query?{docs:[...docs].filter(([p,v])=>p.startsWith("runs/")&&v.uid==="u").map(([p,v])=>snap(p,v))}:snap(item.path,docs.get(item.path)),
    set:(item,value)=>{writes.push(item.path);docs.set(item.path,value);}
  })};
  return {db,docs,writes};
}

test("point cache hashes are independent of property order and sensitive to points",()=>{
  const a={distancePoints:10,consistencyPoints:2}, b={distancePoints:20,consistencyPoints:0};
  assert.equal(pointBucketHash({a,b}),pointBucketHash({b,a}));
  assert.notEqual(pointBucketHash({a,b}),pointBucketHash({a:{...a,distancePoints:11},b}));
});

test("point ledger only rewrites changed buckets, drops deleted records and repairs missing buckets",async()=>{
  const {db,docs,writes}=fakeDatabase();
  const first="first";
  let second="second";
  while(bucket(first)===bucket(second))second+="x";
  const run=(day)=>({uid:"u",type:"běh",km:5,timestamp:"2020-01-"+day+"T12:00:00Z"});
  const root="pointLedgers/u";
  const firstPath=root+"/records/"+bucket(first);
  const secondPath=root+"/records/"+bucket(second);
  const invalidate=()=>docs.set(root,{...docs.get(root),valid:false});
  docs.set("runs/"+first,run("06"));
  const initial=await readPointScore(db,"u",[first]);
  assert(initial.records.has(first));
  assert(writes.includes(firstPath));
  writes.length=0;
  docs.set("runs/"+second,run("07"));invalidate();
  const added=await readPointScore(db,"u",[first,second]);
  assert(added.records.has(first));assert(added.records.has(second));
  assert(!writes.includes(firstPath));assert(writes.includes(secondPath));
  writes.length=0;
  docs.delete(firstPath);
  const repaired=await readPointScore(db,"u",[first]);
  assert(repaired.records.has(first));assert(writes.includes(firstPath));
  docs.delete("runs/"+second);invalidate();
  await readPointScore(db,"u",[first,second]);
  const final=await readPointScore(db,"u",[first,second]);
  assert(final.records.has(first));assert(!final.records.has(second));
});
