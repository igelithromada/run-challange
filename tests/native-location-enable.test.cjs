const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");
test("new native APK can resolve disabled location without changing the browser recorder",()=>{
  const ui=source("app/components/NativeGpsRecorder.tsx"), bridge=source("app/lib/nativeGps.ts");
  assert.match(bridge,/prepareLocationSupported\?:boolean; prepareNeedsLocation\?:boolean; prepareLocationPending\?:boolean/);
  assert.match(ui,/s\.prepareLocationSupported&&s\.prepareNeedsLocation&&!s\.prepareLocationPending&&!locationRequested/);
  assert.match(ui,/locationRequested=true;\s*s=await nativeGps\("prepareEnableLocation",ownerUid,type\)/);
  assert.match(ui,/if\(s\.prepareNeedsLocation===false\)locationRequested=false/);
  assert.match(ui,/if\(prepareSupported&&s\.phase==="idle"&&!s\.busyOther&&!document\.hidden\)/);
  assert.match(ui,/canEnableLocation\?\s*<button[^>]+onClick=\{\(\)=>void command\("prepareEnableLocation"\)\}/);
});
