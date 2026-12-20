const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
const path = require('node:path');

// Exercise the real API handlers and scoring code against a strict Firestore
// double: transaction reads after writes and batches over 500 writes must fail.
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
class Timestamp {
  constructor(ms) { this.ms = ms; }
  static now() { return new Timestamp(Date.now()); }
  toMillis() { return this.ms; }
  toDate() { return new Date(this.ms); }
}
const field = {
  serverTimestamp: () => Timestamp.now(),
  increment: value => ({ operation: 'increment', value }),
  arrayUnion: (...value) => ({ operation: 'union', value }),
  arrayRemove: (...value) => ({ operation: 'remove', value }),
};
let db, uid = 'u', authenticated = true;
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === 'firebase-admin/firestore') return { Timestamp, FieldValue: field };
  if (request.endsWith('/apiAuth')) return { requireUser: async () => {
    if (!authenticated) throw new Error('UNAUTHORIZED');
    return { decoded: { uid }, adminDb: db };
  }, authErrorResponse: error => error.message === 'UNAUTHORIZED' ? { status:401, message:'Nejsi přihlášen.' } : null };
  return originalLoad.apply(this, arguments);
};
class DB {
  constructor(seed = {}) { this.store = new Map(Object.entries(seed)); this.sequence = 0; this.batchSizes = []; }
  collection(p) { return new Query(this, p); }
  apply(ref, values, merge = false) {
    const old = this.store.get(ref.path) || {};
    const next = merge ? { ...old } : {};
    for (const [key, value] of Object.entries(values)) {
      if (value?.operation === 'increment') next[key] = (old[key] || 0) + value.value;
      else if (value?.operation === 'union') next[key] = [...new Set([...(old[key] || []), ...value.value])];
      else if (value?.operation === 'remove') next[key] = (old[key] || []).filter(x => !value.value.includes(x));
      else next[key] = value;
    }
    this.store.set(ref.path, next);
  }
  batch() {
    const writes = [];
    const b = {
      set: (r, d, o) => writes.push(() => this.apply(r, d, o?.merge)),
      update: (r, d) => writes.push(() => this.apply(r, d, true)),
      commit: async () => { assert.ok(writes.length <= 500); this.batchSizes.push(writes.length); writes.forEach(w => w()); },
    };
    return b;
  }
  async runTransaction(fn) {
    const writes = [];
    const result = await fn({
      get: async ref => { assert.equal(writes.length, 0, 'Firestore forbids reads after writes'); return ref.get(); },
      set: (r, d, o) => writes.push(() => this.apply(r, d, o?.merge)),
      create: (r, d) => writes.push(() => { assert.ok(!this.store.has(r.path)); this.apply(r, d); }),
      update: (r, d) => writes.push(() => this.apply(r, d, true)),
      delete: r => writes.push(() => this.store.delete(r.path)),
    });
    assert.ok(writes.length <= 500);
    writes.forEach(w => w()); return result;
  }
  async recursiveDelete(ref) { for (const key of this.store.keys()) if (key === ref.path || key.startsWith(ref.path + '/')) this.store.delete(key); }
}
class Ref {
  constructor(db, p) { this.db = db; this.path = p; this.id = p.split('/').at(-1); }
  collection(p) { return new Query(this.db, this.path + '/' + p); }
  async get() { return { id: this.id, ref: this, exists: this.db.store.has(this.path), data: () => this.db.store.get(this.path) }; }
  async set(d, o) { this.db.apply(this, d, o?.merge); }
  async update(d) { assert.ok(this.db.store.has(this.path)); this.db.apply(this, d, true); }
  async delete() { this.db.store.delete(this.path); }
}
class Query {
  constructor(db, p, filters = [], fields = null) { this.db = db; this.path = p; this.filters = filters; this.fields = fields; }
  doc(id = 'generated-' + (++this.db.sequence)) { assert.ok(id && !id.includes('/'), 'document ID must be a single path segment'); return new Ref(this.db, this.path + '/' + id); }
  where(key, op, value) { return new Query(this.db, this.path, [...this.filters, [key, op, value]], this.fields); }
  select(...fields) { return new Query(this.db,this.path,this.filters,fields); }
  async get() {
    const docs = [];
    for (const [p, d] of this.db.store) {
      if (!p.startsWith(this.path + '/') || p.split('/').length !== this.path.split('/').length + 1) continue;
      if (!this.filters.every(([k, op, v]) => op === '==' ? d[k] === v : op === 'in' ? v.includes(d[k]) : op === '>=' ? d[k]?.toDate() >= v : op === '<' ? d[k]?.toDate() < v : op === 'array-contains' ? Array.isArray(d[k]) && d[k].includes(v) : (()=>{throw new Error('Unsupported query operator: '+op)})())) continue;
      const snap=await new Ref(this.db,p).get();
      docs.push(this.fields?{...snap,data:()=>Object.fromEntries(this.fields.filter(k=>Object.hasOwn(d,k)).map(k=>[k,d[k]]))}:snap);
    }
    return { docs, size: docs.length, empty: !docs.length };
  }
}
const teams = require('../app/api/teams/manage/route.ts');
const challenges = require('../app/api/challenges/manage/route.ts');
const scoring = require('../app/lib/challenges/server.ts');
async function call(handler, body) {
  const response = await handler.POST(new Request('https://example.test/api', { method: 'POST', body: JSON.stringify(body) }));
  return { status: response.status, body: await response.json() };
}
const day = delta => {
  const d = new Date(); d.setUTCDate(d.getUTCDate() + delta);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Prague', year:'numeric',month:'2-digit',day:'2-digit' }).format(d);
};
const team = (members, type = 'běh') => ({ name: 'Tým', type, memberIds: members, createdBy: 'u' });
const challenge = (kind = 'distance') => ({ name: 'Test', nameKey: 'test', createdBy:'u', kind, activityType:'běh', goal:10, startDate:day(-4), endDate:day(1), state:'active', participantCount:1 });
const tsAt = days => new Timestamp(Date.now() + days * 86400000);

