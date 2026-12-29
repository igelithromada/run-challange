const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const path=require("node:path");
const source=p=>fs.readFileSync(path.join(__dirname,"..",p),"utf8");

test("entry and GPS use a modal with the activity picker before form content",()=>{
  const form=source("app/components/RunForm.tsx");
  const modal=form.indexOf('<OverlayDialog className="activity-entry-dialog"');
  const selector=form.indexOf("<ActivityTypeSelector",modal);
  const fields=form.indexOf('activity-entry-values',modal);
  assert(modal>=0&&selector>modal&&fields>selector);
  assert(form.includes('onDismiss={()=>void closeForm()}'));
  assert(form.includes("closest(\"dialog\")?.scrollTo"));
  assert(!form.includes("scrollIntoView"));
  assert(form.includes('onActiveChange={setGpsActive}'));
  assert(form.includes("await requestConfirmation(text,\"Odejít z měření\""));
  const css=source("app/activity-track.css");
  assert.match(css,/html:has\(dialog\.activity-entry-dialog\[open\]\)\{overflow:hidden!important/);
  assert.match(css,/dialog\.activity-entry-dialog\{/);
});
test("GPS prewarm requests high accuracy without starting or persisting measurement",()=>{
  const recorder=source("app/components/ActivityRecorder.tsx");
  const begin=recorder.indexOf("const previewEnabled=");
  const end=recorder.indexOf("},[previewEnabled,ownerUid,type]);",begin);
  assert(begin>0&&end>begin);
  const preview=recorder.slice(begin,end);
  assert.match(preview,/!running&&!requestingLocation&&elapsed===0/);
  assert.match(preview,/document\.visibilityState!=="hidden"/);
  assert.match(preview,/watchPosition\(receive,[\s\S]*enableHighAccuracy:true,maximumAge:0/);
  assert.match(preview,/clearWatch\(previewWatch\)/);
  assert.match(preview,/active=false;stop\(\);window\.clearInterval\(pulse\)/);
  assert(!/recordPoint\(|persist\(|distanceRef|startedAtRef/.test(preview));
});
test("native preview is foreground-scoped and compatible with older installers",()=>{
  const native=source("app/components/NativeGpsRecorder.tsx");
  assert.match(native,/prepareSupported=s\.prepareSupported===true/);
  assert.match(native,/prepareSupported&&s\.phase==="idle"&&!s\.busyOther&&!document\.hidden/);
  assert.match(native,/nativeGps\("stopPrepare",ownerUid,type\)/);
});


test("activity entry remains a centered card with visible margins and internal scrolling",()=>{
  const css=source("app/activity-track.css");
  const rule=css.match(/html body dialog\.activity-entry-dialog\{([^}]+)\}/)?.[1];
  assert(rule);
  assert.match(rule,/width:min\(calc\(100% - 24px\),560px\)/);
  assert.match(rule,/height:auto;max-height:calc\(var\(--activity-card-viewport\) - 24px\)/);
  assert.match(rule,/transform:translate\(-50%,-50%\)/);
  assert.match(rule,/border-radius:var\(--card-radius,18px\)/);
  assert.match(rule,/overflow:auto;overscroll-behavior:contain/);
});
