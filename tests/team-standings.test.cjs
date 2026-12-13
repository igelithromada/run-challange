const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),ts=require('typescript');
require.extensions['.ts']=(m,p)=>m._compile(ts.transpileModule(fs.readFileSync(p,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText,p);
const {teamSummary,periodStart}=require('../app/lib/teams/standings.ts');
const now=new Date('2026-12-10T12:00:00Z');
const rows=[{userId:'a',type:'běh',km:30,timestamp:new Date('2026-12-09')},{userId:'left',type:'běh',km:10,timestamp:new Date('2026-12-09')},{userId:'a',type:'běh',km:100,timestamp:new Date('2026-11-09')},{userId:'a',type:'kliky',repetitions:50,timestamp:new Date('2026-12-09')}];
test('period metrics preserve past contributions and count current active members only',()=>{const r=teamSummary(rows,['a','b','c'].map(userId=>({userId,active:true})),'month',now);assert.equal(r.sports['běh'].amount,40);assert.equal(r.active,1);assert.equal(r.memberCount,3);assert.equal(r.sports['kliky'].amount,50);assert.equal(r.count,3);assert.equal(periodStart('week',now),'2026-12-07');assert.equal(teamSummary(rows,[],'all',now).sports['běh'].amount,140);});

const {memberAt}=require('../app/lib/teams/membershipDates.ts');
test('team credit uses date of activity, not submission; gaps, leaving and rejoining',()=>{const rows=[{joinedAt:'2026-12-01T10:00:00Z',leaveAt:'2026-12-04T10:00:00Z',active:false},{joinedAt:'2026-12-07T10:00:00Z',active:true}];for(const [date,expected] of [['2026-11-30',false],['2026-12-01T10:00:00Z',true],['2026-12-03',true],['2026-12-04T10:00:00Z',false],['2026-12-06',false],['2026-12-08',true]])assert.equal(memberAt(rows,new Date(date)),expected,date);});


test('member ranking amounts use the selected period and keep repetitions separate', () => {
  const members = ['a', 'b'].map(userId => ({userId, active:true}));
  const walks = [{userId:'a', type:'chůze', km:5, timestamp:new Date('2026-12-09')}];
  const summary = teamSummary([...rows, ...walks], members, 'month', now);
  assert.deepEqual(summary.memberAmounts, [
    {userId:'a', amounts:{'běh':30,'chůze':5,'dřepy':0,'kliky':50}},
    {userId:'b', amounts:{'běh':0,'chůze':0,'dřepy':0,'kliky':0}},
  ]);
});