test('teams: creating a team also uses the single membership slot', async () => {
  db = new DB();
  const created = await call(teams, {action:'create', name:'První'});
  assert.equal(created.status, 200);
  assert.equal((await call(teams, {action:'create', name:'Druhý'})).status, 409);
  assert.equal((await call(teams, {action:'create', name:'První'})).status, 409);
  assert.equal((await call(teams, {action:'delete', teamId:created.body.team.id})).status, 200);
  assert.equal((await call(teams, {action:'create', name:'Druhý'})).status, 200);
});
test('teams: joining is blocked until the current membership is ended', async () => {
  db=new DB({'teams/a':{name:'A',managerId:'owner',memberCount:1},'teams/b':{name:'B',managerId:'owner',memberCount:0},
    'teams/a/members/u':{userId:'u',active:true},'teams/a/membershipHistory/h':{userId:'u',active:true}});
  assert.equal((await call(teams,{action:'join',teamId:'a'})).status,200);
  assert.equal((await call(teams,{action:'join',teamId:'b'})).status,409);
  assert.equal(db.store.has('teams/b/members/u'),false);
  assert.equal((await call(teams,{action:'create',name:'Nový tým'})).status,409);
  assert.equal(db.store.get('teams/a/members/u').active,true);
  assert.equal((await call(teams,{action:'leave',teamId:'a'})).status,200);
  assert.equal(db.store.get('teams/a/members/u').active,false);
  assert.equal(db.store.get('teams/a/membershipHistory/h').active,false);
  assert.equal((await call(teams,{action:'join',teamId:'b'})).status,200);
  assert.equal(db.store.get('teams/b/members/u').active,true);
});
test('teams: transfer management and leave is atomic and index-independent', async () => {
  db=new DB({'teams/a':{name:'A',managerId:'u',memberCount:2},'teams/a/members/u':{userId:'u',active:true},
    'teams/a/members/v':{userId:'v',active:true},'teams/a/membershipHistory/h':{userId:'u',active:true}});
  assert.equal((await call(teams,{action:'transfer',teamId:'a',newManagerId:'v',leaveCurrentManager:true})).status,200);
  assert.equal(db.store.get('teams/a').managerId,'v');
  assert.equal(db.store.get('teams/a').memberCount,1);
  assert.equal(db.store.get('teams/a/members/u').active,false);
});
test('teams: deleting rejects joins and recursively removes memberships', async () => {
  db=new DB({'teams/a':{name:'A',managerId:'u',deleting:true},'teams/a/members/u':{userId:'u',active:true}});
  assert.equal((await call(teams,{action:'join',teamId:'a'})).status,404);
  assert.equal((await call(teams,{action:'delete',teamId:'a'})).status,200);
  assert.ok(!db.store.has('teams/a/members/u'));
});
test('APIs reject unauthenticated mutations', async () => {
  authenticated=false;
  try {
    assert.equal((await call(teams,{action:'create',name:'Tým'})).status,401);
    assert.equal((await call(challenges,{action:'create'})).status,401);
  } finally { authenticated=true; }
});
test('challenges: slash in name is safe, creator joins, duplicate name is rejected', async () => {
  db = new DB();
  const body={action:'create',name:'Běh / chůze',kind:'distance',activityType:'běh',goal:10,startDate:day(1),endDate:day(4)};
  const created=await call(challenges,body);
  assert.equal(created.status,200);
  assert.equal(db.store.get(`challenges/${created.body.id}/participants/u`).active,true);
  assert.equal((await call(challenges,body)).status,409);
});
test('a member enrols their entire team, once, and other teams can join the same competition', async () => {
  db = new DB({
    'teams/a':{name:'Lhota'},'teams/a/members/u':{userId:'u',active:true},
    'teams/a/members/v':{userId:'v', active:true},
    'teams/b':{name:'Krásné Pole'},'teams/b/members/w':{userId:'w',active:true},
  });
  const body = {action:'create', name:'Týmový běh', scope:'teams', kind:'distance', activityType:'běh',
    startDate:day(1), endDate:day(4)};
  assert.equal((await call(challenges, {...body, kind:'sharedDistance'})).status, 400);
  const created = await call(challenges, body);
  assert.equal(created.status, 200);
  assert.equal(created.body.challenge.scope, 'teams');
  assert.deepEqual(created.body.challenge.teamIds, ['a']);
  const challengeId = created.body.id;
  const join = {action:'join', challengeId};
  try {
    uid = 'outsider';
    assert.equal((await call(challenges, join)).status, 403);
    uid = 'v';
    const read = require('../app/api/community/read/route.ts');
    const list = await call(read, {resource:'challengeList', filters:{state:'current', activityType:'all'}});
    assert.deepEqual(list.body.data.joinedIds, [challengeId]);
    assert.equal((await call(challenges, join)).status, 200);
    assert.equal(db.store.get(`challenges/${challengeId}`).participantCount, 1);
    uid = 'w';
    assert.equal((await call(challenges, join)).status, 200);
    assert.equal(db.store.get(`challenges/${challengeId}`).participantCount, 2);
    assert.equal(db.store.has(`challenges/${challengeId}/participants/w`), false);
  } finally { uid = 'u'; }
});

