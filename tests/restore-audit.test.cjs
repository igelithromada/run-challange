const {test}=require('node:test');
const assert=require('node:assert/strict');
const {spawnSync}=require('node:child_process');
test('restore check refuses the production project even if isolated flag is supplied',()=>{
 const r=spawnSync(process.execPath,['scripts/check-restored-data.mjs','--project','dolni-lhota-run','--isolated-restore'],{encoding:'utf8'});
 assert.equal(r.status,2);assert.match(r.stderr,/Produkce je zakázána/);
});
test('restore inspection catches orphaned activities, profiles and missing tracks without writing or exposing identifiers',async()=>{
 const {inspectRestoredData}=await import('../scripts/check-restored-data.mjs');
 const records={users:[{id:'owner'},{id:'missing-auth'}],publicProfiles:[{id:'owner'},{id:'orphan'}],runs:[{id:'run',uid:'owner',routePreview:'trace'},{id:'orphan-run',uid:'unknown'}],teams:[],challenges:[],appSettings:[],recommendedRoutes:[]};
 const db={collection:name=>({select:()=>({get:async()=>{const docs=records[name].map(data=>({id:data.id,get:key=>data[key],ref:{collection:()=>({doc:()=>({id:data.id})})}}));return{docs,size:docs.length};}})}),getAll:async(...refs)=>refs.map(()=>({exists:false}))};
 const auth={listUsers:async()=>({users:[{uid:'owner'}]})};
 const r=await inspectRestoredData(db,auth);
 assert.equal(r.authAccounts,1);assert.equal(r.profilesWithoutAuth,1);assert.equal(r.publicProfilesWithoutAccount,1);assert.equal(r.activitiesWithoutProfile,1);assert.equal(r.missingTrackDocuments,1);
 assert.doesNotMatch(JSON.stringify(r),/orphan-run|missing-auth|unknown/);
});
