import assert from "node:assert/strict";
import {initializeApp,deleteApp} from "firebase-admin/app";
import {getAuth} from "firebase-admin/auth";
import {getFirestore,Timestamp} from "firebase-admin/firestore";
import {inspectRestoredData} from "./check-restored-data.mjs";
assert.equal(process.env.FIREBASE_AUTH_EMULATOR_HOST,"127.0.0.1:9099");
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,"127.0.0.1:8080");
const app=initializeApp({projectId:"demo-run-challenge"}),auth=getAuth(app),db=getFirestore(app);
const uid="restore-fixture";
try{
 if(process.argv.includes("--verify")){
  const result=await inspectRestoredData(db,auth);
  assert.equal(result.authAccounts,1);
  assert.equal(result.userProfiles,1);
  assert.equal(result.publicProfiles,1);
  assert.equal(result.activityRecords,1);
  for(const key of ["profilesWithoutAuth","authAccountsWithoutProfile","publicProfilesWithoutAccount","activitiesWithoutProfile","missingTrackDocuments"])assert.equal(result[key],0,key);
  const run=(await db.doc("runs/restore-run").get()).data();
  assert.equal(run.uid,uid);assert.equal(run.km,6.25);
  assert.equal((await db.doc("runs/restore-run/track/gps").get()).data().points.length,2);
  assert.equal((await auth.getUser(uid)).email,"restore@example.test");
  console.log("RESTORE VERIFIED: Auth, user, public profile, activity, GPS child document",JSON.stringify(result));
 }else{
  await auth.createUser({uid,email:"restore@example.test",password:"Fixture-not-production-123"});
  const batch=db.batch();
  batch.set(db.doc("users/"+uid),{nickname:"Test obnovy",role:"user"});
  batch.set(db.doc("publicProfiles/"+uid),{nickname:"Test obnovy"});
  batch.set(db.doc("runs/restore-run"),{uid,km:6.25,type:"běh",timestamp:Timestamp.fromMillis(1798790400000),routePreview:"synthetic"});
  batch.set(db.doc("runs/restore-run/track/gps"),{points:[{lat:49.84,lon:18.09},{lat:49.85,lon:18.10}]});
  await batch.commit();console.log("Synthetic restore fixture created");
 }
}finally{await db.terminate();await deleteApp(app);}