test('teams can choose and edit ranking by activity count or member days', async () => {
  db = new DB({
    'teams/a':{name:'Lhota'}, 'teams/a/members/u':{userId:'u',active:true},
  });
  const body = {action:'create', name:'Týmový závod', scope:'teams', activityType:'běh', startDate:day(1), endDate:day(4)};
  const created = await call(challenges, {...body, kind:'activities'});
  assert.equal(created.status,200);
  assert.equal(created.body.challenge.kind,'activities');
  const challengeId = created.body.id;
  assert.equal((await call(challenges, {...body, action:'edit', challengeId, kind:'activeDays'})).status,200);
  assert.equal(db.store.get(`challenges/${challengeId}`).kind,'activeDays');
  assert.equal(db.store.get(`challenges/${challengeId}`).goal,0);
  assert.equal((await call(challenges, {...body, action:'edit', challengeId, kind:'sharedDistance', goal:10})).status,400);
});

test('team activity count uses every eligible record and team days count one per member per Prague date', async () => {
  const entry = id => ({id, name:id, result:0, rank:1, joinedAt:tsAt(-3)});
  const when = new Timestamp(Date.parse(day(-1) + 'T12:00:00Z'));
  const earlier = new Timestamp(Date.parse(day(-2) + 'T12:00:00Z'));
  db = new DB({
    'teams/a':{name:'Alfa'},'teams/b':{name:'Beta'},
    'challenges/count':{...challenge('activities'),scope:'teams',teamIds:['a','b'],teamStandings:[entry('a'),entry('b')]},
    'challenges/days':{...challenge('activeDays'),scope:'teams',teamIds:['a','b'],teamStandings:[entry('a'),entry('b')]},
    'teams/a/activityContributions/1':{userId:'u',type:'běh',km:5,timestamp:when},
    'teams/a/activityContributions/2':{userId:'u',type:'běh',km:2,timestamp:when},
    'teams/a/activityContributions/3':{userId:'v',type:'běh',km:3,timestamp:when},
    'teams/a/activityContributions/4':{userId:'v',type:'běh',km:4,timestamp:earlier},
    'teams/a/activityContributions/walk':{userId:'v',type:'chůze',km:4,timestamp:earlier},
  });
  for (let n=0;n<5;n++) db.store.set(`teams/b/activityContributions/b${n}`,{userId:'w',type:'běh',km:1,timestamp:when});
  await scoring.reconcileChallengesForUser(db,'u');
  const results = id => db.store.get(`challenges/${id}`).teamStandings.map(entry => [entry.id,entry.result,entry.rank]);
  assert.deepEqual(results('count'),[['b',5,1],['a',4,2]]);
  assert.deepEqual(results('days'),[['a',3,1],['b',1,2]]);
});

