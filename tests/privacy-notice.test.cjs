const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('privacy notice is public and linked before account creation and in both account screens',()=>{
 const page=read('app/privacy/page.tsx');
 assert.ok(!page.includes('requireUser')&&!page.includes('auth.currentUser'));
 for(const path of ['app/login/page.tsx','app/profile/page.tsx','app/about/page.tsx'])assert.match(read(path),/<PrivacyLink/);
 assert.match(read('app/components/PrivacyLink.tsx'),/href="\/privacy"/);
 assert.match(page,/PRIVACY_CONTACT_EMAIL/);
 assert.match(page,/Verze informací/);
 assert.match(page,/uoou\.gov\.cz/);
});

test('public legal pages share the operator-approved email',()=>{
 const contact=read('app/lib/privacyContact.ts');
 assert.match(contact,/pesakradek@seznam\.cz/);
 for(const path of ['app/privacy/page.tsx','app/terms/page.tsx']){const source=read(path);assert.match(source,/privacyContact/);assert.match(source,/mailto:/);}
});

test('draft discloses direct photo links and distinguishes GPS measurement from location services',()=>{const p=read('app/privacy/page.tsx');assert.match(p,/přímý odkaz může fungovat i bez přihlášení/);assert.match(p,/nikoli celý průběh měřené trasy/);assert.match(p,/nezaručuje jeho fyzické odstranění/);});
