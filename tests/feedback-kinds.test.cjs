const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const ts=require('typescript');
require.extensions['.ts']=(module,filename)=>module._compile(ts.transpileModule(fs.readFileSync(filename,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText,filename);
const {FEEDBACK_KINDS,isFeedbackKind,feedbackMessage}=require('../app/lib/feedbackKinds.ts');
test('all four feedback kinds share unique labels and retain old identifiers',()=>{
 assert.deepEqual(FEEDBACK_KINDS.map(k=>k.value),['bug','idea','praise','contact']);
 for(const kind of FEEDBACK_KINDS){assert.ok(isFeedbackKind(kind.value));assert.ok(kind.label&&kind.adminLabel&&kind.placeholder);}
 for(const bad of ['',null,undefined,'rating','__proto__',{}])assert.equal(isFeedbackKind(bad),false);
});
test('feedback messages retain the existing non-empty 500 character validation',()=>{
 assert.equal(feedbackMessage('  Děkuji  '),'Děkuji');
 assert.equal(feedbackMessage('a'.repeat(500)).length,500);
 for(const bad of [' ','a'.repeat(501),null,123])assert.equal(feedbackMessage(bad),null);
});

test('contact uses the single feedback form without a duplicate contact section',()=>{
 const page=fs.readFileSync('app/about/page.tsx','utf8');
 assert.equal(FEEDBACK_KINDS.filter(k=>k.value==='contact').length,1);
 assert.match(page,/FEEDBACK_KINDS\.map/);
 assert.match(page,/kind==="contact"&&/);
 assert.doesNotMatch(page,/className="about-contact"|Kontakt na autora/);
});