test('team standings score all members with no personal signup, share tied ranks and freeze at completion', async () => {
  const entry = (id, name, joinedAt) => ({id, name, joinedAt, result:0, rank:1});
  db = new DB({
    'teams/a':{name:'Alfa'},'teams/b':{name:'Beta'},'teams/c':{name:'Gama'},
    'challenges/c':{...challenge(), scope:'teams', teamIds:['a','b','c'], teamStandings:[
      entry('a','Alfa',tsAt(-3)), entry('b','Beta',tsAt(-2)), entry('c','Gama',tsAt(-3)),
    ]},
    'teams/a/activityContributions/first':{userId:'u',type:'běh',km:5,timestamp:tsAt(-1)},
    'teams/a/activityContributions/second':{userId:'v',type:'běh',km:7,timestamp:tsAt(-1)},
    'teams/a/activityContributions/old':{userId:'u',type:'běh',km:40,timestamp:tsAt(-3.5)},
    'teams/b/activityContributions/second':{userId:'v',type:'běh',km:7,timestamp:tsAt(-1)},
    'teams/b/activityContributions/third':{userId:'w',type:'běh',km:12,timestamp:tsAt(-1)},
    'teams/c/activityContributions/walk':{userId:'x',type:'chůze',km:20,timestamp:tsAt(-1)},
  });
  const standings = () => db.store.get('challenges/c').teamStandings.map(entry => [entry.id, entry.result, entry.rank]);
  await scoring.reconcileChallengesForUser(db,'v');
  assert.deepEqual(standings(), [['a',12,1], ['b',12,1], ['c',0,3]]);
  db.store.delete('teams/a/activityContributions/first');
  await scoring.reconcileChallengesForUser(db,'u');
  assert.deepEqual(standings(), [['b',12,1], ['a',7,2], ['c',0,3]]);
  db.store.get('challenges/c').endDate = day(-1);
  await scoring.reconcileChallengeState(db,'c');
  assert.equal(db.store.get('challenges/c').state,'completed');
  db.store.delete('teams/b/activityContributions/third');
  await scoring.reconcileChallengeState(db,'c');
  assert.deepEqual(standings(), [['b',12,1], ['a',7,2], ['c',0,3]]);
});
test('challenges: membership is idempotent and rejoin resets the scoring boundary', async () => {
  db=new DB({'challenges/c':challenge()});
  await call(challenges,{action:'join',challengeId:'c'});
  await call(challenges,{action:'join',challengeId:'c'});
  assert.equal(db.store.get('challenges/c').participantCount,2);
  await call(challenges,{action:'leave',challengeId:'c'});
  await call(challenges,{action:'leave',challengeId:'c'});
  assert.equal(db.store.get('challenges/c').participantCount,1);
  await call(challenges,{action:'join',challengeId:'c'});
  assert.equal(db.store.get('challenges/c/participants/u').active,true);
  assert.ok(db.store.get('challenges/c/participants/u').joinedAt.toMillis() > Date.now()-5000);
});
test('challenges: edits and deletes are blocked by calendar date even if state is stale', async () => {
  db=new DB({'challenges/c':{...challenge(),state:'planned'}});
  assert.equal((await call(challenges,{action:'delete',challengeId:'c'})).status,409);
  assert.equal((await call(challenges,{action:'edit',challengeId:'c',name:'Test',kind:'distance',activityType:'běh',goal:5,startDate:day(1),endDate:day(2)})).status,409);
});
test('scoring: all goal types exclude old, future, invalid and other-activity runs', async () => {
  // These two activities intentionally share one Prague calendar day, even when CI runs near midnight.
  const activityTime = new Date(day(-1) + 'T12:00:00Z').getTime();
  for (const [kind, expected] of [['distance',11],['sharedDistance',11],['activities',2],['activeDays',1]]) {
    db=new DB({'challenges/c':challenge(kind),'challenges/c/participants/u':{active:true,userId:'u',joinedAt:tsAt(-2)},
      'runs/a':{uid:'u',type:'běh',km:5,timestamp:new Timestamp(activityTime)},'runs/b':{uid:'u',type:'běh',km:6,timestamp:new Timestamp(activityTime + 60_000)},
      'runs/old':{uid:'u',type:'běh',km:100,timestamp:tsAt(-3)},'runs/walk':{uid:'u',type:'chůze',km:100,timestamp:tsAt(-1)},
      'runs/future':{uid:'u',type:'běh',km:100,timestamp:tsAt(1)},'runs/invalid':{uid:'u',type:'běh',km:100,timestamp:'invalid'}});
    await scoring.reconcileChallengesForUser(db,'u');
    assert.equal(db.store.get('challenges/c/participants/u').result,expected,kind);
    if(kind==='sharedDistance')assert.equal(db.store.get('challenges/c').sharedProgress,11);
    db.store.delete('runs/a');
    await scoring.reconcileChallengesForUser(db,'u');
    assert.equal(db.store.get('challenges/c/participants/u').result,kind==='activities'||kind==='activeDays'?1:6);
  }
});
test('scoring: lifecycle refresh starts planned challenges and completes empty challenges', async () => {
  db=new DB({'challenges/start':{...challenge(),state:'planned'},'challenges/empty':{...challenge(),endDate:day(-1)}});
  assert.equal((await call(challenges,{action:'refresh'})).status,200);
  assert.equal(db.store.get('challenges/start').state,'active');
  assert.equal(db.store.get('challenges/empty').state,'completed');
});
test('scoring: 901 participants finalize safely, with completion written in the final batch', async () => {
  for(const kind of ['distance','sharedDistance']) {
    const seed={'challenges/c':{...challenge(kind),endDate:day(-1)}};
    for(let i=0;i<901;i++)seed[`challenges/c/participants/p${i}`]={active:true,joinedAt:tsAt(-3)};
    db=new DB(seed);
    const apply=db.apply.bind(db);
    db.apply=(r,d,m)=>{
      if(d.state==='completed')for(let i=0;i<901;i++)assert.ok(db.store.get(`challenges/c/participants/p${i}`).finalizedAt);
      apply(r,d,m);
    };
    await scoring.reconcileChallengeState(db,'c');
    assert.equal(db.store.get('challenges/c').state,'completed');
    assert.deepEqual(db.batchSizes,[450,450,2]);
  }
});

