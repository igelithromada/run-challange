const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,p);
const {teamSummary,periodStart}=require('../app/lib/teams/standings.ts');
const now=new Date('2026-12-10T12:00:00Z');
const rows=[{userId:'a',type:'běh',km:30,timestamp:new Date('2026-12-09')},{userId:'left',type:'běh',km:10,timestamp:new Date('2026-12-09')},{userId:'a',type:'běh',km:100,timestamp:new Date('2026-11-09')},{userId:'a',type:'kliky',repetitions:50,timestamp:new Date('2026-12-09')}];
test('period metrics preserve past contributions and count current active members only',()=>{const r=teamSummary(rows,['a','b','c'].map(userId=>({userId,active:true})),'month',now);assert.equal(r.sports['běh'].amount,40);assert.equal(r.active,1);assert.equal(r.memberCount,3);assert.equal(r.sports['kliky'].amount,50);assert.equal(r.count,3);assert.equal(periodStart('week',now),'2026-12-07');assert.equal(teamSummary(rows,[],'all',now).sports['běh'].amount,140);});
