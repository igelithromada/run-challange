const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
const {initializeApp,deleteApp}=require('firebase-admin/app');
const {getFirestore,Timestamp}=require('firebase-admin/firestore');
require.extensions['.ts']=(m,f)=>m._compile(ts.transpileModule(fs.readFileSync(f,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText,f);
const {readIndividualResults,invalidateResultLedger}=require('../app/lib/resultsLedgerServer.ts');

test('real Firestore result ledgers: warm reads, selective invalidation, moves, deletion and recovery',{skip:!process.env.FIRESTORE_EMULATOR_HOST},async()=>{
 const app=initializeApp({projectId:'demo-result-ledgers'},'result-ledgers');
 const db=getFirestore(app);
 const doc=(name)=>db.doc(name);
 const activity=(uid,km,minuty,day,type='běh',repetitions=0)=>({uid,type,km,minuty,repetitions,timestamp:Timestamp.fromDate(new Date(day+'T12:00:00Z'))});
 const find=(r,uid,type='běh')=>r.bySport[type].find(p=>p.uid===uid);
 try{
  await Promise.all(['u','v','none','deleting'].map(uid=>doc('users/'+uid).set({deleting:uid==='deleting'})));
  await Promise.all([
   doc('runs/a').set(activity('u',2,20,'2026-01-02')),
   doc('runs/b').set(activity('u',3,15,'2026-01-03')),
   doc('runs/c').set(activity('v',4,24,'2026-01-03')),
   doc('runs/strength').set(activity('u',0,2,'2026-01-03','kliky',40)),
   doc('runs/hidden').set(activity('deleting',100,1,'2026-01-03')),
  ]);
  let all=await readIndividualResults(db,'','');
  assert.equal(find(all,'u').km,5);assert.equal(find(all,'u').pace,7);
  assert.equal(find(all,'u','kliky').repetitions,40);assert.equal(find(all,'v').km,4);
  assert.equal(find(all,'deleting'),undefined);assert.equal(find(all,'none'),undefined);
  const oldU=(await doc('resultLedgers/u').get()).updateTime.toMillis();
  const oldV=(await doc('resultLedgers/v').get()).updateTime.toMillis();
  const range=await readIndividualResults(db,'2026-01-03','2026-01-03');
  assert.equal(find(range,'u').km,3);assert.equal(find(range,'u').pace,5);
  assert.equal((await doc('resultLedgers/u').get()).updateTime.toMillis(),oldU);
  await db.runTransaction(async tx=>{tx.update(doc('runs/b'),{km:6,minuty:30,timestamp:Timestamp.fromDate(new Date('2026-01-04T12:00:00Z'))});invalidateResultLedger(db,tx,'u');});
  all=await readIndividualResults(db,'','');
  assert.equal(find(all,'u').km,8);assert.equal(find(all,'u').pace,6.25);
  assert.equal((await doc('resultLedgers/v').get()).updateTime.toMillis(),oldV);
  assert.equal(find(await readIndividualResults(db,'2026-01-03','2026-01-03'),'u'),undefined);
  await db.runTransaction(async tx=>{tx.delete(doc('runs/a'));invalidateResultLedger(db,tx,'u');});
  assert.equal(find(await readIndividualResults(db,'',''),'u').km,6);
  await doc('resultLedgers/u').update({totalsJson:'corrupt'});
  assert.equal(find(await readIndividualResults(db,'',''),'u').km,6);
  await doc('users/u').update({deleting:true});
  assert.equal(find(await readIndividualResults(db,'',''),'u'),undefined);
 }finally{
  for(const name of ['users','runs','resultLedgers'])await db.recursiveDelete(db.collection(name));
  await db.terminate();await deleteApp(app);
 }
});