test('community reads authenticate, hide deleting records and bind membership to caller', async () => {
  const read = require('../app/api/community/read/route.ts');
  db = new DB({ 'teams/t': { name:'Tým' }, 'teams/t/members/u':{userId:'u',active:true},
    'challenges/c':challenge(),'challenges/hidden':{...challenge(),deleting:true},
    'challenges/c/participants/u':{userId:'u',active:true},'challenges/c/participants/other':{userId:'other',active:false} });
  assert.deepEqual((await call(read,{resource:'teamMemberships'})).body.data,['t']);
  db.store.set('teams/removed',{ name:'Smazaný tým', deleting:true });
  db.store.set('teams/elsewhere',{ name:'Jiný tým' });
  db.store.set('teams/elsewhere/members/other',{ userId:'other', active:true });
  const directory = await call(read,{ resource:'teamDirectory', userId:'other' });
  assert.deepEqual(directory.body.data.teams.map(team => team.id),['t','elsewhere']);
  assert.deepEqual(directory.body.data.joinedIds,['t']);

  const list=await call(read,{resource:'challenges'});
  assert.equal(list.body.data.length,1);
  assert.equal((await call(read,{resource:'challenge',id:'hidden'})).body.data,null);
  const membership=await call(read,{resource:'challengeMembership',id:'c',userId:'other'});
  assert.equal(membership.body.data.userId,'u');
  assert.equal((await call(read,{resource:'users',id:'u'})).status,400);
  assert.equal((await call(read,{resource:'team',id:'../users/u'})).status,400);
  authenticated=false;
  try { assert.equal((await call(read,{resource:'challenges'})).status,401); }
  finally { authenticated=true; }
});

