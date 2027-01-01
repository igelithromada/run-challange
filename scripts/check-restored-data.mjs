import {pathToFileURL} from "node:url";
import {applicationDefault,initializeApp,deleteApp} from "firebase-admin/app";
import {getFirestore} from "firebase-admin/firestore";
import {getAuth} from "firebase-admin/auth";

/** Read-only verification of an already restored, isolated copy.
 * Print aggregate counts only, never personal data or URLs. */
export async function inspectRestoredData(db,auth){
 const [users,profiles,runs,teams,challenges,settings,routes]=await Promise.all([
  db.collection("users").select("deleting").get(),
  db.collection("publicProfiles").select("nickname").get(),
  db.collection("runs").select("uid","deleting","routePreview").get(),
  db.collection("teams").select("deleting").get(),
  db.collection("challenges").select("deleting").get(),
  db.collection("appSettings").select().get(),
  db.collection("recommendedRoutes").select("deleted").get()
 ]);
 const authIds=new Set();let pageToken;
 do{
  const page=await auth.listUsers(1000,pageToken);
  for(const user of page.users)authIds.add(user.uid);
  pageToken=page.pageToken;
 }while(pageToken);
 const profileIds=new Set(users.docs.map(doc=>doc.id));
 const runDocs=runs.docs.filter(doc=>doc.get("deleting")!==true);
 const tracked=runDocs.filter(doc=>typeof doc.get("routePreview")==="string"&&doc.get("routePreview").length);
 let missingTrackDocuments=0;
 for(let i=0;i<tracked.length;i+=50){
  const tracks=await db.getAll(...tracked.slice(i,i+50).map(doc=>doc.ref.collection("track").doc("gps")));
  missingTrackDocuments+=tracks.filter(doc=>!doc.exists).length;
 }
 return {
  authAccounts:authIds.size,userProfiles:users.size,publicProfiles:profiles.size,
  activityRecords:runs.size,teams:teams.size,challenges:challenges.size,settings:settings.size,recommendedRoutes:routes.size,
  profilesWithoutAuth:users.docs.filter(doc=>doc.get("deleting")!==true&&!authIds.has(doc.id)).length,
  authAccountsWithoutProfile:[...authIds].filter(uid=>!profileIds.has(uid)).length,
  publicProfilesWithoutAccount:profiles.docs.filter(doc=>!profileIds.has(doc.id)).length,
  activitiesWithoutProfile:runDocs.filter(doc=>!profileIds.has(doc.get("uid"))).length,
  missingTrackDocuments
 };
}
function argument(name){const index=process.argv.indexOf(name);return index>=0?process.argv[index+1]:"";}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url){
 const project=argument("--project");
 const emulator=process.env.FIRESTORE_EMULATOR_HOST==="127.0.0.1:8080"&&process.env.FIREBASE_AUTH_EMULATOR_HOST==="127.0.0.1:9099";
 const remote=process.argv.includes("--isolated-restore")&&!process.env.FIRESTORE_EMULATOR_HOST&&!process.env.FIREBASE_AUTH_EMULATOR_HOST;
 if(!project||project==="dolni-lhota-run"||(!emulator&&!remote)){
  console.error("Kontrola je pouze pro izolovanou obnovu: --project demo-run-challenge (oba lokální emulátory) nebo --project TEST_ID --isolated-restore. Produkce je zakázána.");
  process.exitCode=2;
 }else{
  const app=initializeApp({projectId:project,...(emulator?{}:{credential:applicationDefault()})});
  const db=getFirestore(app);
  try{
   const result=await inspectRestoredData(db,getAuth(app));
   console.log(JSON.stringify(result,null,2));
   if(result.profilesWithoutAuth||result.publicProfilesWithoutAccount||result.activitiesWithoutProfile||result.missingTrackDocuments)process.exitCode=1;
  }finally{await db.terminate();await deleteApp(app);}
 }
}
