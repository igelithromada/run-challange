const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('privacy notice is public and linked before account creation and in both account screens',()=>{
 const page=read('app/privacy/page.tsx');
 assert.ok(!page.includes('requireUser')&&!page.includes('auth.currentUser'));
 for(const path of ['app/login/page.tsx','app/profile/page.tsx','app/about/page.tsx'])assert.match(read(path),/<PrivacyLink/);
 assert.match(read('app/components/PrivacyLink.tsx'),/legalHref\("privacy"/);
 assert.match(page,/PRIVACY_CONTACT_EMAIL/);
 assert.match(page,/Verze informací/);
 assert.match(page,/uoou\.gov\.cz/);
});

test('public legal pages share the operator-approved email',()=>{
 const contact=read('app/lib/privacyContact.ts');
 assert.match(contact,/info@dolnilhotavpohybu\.cz/);
 for(const path of ['app/privacy/page.tsx','app/terms/page.tsx']){const source=read(path);assert.match(source,/privacyContact/);assert.match(source,/mailto:/);}
});

test('concise privacy notice preserves photo visibility, location sharing, retention limits and transfer uncertainty',()=>{const p=read('app/privacy/page.tsx');assert.match(p,/Sdílené fotografie mohou být dostupné i bez přihlášení/);assert.match(p,/předáváme potřebnou polohu poskytovatelům těchto služeb/);assert.match(p,/údaje zůstat v historii/);assert.match(p,/Doba uchování závisí na účelu zpracování a právních povinnostech/);assert.match(p,/Pro ostatní služby nemáme potvrzený rozsah záruk/);assert.match(p,/Vercel/);assert.match(p,/Cloudinary/);assert.match(p,/Google\/Firebase/);});

test('contact link uses a short natural label',()=>{const p=read('app/privacy/page.tsx');assert.match(p,/href="\/about#feedback-title">Napsat správci aplikace</);assert.doesNotMatch(p,/Napsat správci[^<]*\(po přihlášení\)/);});

test('legal links return to their source and share a single navigation group',()=>{
 const ts=require('typescript');
 const source=read('app/lib/legalNavigation.ts');
 const mod={exports:{}};
 new Function('module','exports',ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS}}).outputText)(mod,mod.exports);
 const {legalHref,legalReturn}=mod.exports;
 for(const from of ['profile','about','login']){
  assert.equal(legalHref('privacy',from),'/privacy?from='+from);
  assert.equal(legalHref('terms',from),'/terms?from='+from);
  assert.equal(legalReturn(from).href,'/'+from);
 }
 for(const invalid of [null,'','https://other.example','//other.example','__proto__','constructor'])assert.equal(legalReturn(invalid).href,'/');
 for(const [path,from] of [['app/profile/page.tsx','profile'],['app/about/page.tsx','about']]){
  const p=read(path);
  assert.ok(p.includes('className="tile legal-links-group"'));
  assert.ok(p.includes('<PrivacyLink from="'+from+'"/>'));
  assert.ok(p.includes('<TermsLink from="'+from+'"/>'));
 }
 for(const path of ['app/privacy/page.tsx','app/terms/page.tsx'])assert.match(read(path),/<LegalBackButton\/>/);
 assert.match(read('app/components/LegalNavigation.tsx'),/<BackButton href=/);
});

test('Android privacy explains active locked-screen GPS and public deletion request',()=>{const p=read('app/privacy/page.tsx'),d=read('app/delete-account/page.tsx');assert.match(p,/při zamčeném displeji/);assert.match(p,/href="\/delete-account"/);assert.match(d,/Bez přihlášení/);assert.match(d,/mailto:/);assert.match(d,/PRIVACY_CONTACT_EMAIL/);assert.doesNotMatch(d,/auth\.currentUser|requireUser/);});