test('strength challenges: validate units on create/edit and score each category separately', async () => {
  for(const type of ['dřepy','kliky']) {
    db=new DB();
    const body={action:'create',name:`${type} stovka`,kind:'repetitions',activityType:type,goal:100,startDate:day(1),endDate:day(4)};
    const created=await call(challenges,body);assert.equal(created.status,200);assert.equal(created.body.challenge.activityType,type);
    assert.equal((await call(challenges,{...body,name:'Chybné jednotky',kind:'distance'})).status,400);
    assert.equal((await call(challenges,{...body,name:'Zlomek',goal:1.5})).status,400);
    assert.equal((await call(challenges,{...body,action:'edit',challengeId:created.body.id,kind:'distance'})).status,400);
    assert.equal((await call(challenges,{...body,action:'edit',challengeId:created.body.id,kind:'sharedRepetitions'})).status,200);
    assert.equal(db.store.get(`challenges/${created.body.id}`).kind,'sharedRepetitions');
  }
  const activityTime=new Date(day(-1)+'T12:00:00Z').getTime();
  for(const type of ['dřepy','kliky'])for(const [kind,expected]of [['repetitions',110],['sharedRepetitions',110],['activities',2],['activeDays',1]]) {
    db=new DB({'challenges/c':{...challenge(kind),activityType:type,goal:100},'challenges/c/participants/u':{active:true,userId:'u',joinedAt:tsAt(-2)},
      'runs/a':{uid:'u',type,repetitions:50,km:0,timestamp:new Timestamp(activityTime)},'runs/b':{uid:'u',type,repetitions:60,km:0,timestamp:new Timestamp(activityTime+60000)},
      'runs/other':{uid:'u',type:type==='dřepy'?'kliky':'dřepy',repetitions:999,timestamp:tsAt(-1)},'runs/run':{uid:'u',type:'běh',km:999,timestamp:tsAt(-1)},
      'runs/old':{uid:'u',type,repetitions:999,timestamp:tsAt(-3)},'runs/future':{uid:'u',type,repetitions:999,timestamp:tsAt(1)}});
    await scoring.reconcileChallengesForUser(db,'u');assert.equal(db.store.get('challenges/c/participants/u').result,expected,`${type}:${kind}`);
    if(kind==='sharedRepetitions')assert.equal(db.store.get('challenges/c').sharedProgress,110);
    db.store.get('runs/a').repetitions=25;await scoring.reconcileChallengesForUser(db,'u');
    assert.equal(db.store.get('challenges/c/participants/u').result,kind.endsWith('Repetitions')||kind==='repetitions'?85:expected);
    db.store.delete('runs/a');await scoring.reconcileChallengesForUser(db,'u');
    assert.equal(db.store.get('challenges/c/participants/u').result,kind==='activities'||kind==='activeDays'?1:60);
    db.store.get('challenges/c').endDate=day(-1);await scoring.reconcileChallengeState(db,'c');
    assert.equal(db.store.get('challenges/c').state,'completed');assert.equal(db.store.get('challenges/c/participants/u').finalResult,kind==='activities'||kind==='activeDays'?1:60);
  }
});

