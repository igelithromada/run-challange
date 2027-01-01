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
 assert.equal(classifyMedia([],recent,false).canDelete,true);
 assert.equal(classifyMedia([],"2020-01-01",true).canDelete,true);
 assert.equal(classifyMedia([],"2020-01-01",false).canDelete,true);
});


test("versioned Cloudinary transformations resolve to the original public ID",()=>{
 const local={exports:{}};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/lib/cloudinaryAdmin.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{module:local,exports:local.exports,require,process:{env:{}},URL});
 const parse=local.exports.cloudinaryPublicIdFromUrl;
 const base="https://res.cloudinary.com/dvb4jm8cw/image/upload/";
 assert.equal(parse(base+"c_fill,w_300/q_auto,f_auto/v123/"+id("avatar")+".jpg"),id("avatar"));
 assert.equal(parse(base+"v123/"+id("avatar")+".jpg"),id("avatar"));
 assert.equal(parse(base+id("avatar")+".jpg"),id("avatar"));
 assert.equal(parse(base+"other-folder/v123/avatar.jpg"),"other-folder/v123/avatar");
 assert.equal(parse("https://example.test/"+base+id("avatar")+".jpg"),null);
 assert.equal(parse(base.replace("dvb4jm8cw","foreign")+id("avatar")+".jpg"),null);
});

test("manual queue cleanup requires admin and rate limit; never accepts arbitrary IDs",async()=>{
 const local={exports:{}};
 let allowed=true, calls=0;
 const db={};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/api/admin/media-audit/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  module:local,exports:local.exports,Response,require(dep){
   if(dep.endsWith("apiAuth"))return {requireAdmin:async r=>{if(!r.headers.has("x-admin"))throw Error("deny");return {adminDb:db}},authErrorResponse:()=>({status:403,message:"deny"})};
   if(dep.endsWith("rateLimit"))return {consumeRateLimit:async()=>({allowed})};
   if(dep.endsWith("mediaRetirement"))return {cleanTrackedMedia:async(...args)=>{assert.deepEqual(args,[db]);calls++;return {deleted:1,pending:0}}};
   return {};
  }
 });
 const request=admin=>new Request("https://example.test/api/admin/media-audit",{method:"POST",headers:admin?{"x-admin":"1"}:{},body:JSON.stringify({publicId:"foreign",confirmed:true})});
 assert.equal((await local.exports.POST(request(false))).status,403);
 assert.equal(calls,0);
 allowed=false;
 assert.equal((await local.exports.POST(request(true))).status,429);
 assert.equal(calls,0);
 allowed=true;
 const response=await local.exports.POST(request(true));
 assert.equal(response.status,200);
 assert.deepEqual(await response.json(),{ok:true,deleted:1,pending:0});
 assert.equal(calls,1);
});

test("legacy root IDs are indexed only from verified runs-folder assets, including historical and transformed references",()=>{
 const docs=[
  {path:"users/a",data:{avatarUrl:"https://test/c_fill,w_100/old-avatar"}},
  {path:"runs/a",data:{imageUrl:"https://test/old-run"}},
  {path:"runs/b",data:{imagePublicIds:["old-history"],imageUrl:"https://test/foreign"}},
  {path:"feedback/a",data:{other:"https://test/old-extra"}}
 ];
 const refs=buildMediaReferences(docs,new Set(["old-avatar","old-run","old-history","old-extra","unreferenced"]));
 assert.equal(classifyMedia(refs.get("old-avatar"),"2025-01-01",false).status,"referenced");
 assert.equal(classifyMedia(refs.get("old-run"),"2025-01-01",false).status,"referenced");
 assert.equal(classifyMedia(refs.get("old-history"),"2025-01-01",false).status,"historical");
 assert.equal(classifyMedia(refs.get("old-extra"),"2025-01-01",false).status,"historical");
 assert.equal(refs.has("foreign"),false);
 assert.equal(refs.has("unreferenced"),false);
});

