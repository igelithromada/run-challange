const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {performance}=require('node:perf_hooks');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,f);
const {activityMetrics}=require('../app/lib/activityMetrics.ts');
const {resultRuns,resultPeople,aggregateResultPeople,rankResultPeople,visiblePeople}=require('../app/lib/results.ts');
const {recordActivityType,isStrengthActivity}=require('../app/lib/activity.ts');
function baseline(runs){const n=v=>Number.isFinite(Number(v))?Number(v):0;const km=runs.reduce((s,r)=>s+(isStrengthActivity(recordActivityType(r))?0:n(r.km)),0);return {km,repetitions:runs.reduce((s,r)=>s+(isStrengthActivity(recordActivityType(r))?n(r.repetitions):0),0),minutes:runs.reduce((s,r)=>s+n(r.minuty),0),pace:km>0?runs.filter(r=>!isStrengthActivity(recordActivityType(r))).reduce((s,r)=>s+n(r.minuty),0)/km:0,count:runs.length};}
test('500 users, 50k mixed activities: totals, date filters, ranks and repeated sorting',()=>{
 const runs=[],profiles={};
 for(let u=0;u<500;u++){const uid='u'+u;profiles[uid]={nickname:'Test '+u};for(let j=0;j<100;j++){const type=['běh','chůze','dřepy','kliky'][j%4];runs.push({id:uid+'-'+j,uid,type,km:j%11+1,minuty:j%47+1,repetitions:j+1,timestamp:new Date('2025-01-'+String(j%28+1).padStart(2,'0')+'T12:00:00Z')});}}
 assert.deepEqual(activityMetrics(runs),baseline(runs));
 for(const type of ['běh','chůze','dřepy','kliky']){
 const selected=resultRuns(runs,type,'','');assert.equal(selected.length,12500);
 const aggregated=aggregateResultPeople(selected,profiles);assert.equal(aggregated.length,500);
 for(const metric of ['km','tempo','repetitions']){const ranks=rankResultPeople(aggregated,metric);assert.deepEqual(ranks,resultPeople(selected,profiles,metric));assert.equal(ranks[499].rank,500);}
 assert.equal(visiblePeople(aggregated,'Test',true).length,500);
 assert.equal(visiblePeople(aggregated,'Test 499',false).length,1);
 }
 const t=performance.now();for(let i=0;i<30;i++)activityMetrics(runs);console.log('50k metric passes x30 ms:',performance.now()-t);
});
