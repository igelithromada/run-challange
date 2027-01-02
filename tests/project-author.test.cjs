const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('the public landing credits the author only in the footer and shares the credit with About',()=>{
 const landing=read('app/page.tsx'),about=read('app/about/page.tsx'),component=read('app/components/ProjectAuthor.tsx');
 assert.equal(landing.split('<ProjectAuthor/>').length,2);
 assert.ok(landing.indexOf('</main>')<landing.indexOf('<ProjectAuthor/>'));
 assert.match(landing,/<footer[^>]*>\s*<p className="landing-footer-note">[^<]*<\/p>\s*<ProjectAuthor\/>[\s\S]*Podmínky používání/);
 assert.doesNotMatch(landing,/©|Vytvořil Radek Pešák/);
 assert.match(about,/<ProjectAuthor operator\/>/);
 assert.match(component,/Radek Pešák/);
 assert.match(component,/Zakladatel, autor a provozovatel projektu/);
 assert.match(component,/Zakladatel a autor projektu/);
});
test('the approved signature is a compact vector with transparent background and contrasting neutral colors',()=>{
 const svg=read('public/project-author-signature.svg'),css=read('app/project-author.css');
 assert.match(svg,/viewBox="0 0 1211 455"/);assert.match(svg,/<path d="M /);assert.doesNotMatch(svg,/<image|<script|<rect|base64,/);
 assert.match(css,/mask:url\("\/project-author-signature\.svg"\)/);
 assert.match(css,/--project-credit-ink:#d9dde0/);
 assert.match(css,/html\[data-theme="white"\] \.about-project \.project-author-signature\{background-color:#3e4145/);
 assert.match(read('app/layout.tsx'),/import "\.\/project-author\.css"/);
});
test('the project partner is shown beneath the founder using a genuine monochrome SVG',()=>{
 const landing=read('app/page.tsx'),partner=read('app/components/ProjectPartner.tsx'),css=read('app/project-author.css'),svg=read('public/project-partner-skk.svg');
 assert.match(landing,/<footer[^>]*>\s*<p className="landing-footer-note">[^<]*<\/p>\s*<ProjectAuthor\/>\s*<ProjectPartner\/>\s*<nav/);
 assert.equal(landing.split('<ProjectPartner/>').length,2);
 assert.match(partner,/<strong>SKK Lhoťáček<\/strong>/);
 assert.match(partner,/<small>Partner projektu<\/small>/);
 assert.match(svg,/viewBox="0 0 1536 1536"/);
 assert.match(svg,/<path fill="currentColor" fill-opacity="0.90" fill-rule="evenodd" d="/);
 assert.match(svg,/color="#D9DDE0"/);
 assert.doesNotMatch(svg,/<image|<script|<rect|base64,/);
 assert.match(css,/mask:url\("\/project-partner-skk\.svg"\)/);
 assert.match(css,/\.project-author,\.project-partner\{grid-template-columns:/);
});
test('the partner logo has a truly circular outline and exactly the signature height at every grid width',()=>{
 const css=read('app/project-author.css'),svg=read('public/project-partner-skk.svg');
 assert.match(svg,/<circle cx="768" cy="768" r="746" fill="none" stroke="currentColor" stroke-width="20"\/>/);
 assert.match(css,/\.project-partner-logo\{[\s\S]*?width:37\.5723%;aspect-ratio:1;justify-self:center;border-radius:50%/);
 assert.ok(Math.abs(0.375723-455/1211)<0.000001);
});

test('both credits use one neutral color, with optical correction on the heavier partner artwork',()=>{
 const css=read('app/project-author.css'),svg=read('public/project-partner-skk.svg');
 assert.equal((css.match(/background-color:var\(--project-credit-ink\)/g)||[]).length,2);
 assert.match(svg,/color="#D9DDE0"/);
 assert.match(svg,/fill-opacity="0.90"/);
});
test('terms and About describe the same community partner without changing the operator or current funding',()=>{
 const story=read('app/lib/projectStory.ts'),terms=read('app/terms/page.tsx'),about=read('app/about/page.tsx'),versions=read('app/lib/legalVersions.ts'),privacy=read('app/privacy/page.tsx');
 assert.match(story,/PROJECT_PARTNER_DESCRIPTION = "Partnerem projektu je SKK Lhoťáček, který podporuje jeho rozvoj a šíření mezi obyvateli obce\."/);
 assert.match(terms,/provozovaný Radkem Pešákem[\s\S]*\{PROJECT_PARTNER_DESCRIPTION\}/);
 assert.match(story,/PROJECT_FUNDING_DESCRIPTION = "Aplikace vzniká ve volném čase z iniciativy autora\. Vývoj, provoz, údržba a další vylepšování jsou hrazeny ze soukromých prostředků autora\. Pro uživatele je aplikace zdarma\."/);
 assert.match(story,/PROJECT_FUNDING_AND_PARTNER = `\$\{PROJECT_FUNDING_DESCRIPTION\} \$\{PROJECT_PARTNER_DESCRIPTION\}`/);
 assert.match(about,/title:"Vznik a financování",text:PROJECT_FUNDING_AND_PARTNER/);
 assert.match(read('app/page.tsx'),/<p className="landing-footer-note">\{PROJECT_FUNDING_AND_PARTNER\}<\/p>/);
 assert.doesNotMatch(versions,/TERMS_VERSION="2026-12-30-v3"/);
 assert.match(privacy,/Radek Pešák, provozovatel projektu/);
});