test("legacy inventory uses exact dynamic folder and filters out foreign assets and non-images",async()=>{
 const local={exports:{}};
 const base="https://res.cloudinary.com/dvb4jm8cw/image/upload/v123/";
 const sample={public_id:"old1",asset_id:"1".repeat(32),version:123,asset_folder:"runs",resource_type:"image",type:"upload",secure_url:base+"old1.jpg",created_at:"2025-01-01",bytes:100};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/lib/cloudinaryAdmin.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  module:local,exports:local.exports,require,process:{env:{CLOUDINARY_API_KEY:"test",CLOUDINARY_API_SECRET:"test"}},URL,Buffer,AbortSignal,
  fetch:async(url,params)=>{assert.match(url,/\/resources\/search$/);assert.equal(params.method,"POST");assert.equal(JSON.parse(params.body).expression,'resource_type:image AND type:upload AND asset_folder="runs"');assert.equal(JSON.parse(params.body).next_cursor,"next");return Response.json({resources:[sample,{...sample,asset_folder:"other"},{...sample,resource_type:"raw"},{...sample,type:"private"},{...sample,public_id:"nested/old"}],next_cursor:"next2"});}
 });
 const result=await local.exports.listLegacyApplicationAssets("next");
 assert.equal(result.assets.length,1);
 assert.equal(result.assets[0].legacy,true);
 assert.equal(result.assets[0].publicId,"old1");
 assert.equal(result.assets[0].assetId,"1".repeat(32));
 assert.equal(result.assets[0].version,123);
 assert.equal(result.assets[0].url,base+"old1.jpg");
 assert.equal(result.nextCursor,"next2");
});

test("legacy images are eligible in admin inventory only when their identity is verified",async()=>{
 const local={exports:{}};
 const db={collection:()=>({get:async()=>({docs:[]}),doc:()=>({get:async()=>({exists:false,data:()=>undefined})})}),collectionGroup:()=>({get:async()=>({docs:[]})})};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/api/admin/media-audit/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  module:local,exports:local.exports,Response,URL,Set,Map,require(dep){
   if(dep.endsWith("apiAuth"))return {requireAdmin:async()=>({adminDb:db}),authErrorResponse:()=>null};
   if(dep.endsWith("cloudinaryAdmin"))return {listApplicationAssets:async()=>({assets:[{publicId:id("new"),createdAt:"2026-01-01",bytes:100}],nextCursor:null}),listLegacyApplicationAssets:async()=>({assets:[{publicId:"old",legacy:true,createdAt:"2025-01-01",bytes:100,assetId:"1".repeat(32),version:123},{publicId:"noidentity",legacy:true,createdAt:"2025-01-01",bytes:100}],nextCursor:null}),deleteCloudinaryImages:async()=>{throw Error("must not delete")}};
   if(dep.endsWith("mediaAuditReferences"))return {buildMediaReferences:(docs,ids)=>{assert.equal(ids.has("old"),true);return new Map()},classifyMedia:()=>({status:"review",canDelete:true})};
   if(dep.endsWith("photoLimits"))return {photoSizeStatus:()=>({})};
   if(dep==="node:crypto")return require(dep);
   return {};
  }
 });
 const response=await local.exports.GET(new Request("https://example.test/api/admin/media-audit"));
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.assets.length,3);
 assert.equal(payload.assets.find(a=>a.publicId==="old").canDelete,true);
 assert.equal(payload.assets.find(a=>a.publicId==="noidentity").canDelete,false);
 assert.equal(payload.assets.find(a=>!a.legacy).canDelete,true);
 assert.equal((await local.exports.DELETE(new Request("https://example.test/api/admin/media-audit",{method:"DELETE",body:JSON.stringify({publicId:"old",confirmed:true})}))).status,400);
});

