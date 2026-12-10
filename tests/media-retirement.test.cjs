const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),vm=require("node:vm"),ts=require("typescript"),crypto=require("node:crypto");
const {createRequire}=require("node:module");
const req=createRequire(require("node:path").resolve("app/lib/mediaRetirement.ts"));
const prefix="dolni-lhota/users/a/";
const stamp=n=>({toMillis:()=>n});
const timestamp={now:()=>stamp(Date.now()),fromMillis:stamp};
const m={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/lib/mediaRetirement.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:m,exports:m.exports,require:dep=>dep==="firebase-admin/firestore"?{Timestamp:timestamp,FieldValue:{delete:()=>null}}:dep==="./cloudinaryAdmin"?{collectCloudinaryPublicIds:urls=>[...new Set(urls.filter(u=>typeof u==="string"&&u.startsWith(prefix)))],isUserCloudinaryPublicId:(id,uid)=>id.startsWith("dolni-lhota/users/"+uid+"/"),deleteCloudinaryImages:()=>{throw Error("unexpected remote call")}}:req(dep),Date,Set,Promise});
const {attachTrackedMedia,cleanTrackedMedia}=m.exports;
function fixture(records){
 const store=new Map(records.map(d=>[crypto.createHash("sha256").update(d.publicId).digest("hex"),d]));
 const ref=id=>({id});
 const snap=r=>({ref:r,exists:store.has(r.id),data:()=>store.get(r.id)});
 const tx={get:async r=>snap(r),update:(r,v)=>store.set(r.id,{...store.get(r.id),...v})};
 const db={collection:()=>({doc:ref,where:()=>({orderBy:()=>({limit:()=>({get:async()=>({docs:[...store.keys()].map(id=>snap(ref(id))).filter(s=>s.data().cleanupAfter&&s.data().cleanupAfter.toMillis()<=Date.now())})})})})}),runTransaction:async fn=>fn(tx)};
 return {db,tx,get:id=>store.get(crypto.createHash("sha256").update(id).digest("hex"))};
}
const record=(suffix,extra={})=>({publicId:prefix+suffix,uid:"a",lifecycleVersion:2,state:"pending",references:[],cleanupAfter:stamp(0),...extra});
test("shared photo survives removing one reference and duplicate attachment is idempotent",async()=>{
 const p=prefix+"shared",f=fixture([record("shared")]);
 for(const path of ["runs/1","runs/1","runs/2"])(await attachTrackedMedia(f.db,f.tx,"a",[p],path))();
 (await attachTrackedMedia(f.db,f.tx,"a",[],"runs/1",[p]))();
 assert.deepEqual(Array.from(f.get(p).references),["runs/2"]);
 assert.equal(f.get(p).state,"attached");
 (await attachTrackedMedia(f.db,f.tx,"a",[],"runs/2",[p]))();
 assert.equal(f.get(p).state,"detached");
});
test("cleanup only reserves verified unreferenced due assets, retries failures and blocks late attachment",async()=>{
 const f=fixture([record("ok"),record("retry"),record("used",{references:["runs/1"],state:"attached"}),record("legacy",{lifecycleVersion:1}),record("recent",{cleanupAfter:stamp(Date.now()+3600000)})]);
 let called=[];
 const result=await cleanTrackedMedia(f.db,async ids=>{
  called=Array.from(ids);
  await assert.rejects(attachTrackedMedia(f.db,f.tx,"a",[prefix+"ok"],"runs/late"),/MEDIA_UNAVAILABLE/);
  return {deleted:1,failed:[prefix+"retry"]};
 });
 assert.deepEqual(called,[prefix+"ok",prefix+"retry"]);
 assert.equal(result.deleted,1);
 assert.equal(f.get(prefix+"ok").state,"deleted");
 assert.equal(f.get(prefix+"retry").state,"deleting");
 assert.ok(f.get(prefix+"retry").cleanupAfter.toMillis()>Date.now());
 assert.equal(f.get(prefix+"used").state,"attached");
 assert.equal(f.get(prefix+"legacy").state,"pending");
});
