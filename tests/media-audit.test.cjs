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
 const sample={public_id:"old1",asset_folder:"runs",resource_type:"image",type:"upload",secure_url:base+"old1.jpg",created_at:"2025-01-01",bytes:100};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/lib/cloudinaryAdmin.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  module:local,exports:local.exports,require,process:{env:{CLOUDINARY_API_KEY:"test",CLOUDINARY_API_SECRET:"test"}},URL,Buffer,AbortSignal,
  fetch:async(url,params)=>{assert.match(url,/\/resources\/search$/);assert.equal(params.method,"POST");assert.equal(JSON.parse(params.body).expression,'resource_type:image AND type:upload AND asset_folder="runs"');assert.equal(JSON.parse(params.body).next_cursor,"next");return Response.json({resources:[sample,{...sample,asset_folder:"other"},{...sample,resource_type:"raw"},{...sample,type:"private"},{...sample,public_id:"nested/old"}],next_cursor:"next2"});}
 });
 const result=await local.exports.listLegacyApplicationAssets("next");
 assert.equal(result.assets.length,1);
 assert.equal(result.assets[0].legacy,true);
 assert.equal(result.assets[0].publicId,"old1");
 assert.equal(result.assets[0].url,base+"old1.jpg");
 assert.equal(result.nextCursor,"next2");
});

test("legacy images are visible in admin inventory but never deletable by the media audit endpoint",async()=>{
 const local={exports:{}};
 const db={collection:()=>({get:async()=>({docs:[]}),doc:()=>({get:async()=>({exists:false,data:()=>undefined})})}),collectionGroup:()=>({get:async()=>({docs:[]})})};
 vm.runInNewContext(ts.transpileModule(fs.readFileSync("app/api/admin/media-audit/route.ts","utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,{
  module:local,exports:local.exports,Response,URL,Set,Map,require(dep){
   if(dep.endsWith("apiAuth"))return {requireAdmin:async()=>({adminDb:db}),authErrorResponse:()=>null};
   if(dep.endsWith("cloudinaryAdmin"))return {listApplicationAssets:async()=>({assets:[{publicId:id("new"),createdAt:"2026-01-01",bytes:100}],nextCursor:null}),listLegacyApplicationAssets:async()=>({assets:[{publicId:"old",legacy:true,createdAt:"2025-01-01",bytes:100}],nextCursor:null}),deleteCloudinaryImages:async()=>{throw Error("must not delete")}};
   if(dep.endsWith("mediaAuditReferences"))return {buildMediaReferences:(docs,ids)=>{assert.equal(ids.has("old"),true);return new Map()},classifyMedia:()=>({status:"review",canDelete:true})};
   if(dep.endsWith("photoLimits"))return {photoSizeStatus:()=>({})};
   if(dep==="node:crypto")return require(dep);
   return {};
  }
 });
 const response=await local.exports.GET(new Request("https://example.test/api/admin/media-audit"));
 assert.equal(response.status,200);
 const payload=await response.json();
 assert.equal(payload.assets.length,2);
 assert.equal(payload.assets.find(a=>a.legacy).canDelete,false);
 assert.equal(payload.assets.find(a=>!a.legacy).canDelete,true);
 assert.equal((await local.exports.DELETE(new Request("https://example.test/api/admin/media-audit",{method:"DELETE",body:JSON.stringify({publicId:"old",confirmed:true})}))).status,400);
});