test('team strength totals stay separate and reconcile edits, duplicate syncs, type changes and deletions', async () => {
  const {syncRunTeamContributions}=require('../app/lib/teams/contributions.ts');
  db=new DB({'teams/t':{name:'Tým'},'teams/t/membershipHistory/h':{userId:'u',joinedAt:tsAt(-3),active:true},'runs/r':{uid:'u',type:'dřepy',repetitions:40,km:0,teamIds:['t'],timestamp:tsAt(-1),createdAt:tsAt(-1)}});
  await syncRunTeamContributions(db,'r');await syncRunTeamContributions(db,'r');
  assert.equal(db.store.get('teams/t')['stats.squatRepetitions'],40);assert.equal(db.store.get('teams/t')['stats.squatActivities'],1);assert.equal(db.store.get('teams/t')['stats.runningActivities'],undefined);
  db.store.get('runs/r').repetitions=60;await syncRunTeamContributions(db,'r');assert.equal(db.store.get('teams/t')['stats.squatRepetitions'],60);
  db.store.get('runs/r').type='kliky';await syncRunTeamContributions(db,'r');assert.equal(db.store.get('teams/t')['stats.squatRepetitions'],0);assert.equal(db.store.get('teams/t')['stats.pushupRepetitions'],60);assert.equal(db.store.get('teams/t')['stats.squatActivities'],0);
  db.store.get('runs/r').timestamp=tsAt(-4);await syncRunTeamContributions(db,'r');assert.equal(db.store.get('teams/t')['stats.pushupRepetitions'],0);assert.equal(db.store.has('teams/t/activityContributions/r'),false);
  db.store.get('runs/r').timestamp=tsAt(-1);await syncRunTeamContributions(db,'r');assert.equal(db.store.get('teams/t')['stats.pushupRepetitions'],60);
  db.store.get('runs/r').deleting=true;await syncRunTeamContributions(db,'r');await syncRunTeamContributions(db,'r');assert.equal(db.store.get('teams/t')['stats.pushupRepetitions'],0);assert.equal(db.store.get('teams/t')['stats.pushupActivities'],0);assert.equal(db.store.has('teams/t/activityContributions/r'),false);
});

test('challenge list queries one state and batches only the caller’s visible memberships', async () => {
  const read = require('../app/api/community/read/route.ts');
  const filters = { state: 'active', activityType: 'běh', monthStart: '2026-11-01', monthEnd: '2026-11-30' };
  const current = { name: 'Běh', state: 'active', activityType: 'běh', startDate: '2026-10-30', endDate: '2026-11-04' };
  db = new DB({
    'challenges/current': current,
    'challenges/later': { ...current, startDate: '2026-11-02' },
    'challenges/hidden': { ...current, deleting: true },
    'challenges/otherActivity': { ...current, activityType: 'chůze' },
    'challenges/old': { ...current, endDate: '2026-10-31' },
    'challenges/planned': { ...current, state: 'planned' },
    'challenges/done': { ...current, state: 'completed' },
    'challenges/current/participants/u': { active: true, result: 3.5 },
    'challenges/later/participants/u': { active: false },
    'challenges/later/participants/other': { active: true },
  });
  const collection = db.collection.bind(db);
  const queries = [];
  db.collection = name => {
    const query = collection(name);
    const where = query.where.bind(query);
    query.where = (...args) => { queries.push([name, ...args]); return where(...args); };
    return query;
  };
  const membershipBatches = [];
  db.getAll = async (...refs) => {
    membershipBatches.push(refs.map(ref => ref.path));
    return Promise.all(refs.map(async ref => {
      const snap = await ref.get();
      const [, id] = ref.path.split('/');
      return { ...snap, ref: { parent: { parent: { id } } } };
    }));
  };

  const request = { resource: 'challengeList', userId: 'other', filters };
  const { status, body } = await call(read, request);
  assert.equal(status, 200);
  assert.deepEqual(body.data.items.map(item => item.id), ['current', 'later']);
  assert.deepEqual(body.data.joinedIds, ['current']);
  assert.deepEqual(body.data.myResults, {current:3.5});
  assert.deepEqual(queries, [['challenges', 'state', '==', 'active']]);
  assert.deepEqual(membershipBatches, [['challenges/current/participants/u', 'challenges/later/participants/u']]);

  for (const [state, id] of [['planned', 'planned'], ['completed', 'done']]) {
    const result = await call(read, { ...request, filters: { ...filters, state } });
    assert.equal(result.status, 200);
    assert.deepEqual(result.body.data.items.map(item => item.id), [id]);
    assert.deepEqual(result.body.data.joinedIds, []);
  }

  const empty = await call(read, { ...request, filters: { ...filters, activityType: 'kliky' } });
  assert.deepEqual(empty.body.data, { items: [], joinedIds: [], myResults: {} });
  assert.equal(membershipBatches.length, 3);
  assert.equal((await call(read, { ...request, filters: { ...filters, state: 'unknown' } })).status, 400);
});


