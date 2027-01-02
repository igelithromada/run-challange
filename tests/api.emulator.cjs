const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const ts = require('typescript');
const { initializeApp, deleteApp } = require('firebase-admin/app');
const { getFirestore, Timestamp } = require('firebase-admin/firestore');
require.extensions['.ts'] = (module, filename) => module._compile(ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText, filename);
const app = initializeApp({ projectId: 'demo-run-api' }, 'api-integration');
const db = getFirestore(app);
const load = Module._load;
Module._load = function(request) {
  if (request.endsWith('/apiAuth')) return { requireUser: async request => ({ decoded: { uid: request.headers.get('x-test-user') || 'u' }, adminDb: db }), authErrorResponse: () => null };
  return load.apply(this, arguments);
};
const teams = require('../app/api/teams/manage/route.ts');
const challenges = require('../app/api/challenges/manage/route.ts');
const statistics = require('../app/api/teams/statistics/route.ts');
async function call(handler, body, uid = 'u') {
  return handler.POST(new Request('https://example.test/api', { method:'POST', headers:{'x-test-user':uid}, body:JSON.stringify(body) }));
}
test('real Firestore transactions: concurrent creation, switching and deletion', { skip: !process.env.FIRESTORE_EMULATOR_HOST }, async () => {
  try {
    const creations = await Promise.all(Array.from({length:6}, (_,i) => call(teams,{action:'create',name:'Souběžný tým '+i})));
    assert.equal(creations.filter(r=>r.status===200).length,1);
    assert.equal(creations.filter(r=>r.status===409).length,5);
    const allTeams=await db.collection('teams').get();
    const first=allTeams.docs[0].id;
    await db.collection('teams').doc('second').set({name:'Druhý',managerId:'u',memberCount:0});
    assert.equal((await call(teams,{action:'join',teamId:'second'})).status,409);
    const race = await Promise.all([
      call(teams,{action:'join',teamId:first},'another-user'),
      call(teams,{action:'join',teamId:'second'},'another-user'),
      call(teams,{action:'create',name:'Jiný souběžný tým'},'another-user'),
    ]);
    assert.deepEqual(race.map(response=>response.status).sort(),[200,409,409]);
    assert.equal((await db.collection('teams').doc(first).collection('members').doc('u').get()).data().active,true);
    const responses=await Promise.all([call(teams,{action:'join',teamId:'second'},'v'),call(teams,{action:'delete',teamId:'second'})]);
    assert.ok([200,404,409].includes(responses[0].status));
    assert.equal(responses[1].status,200);
    assert.equal((await db.collection('teams').doc('second').get()).exists,false);
    assert.equal((await db.collection('teams').doc('second').collection('members').doc('v').get()).exists,false);
    const start=new Date();start.setDate(start.getDate()+1);
    const end=new Date();end.setDate(end.getDate()+5);
    const body={action:'create',kind:'distance',activityType:'běh',goal:5,startDate:start.toISOString().slice(0,10),endDate:end.toISOString().slice(0,10)};
    const created=await Promise.all(Array.from({length:6},(_,i)=>call(challenges,{...body,name:'Výzva '+i})));
    assert.equal(created.filter(r=>r.status===200).length,5);
    assert.equal(created.filter(r=>r.status===409).length,1);
    const scoring=require('../app/lib/challenges/server.ts');
    const yesterday=new Date();yesterday.setDate(yesterday.getDate()-1);
    const shared=db.collection('challenges').doc('shared');
    await shared.set({name:'Společná',kind:'sharedDistance',activityType:'běh',goal:20,state:'active',startDate:yesterday.toISOString().slice(0,10),endDate:end.toISOString().slice(0,10)});
    for(const [member,km] of [['u',5],['v',7]]) {
      await shared.collection('participants').doc(member).set({userId:member,active:true,joinedAt:Timestamp.fromDate(yesterday)});
      await db.collection('runs').doc(member).set({uid:member,type:'běh',km,timestamp:Timestamp.now()});
    }
    await Promise.all([scoring.reconcileChallengesForUser(db,'u'),scoring.reconcileChallengesForUser(db,'v')]);
    assert.equal((await shared.get()).data().sharedProgress,12);
    await call(challenges,{action:'leave',challengeId:'shared'},'u');
    assert.equal((await shared.get()).data().sharedProgress,7);

    const team = db.collection('teams').doc(first);
    const rival = db.collection('teams').doc('rival');
    await rival.set({name:'Soupeř'});
    await rival.collection('members').doc('rival-member').set({active:true});
    await team.collection('members').doc('representative').set({active:true});
    await team.collection('members').doc('never-signed-up').set({active:true});
    const createdCompetition = await call(challenges, {
      ...body, name:'Týmový závod', scope:'teams',
    }, 'representative');
    assert.equal(createdCompetition.status, 200);
    const {id: competitionId} = await createdCompetition.json();
    const competition = db.collection('challenges').doc(competitionId);
    const join = {action:'join', challengeId:competitionId};
    const enrolment = await Promise.all([
      call(challenges, join, 'rival-member'),
      call(challenges, join, 'rival-member'),
    ]);
    assert.ok(enrolment.every(response=>response.status===200));
    assert.equal((await competition.get()).data().participantCount, 2);
    const today = require('../app/lib/challengeDates.ts').challengeToday();
    await competition.update({state:'active', startDate:today});
    const now = Timestamp.now();
    await team.collection('activityContributions').doc('team-run').set({
      userId:'never-signed-up', type:'běh', km:5, timestamp:now,
    });
    await rival.collection('activityContributions').doc('rival-run').set({
      userId:'rival-member', type:'běh', km:8, timestamp:now,
    });
    await scoring.reconcileChallengesForUser(db,'never-signed-up');
    const standings = (await competition.get()).data().teamStandings;
    assert.deepEqual(standings.map(({id,result,rank})=>[id,result,rank]), [['rival',8,1],[first,5,2]]);
    assert.equal((await competition.collection('participants').get()).size, 0);
    await team.collection('activityContributions').doc('outside-challenges').set({
      userId:'never-signed-up', type:'chůze', km:100, timestamp:now,
    });
    await db.collection('challenges').doc('overlapping-competition').set({
      ...(await competition.get()).data(), name:'Souběžná výzva',
    });
    const result = await statistics.GET(new Request(`https://example.test/api?id=${first}&period=all`));
    assert.equal(result.status, 200);
    const { data } = await result.json();
    assert.deepEqual(new Set(data.challenges.map(challenge=>challenge.id)), new Set([competitionId, 'overlapping-competition']));
    assert.equal(data.challenges[0].result, 5);
    assert.equal(data.challenges[0].rank, 2);
    assert.equal(data.memberAmounts.find(member=>member.userId==='never-signed-up').amounts['běh'], 5);
    assert.equal(data.sports['běh'].amount, 5);
    assert.equal(data.sports['chůze'].count, 0);
    assert.equal(data.count, 1);
  } finally {
    for(const collection of ['teams','teamNames','users','challenges','challengeNames','runs'])await db.recursiveDelete(db.collection(collection));
    await db.terminate();await deleteApp(app);
  }
});