test("Cloudinary legacy verification and destruction use exact immutable asset ID and reject a wrong folder or version",async()=>{
 const local={exports:{}};
 const assetId="a".repeat(32),publicId="old1";
 let asset={asset_id:assetId,public_id:publicId,asset_folder:"runs",resource_type:"image",type:"upload",version:123,created_at:"2025-01-01"};
 let deleteResponse={deleted:{[assetId]:"deleted"},partial:false};
 let deletes=0;
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/lib/cloudinaryAdmin.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  module:local,exports:local.exports,require,process:{env:{CLOUDINARY_API_KEY:"test",CLOUDINARY_API_SECRET:"test"}},URL,URLSearchParams,Buffer,AbortSignal,
  fetch:async(url,params)=>{
   if(params.method==="DELETE"){
    deletes++;assert.match(url,/\/resources$/);assert.equal(params.body.get("asset_ids[]"),assetId);assert.equal(params.body.get("invalidate"),"true");assert.equal(params.body.get("public_ids[]"),null);
    return Response.json(deleteResponse);
   }
   assert.match(url,new RegExp("/resources/"+assetId+"$"));return Response.json(asset);
  }
 });
 const {verifyLegacyApplicationAsset,deleteLegacyApplicationAsset}=local.exports;
 assert.equal((await verifyLegacyApplicationAsset(publicId,assetId,123)).createdAt,"2025-01-01");
 assert.equal(await verifyLegacyApplicationAsset(publicId,assetId,124),null);
 assert.equal(await verifyLegacyApplicationAsset("different",assetId,123),null);
 asset={...asset,asset_folder:"samples"};
 assert.equal(await verifyLegacyApplicationAsset(publicId,assetId,123),null);
 asset={...asset,asset_folder:"runs",resource_type:"raw"};
 assert.equal(await verifyLegacyApplicationAsset(publicId,assetId,123),null);
 assert.equal(await deleteLegacyApplicationAsset("bad/id",assetId),false);
 assert.equal(deletes,0);
 assert.equal(await deleteLegacyApplicationAsset(publicId,assetId),true);
 deleteResponse={deleted:{unrelated:"deleted"},partial:false};
 assert.equal(await deleteLegacyApplicationAsset(publicId,assetId),false);
 deleteResponse={deleted:{[publicId]:"deleted"},partial:true};
 assert.equal(await deleteLegacyApplicationAsset(publicId,assetId),false);
});

function legacyDeletionFixture(){
 const local={exports:{}};
 const assetId="a".repeat(32),publicId="old1",version=123;
 const state={data:undefined,refs:[],calls:0,checks:0,allowed:true,verify:true,changed:false,success:true,scanError:false};
 const snapshot=()=>({exists:!!state.data,data:()=>state.data});
 const registry={get:async()=>snapshot()};
 const db={
  collection:()=>({get:async()=>{if(state.scanError)throw Error("scan failed");return {docs:[]}},doc:()=>registry}),
  collectionGroup:()=>({get:async()=>({docs:[]})}),
  runTransaction:async(fn)=>fn({
   get:async()=>snapshot(),set:(ref,data)=>{assert.equal(ref,registry);state.data={...data}},
   delete:ref=>{assert.equal(ref,registry);state.data=undefined},
   update:(ref,data)=>{assert.equal(ref,registry);state.data={...state.data,...data}}
  })
 };
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/api/admin/media-audit/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  module:local,exports:local.exports,Response,URL,Set,Map,Date,require(dep){
   if(dep.endsWith("apiAuth"))return {requireAdmin:async r=>{if(!r.headers.has("x-admin"))throw Error("deny");return {adminDb:db}},authErrorResponse:e=>e.message==="deny"?{status:403,message:"deny"}:null};
   if(dep.endsWith("cloudinaryAdmin"))return {
    verifyLegacyApplicationAsset:async(p,a,v)=>{state.checks++;return state.verify&&(!state.changed||state.checks===1)&&p===publicId&&a===assetId&&v===version?{createdAt:"2025-01-01"}:null},
    deleteLegacyApplicationAsset:async(p,a)=>{assert.equal(p,publicId);assert.equal(a,assetId);assert.equal(state.data.state,"deleting");assert.equal(state.data.lifecycleVersion,1);assert.equal(state.data.cleanupAfter,undefined);state.calls++;return state.success}
   };
   if(dep.endsWith("mediaAuditReferences"))return {buildMediaReferences:(docs,ids)=>{assert.ok(ids.has(publicId));assert.equal(state.data.state,"deleting");return new Map([[publicId,state.refs]])},classifyMedia};
   if(dep.endsWith("rateLimit"))return {consumeRateLimit:async()=>({allowed:state.allowed})};
   if(dep==="firebase-admin/firestore")return {Timestamp:{now:()=>1},FieldValue:{delete:()=>undefined}};
   if(dep==="node:crypto")return require(dep);
   return {};
  }
 });
 return {state,request:(overrides={},admin=true)=>local.exports.DELETE(new Request("https://example.test/api/admin/media-audit",{method:"DELETE",headers:admin?{"x-admin":"1"}:{},body:JSON.stringify({publicId,assetId,version,confirmed:true,...overrides})}))};
}