test('shared activity refresh skips the roster for nonmembers and only recalculates the affected member', async () => {
  db = new DB({
    'challenges/c': {...challenge('sharedDistance'), sharedProgress: 10, participantCount: 2},
    'challenges/c/participants/u': {userId:'u', active:true, joinedAt:tsAt(-2), result:4},
    'challenges/c/participants/v': {userId:'v', active:true, joinedAt:tsAt(-2), result:6},
    'runs/a': {uid:'u', type:'běh', km:5, timestamp:tsAt(-1)},
    'runs/b': {uid:'v', type:'běh', km:99, timestamp:tsAt(-1)},
  });
  const reads=[];
  const collection=db.collection.bind(db);
  db.collection=name=>{const q=collection(name);if(name==='runs'){const where=q.where.bind(q);q.where=(...args)=>{reads.push(args);return where(...args);};}return q;};
  await scoring.reconcileChallengesForUser(db,'stranger',true);
  assert.equal(reads.length,0);
  assert.equal(db.store.get('challenges/c').sharedProgress,10);
  await scoring.reconcileChallengesForUser(db,'u',true);
  assert.deepEqual(reads,[['uid','==','u']]);
  assert.equal(db.store.get('challenges/c/participants/u').result,5);
  assert.equal(db.store.get('challenges/c/participants/v').result,6);
  assert.equal(db.store.get('challenges/c').sharedProgress,11);
});

test('team results group sports in one read and calculate weighted pace, period boundaries and member totals', async()=>{
  const read=require('../app/api/community/read/route.ts');
  const at=new Timestamp(Date.parse('2026-11-16T12:00:00Z'));
  db=new DB({
    'teams/t':{name:'Tým'},'teams/t/members/u':{active:true,userId:'u'},
    'teams/t/activityContributions/a':{userId:'u',type:'běh',km:2,minutes:20,timestamp:at},
    'teams/t/activityContributions/b':{userId:'v',type:'běh',km:3,minutes:15,timestamp:at},
    'teams/t/activityContributions/c':{userId:'u',type:'kliky',repetitions:40,minutes:4,timestamp:at},
    'teams/t/activityContributions/old':{userId:'u',type:'běh',km:999,timestamp:new Timestamp(Date.parse('2026-11-14T12:00:00Z'))},
    'teams/t/activityContributions/future':{userId:'u',type:'běh',km:999,timestamp:new Timestamp(Date.parse('2026-11-18T12:00:00Z'))},
    'teams/hide':{name:'Smazaný',deleting:true}
  });
  const filters={activityType:'all',from:'2026-11-16',to:'2026-11-16'};
  const list=await call(read,{resource:'teamResults',filters});
  assert.equal(list.status,200);
  assert.deepEqual(list.body.data.joinedIds,['t']);
  const run=list.body.data.bySport['běh'][0];
  assert.equal(run.km,5);assert.equal(run.minutes,35);assert.equal(run.pace,7);assert.equal(run.count,2);
  assert.equal(list.body.data.bySport['kliky'][0].repetitions,40);
  assert.equal(list.body.data.bySport['chůze'][0].count,0);
  const detail=await call(read,{resource:'teamResults',id:'t',filters});
  assert.equal(detail.status,200);
  assert.deepEqual(detail.body.data.bySport['běh'][0].memberResults.map(m=>[m.uid,m.km,m.pace]),[['u',2,10],['v',3,5]]);
  assert.equal((await call(read,{resource:'teamResults',filters:{...filters,from:'2026-11-31'}})).status,400);
});
