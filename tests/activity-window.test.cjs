const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");

test("entry and GPS use a modal with the activity picker before form content",()=>{
  const form=source("app/components/RunForm.tsx");
  const modal=form.indexOf('<OverlayDialog className={`activity-entry-dialog');
  const selector=form.indexOf("<ActivityTypeSelector",modal);
  const fields=form.indexOf('activity-entry-values',modal);
  assert(modal>=0&&selector>modal&&fields>selector);
  assert(form.includes('onDismiss={()=>void closeForm()}'));
  assert(form.includes('panel?.querySelector(".activity-entry-content") ?? panel?.closest("dialog")'));
  assert(!form.includes("scrollIntoView"));
  assert(form.includes('onActiveChange={setGpsActive}'));
  assert(form.includes("await requestConfirmation(text,\"Odejít z měření\""));
  const css=source("app/activity-track.css");
  assert.match(css,/html:has\(dialog:is\(\.activity-entry-dialog,\.entry-form-dialog\)\[open\]\)\{overflow:hidden!important/);
  assert.match(css,/dialog:is\(\.activity-entry-dialog,\.entry-form-dialog\)\{/);
});
test("GPS prewarm requests high accuracy without starting or persisting measurement",()=>{
  const recorder=source("app/components/ActivityRecorder.tsx");
  const begin=recorder.indexOf("const previewEnabled=");
  const end=recorder.indexOf("},[previewEnabled,ownerUid,type,initialGpsPreview]);",begin);
  assert(begin>0&&end>begin);
  const preview=recorder.slice(begin,end);
  assert.match(preview,/!running&&!requestingLocation&&elapsed===0/);
  assert.match(preview,/document\.hidden/);
  assert.match(preview,/createBrowserGpsPreview/);
  assert.match(preview,/preview\.dispose\(\)/);
  assert.match(preview,/window\.clearInterval\(pulse\)/);
  assert(!/recordPoint\(|persist\(|distanceRef|startedAtRef/.test(preview));
  const engine=source("app/lib/gpsPreview.ts");
  assert.match(engine,/enableHighAccuracy:true,maximumAge:0/);
  assert.match(engine,/clearWatch\(watchId\)/);
});
test("native preview is foreground-scoped and compatible with older installers",()=>{
  const native=source("app/components/NativeGpsRecorder.tsx");
  assert.match(native,/prepareSupported=s\.prepareSupported===true/);
  assert.match(native,/prepareSupported&&s\.phase==="idle"&&!s\.busyOther&&!document\.hidden/);
  assert.match(native,/nativeGps\("stopPrepare",ownerUid,type\)/);
});


test("activity entry remains a centered card with visible margins and internal scrolling",()=>{
  const css=source("app/activity-track.css");
  const rule=css.match(/html body dialog:is\(\.activity-entry-dialog,\.entry-form-dialog\)\{([^}]+)\}/)?.[1];
  assert(rule);
  assert.match(rule,/width:min\(calc\(100% - 24px\),560px\)/);
  assert.match(rule,/height:auto;max-height:calc\(var\(--activity-card-viewport\) - 24px\)/);
  assert.match(rule,/transform:translate\(-50%,-50%\)/);
  assert.match(rule,/border-radius:var\(--card-radius,18px\)/);
  assert.match(rule,/overflow:auto;overscroll-behavior:contain/);
});

test("GPS opens directly, starts warmup synchronously and never promises to enable Android GPS",()=>{
  const form=source("app/components/RunForm.tsx");
  const launch=form.slice(form.indexOf("const launchGps=()=>"),form.indexOf("const dialogTitle"));
  assert.match(launch,/preview\.begin\(\)/);
  assert(launch.indexOf("preview.begin()")<launch.indexOf("setShowGpsRecorder(true)"));
  assert(!launch.includes("requestConfirmation"));
  assert(!launch.includes("Zapnout GPS"));
  assert.match(form,/onClick=\{\(\)=>void launchGps\(\)\}/);
});
test("GPS status and accuracy are shared and location is prepared automatically",()=>{
  const web=source("app/components/ActivityRecorder.tsx");
  const native=source("app/components/NativeGpsRecorder.tsx");
  for(const s of [web,native]){
    assert.match(s,/<ActivityGpsStatus status=\{status\} accuracy=/);
    assert(!s.includes("Ověřit polohu"));
    assert(!s.includes("Trasa se při měření ukládá"));
    assert(!s.includes("v reálném čase"));
  }
  assert.match(web,/window\.setInterval\(refresh,GPS_PREVIEW_PULSE_MS\)/);
  assert(!web.includes("disabled={idleBlocked}"));
  const form=source("app/components/RunForm.tsx");
  assert.match(form,/preview\.begin\(\)/);
  assert.match(native,/s\.prepareNeedsPermission&&!permissionRequested/);
  assert.match(native,/state\?\.startConfirmedSupported\?"startConfirmed":action/);
  const status=source("app/components/ActivityGpsStatus.tsx");
  assert.match(status,/activity-gps-status-row[\s\S]*activity-recorder-status[\s\S]*activity-gps-accuracy/);
});

test("live map defaults to open and is local during active measurement",()=>{
 const toggle=source("app/components/LiveTrackToggle.tsx");
 assert.match(toggle,/\[open,setOpen\]=useState\(true\)/);
 assert.match(toggle,/onClick=\{\(\)=>setOpen\(v=>!v\)\}/);
 const map=source("app/lib/routeMapStyle.ts");
 assert.match(map,/https:\/\/tile\.openstreetmap\.org/);
});