test("unconfirmed, unauthorized, malformed, rate limited and foreign legacy deletions do not reach destroy",async()=>{
 const {state,request}=legacyDeletionFixture();
 assert.equal((await request({},false)).status,403);
 assert.equal((await request({confirmed:false})).status,400);
 assert.equal((await request({assetId:null})).status,400);
 assert.equal((await request({version:0})).status,400);
 state.allowed=false;assert.equal((await request()).status,429);
 assert.equal(state.checks,0);
 state.allowed=true;assert.equal((await request({publicId:"samples"})).status,409);
 assert.equal(state.calls,0);assert.equal(state.data,undefined);
});

test("legacy deletion rechecks active and historical references and releases reservation on scan failure",async()=>{
 for(const ref of [{active:true,protect:true},{active:false,protect:true}]){
  const {state,request}=legacyDeletionFixture();state.refs=[ref];
  assert.equal((await request()).status,409);assert.equal(state.calls,0);assert.equal(state.data,undefined);
 }
 const {state,request}=legacyDeletionFixture();state.scanError=true;
 assert.equal((await request()).status,500);assert.equal(state.calls,0);assert.equal(state.data,undefined);
});

test("legacy deletion rejects registry protection and a changed cloud identity",async()=>{
 const {state,request}=legacyDeletionFixture();
 state.data={state:"attached",references:["runs/r"]};
 assert.equal((await request()).status,409);assert.equal(state.calls,0);
 state.data=undefined;state.checks=0;state.changed=true;
 assert.equal((await request()).status,409);assert.equal(state.calls,0);assert.equal(state.data,undefined);
});

test("confirmed unreferenced legacy deletion destroys only its verified asset and tombstones the registry",async()=>{
 const {state,request}=legacyDeletionFixture();
 assert.equal((await request()).status,200);
 assert.equal(state.checks,2);assert.equal(state.calls,1);assert.equal(state.data.state,"deleted");assert.equal(state.data.lifecycleVersion,1);assert.equal(state.data.cleanupAfter,undefined);
 assert.equal((await request()).status,409);assert.equal(state.calls,1);
});

test("uncertain remote removal is never reported as success and allows only an explicit retry",async()=>{
 const {state,request}=legacyDeletionFixture();
 state.success=false;
 assert.equal((await request()).status,502);assert.equal(state.calls,1);assert.equal(state.data.state,"deleting");
 assert.equal((await request()).status,409);assert.equal(state.calls,1);
 state.data.leaseUntil=0;state.success=true;
 assert.equal((await request()).status,200);assert.equal(state.calls,2);assert.equal(state.data.state,"deleted");
});
