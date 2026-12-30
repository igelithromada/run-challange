const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const {selectableMonth,selectableYear,yearPageStart,MONTH_NAMES}=require("../app/lib/monthSelection.ts");

test("month selection keeps the existing day and date-time bounds, including partial months",()=>{
 const min="2024-02-15T13:00",max="2026-03-03T08:30";
 assert.equal(selectableMonth(2024,0,min,max),false);
 assert.equal(selectableMonth(2024,1,min,max),true);
 assert.equal(selectableMonth(2026,2,min,max),true);
 assert.equal(selectableMonth(2026,3,min,max),false);
 assert.equal(selectableYear(2023,min,max),false);
 assert.equal(selectableYear(2024,min,max),true);
 assert.equal(selectableYear(2027,min,max),false);
 assert.equal(selectableMonth(1900,-1),false);
 assert.equal(selectableMonth(9999,12),false);
 assert.equal(selectableMonth(2026,-1,"2025-12-01","2026-05-01"),true);
 assert.equal(MONTH_NAMES.length,12);
 assert.equal(yearPageStart(2026),2020);
 assert.equal(yearPageStart(1900),1900);
 assert.ok(yearPageStart(9999)<=9999);
});
test("date fields and all month calendars share the same month/year selector",()=>{
 const field=fs.readFileSync("app/components/DateTimeField.tsx","utf8");
 assert.match(field,/<MonthYearChooser month=\{month\} min=\{min\} max=\{max\}/);
 assert.match(field,/setMonth\(value\);setChoosingMonth\(false\)/);
 for(const file of ["app/components/ActivityCalendar.tsx","app/trainer/page.tsx","app/challenges/page.tsx"]){
  const source=fs.readFileSync(file,"utf8");
  assert.match(source,/<MonthYearHeading month=\{month\}/);
 }
});
test("map preview keeps linked OSM credit in the map rather than below the elevation profile",()=>{
 const preview=fs.readFileSync("app/components/TrackOverviewPreview.tsx","utf8");
 const attachment=fs.readFileSync("app/components/TrackAttachment.tsx","utf8");
 assert.match(preview,/activity-track-map-preview[\s\S]*activity-track-map-credit[\s\S]*openstreetmap\.org\/copyright[\s\S]*activity-track-mini-profile/);
 assert.doesNotMatch(attachment,/activity-track-attribution/);
 assert.match(attachment,/<button type="button" className="activity-track-hit"/);
});
