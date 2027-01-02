const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs");
const ts=require("typescript");
const path=require("node:path");
require.extensions[".ts"]=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,"utf8"),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,filename);
const {validPickerValue,allowedPickerDay,initialPickerValue,pickerLabel,pickerError}=require("../app/lib/dateTimePicker.ts");
test("calendar dates and time bounds are validated",()=>{
 assert.equal(validPickerValue("2026-02-29","date"),false);
 assert.equal(validPickerValue("2028-02-29","date"),true);
 assert.equal(allowedPickerDay("2026-12-12","2026-12-13"),false);
 assert.equal(allowedPickerDay("2026-12-13","2026-12-13T08:30"),true);
 assert.equal(validPickerValue("2026-12-13T08:29","datetime-local","2026-12-13T08:30"),false);
 assert.equal(validPickerValue("2026-12-13T08:30","datetime-local","2026-12-13T08:30"),true);
 assert.equal(validPickerValue("24:00","time"),false);
 assert.equal(validPickerValue("23:60","time"),false);
 assert.equal(validPickerValue("00:00","time"),true);
 assert.equal(initialPickerValue("2026-12-01","date","2026-12-13"),"2026-12-13");
 assert.equal(initialPickerValue("2027-01-01","date",undefined,"2026-12-31"),"2026-12-31");
 assert.match(pickerLabel("2026-12-13T08:30","datetime-local"),/13.*12.*2026.*08:30/);
});

test("picker errors identify the violated limit without rejecting valid time",()=>{
 const max="2026-12-13T08:48",min="2026-12-13T09:00";
 assert.equal(pickerError("2026-12-13T11:43","datetime-local",undefined,max,{max:"Datum a čas nesmí být v budoucnosti."}),"Datum a čas nesmí být v budoucnosti.");
 assert.equal(pickerError(max,"datetime-local",undefined,max),"");
 assert.equal(pickerError("2026-12-12T23:59","datetime-local",undefined,max),"");
 assert.equal(pickerError("2026-12-13T08:59","datetime-local",min,undefined,{min:"Začátek musí být v budoucnosti."}),"Začátek musí být v budoucnosti.");
 assert.match(pickerError("2026-12-13T09:00","datetime-local",undefined,max),/Nejzazší termín:.*08:48/);
 assert.equal(pickerError("25:00","time"),"Neplatný čas.");
});
