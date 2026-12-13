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
 assert.match(page,/Pracovní návrh/);
 assert.match(page,/uoou\.gov\.cz/);
});
