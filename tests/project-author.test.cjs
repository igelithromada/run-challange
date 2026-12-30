const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const read=p=>fs.readFileSync(p,'utf8');
test('the public landing credits the author after the community story, in the footer and shares the credit with About',()=>{
 const landing=read('app/page.tsx'),about=read('app/about/page.tsx'),component=read('app/components/ProjectAuthor.tsx');
 assert.ok(landing.indexOf('PROJECT_IDEA_INTRO}</p>')<landing.indexOf('<ProjectAuthor/>'));
 assert.ok(landing.indexOf('<ProjectAuthor/>')<landing.indexOf('className="landing-showcase"'));
 assert.match(landing,/<footer[\s\S]*Vytvořil Radek Pešák[\s\S]*Podmínky používání/);
 assert.match(about,/<ProjectAuthor operator\/>/);
 assert.match(component,/Radek Pešák/);
 assert.match(component,/Zakladatel, autor a provozovatel projektu/);
 assert.match(component,/Zakladatel a autor projektu/);
});
test('the approved signature is a compact vector with transparent background and contrasting neutral colors',()=>{
 const svg=read('public/project-author-signature.svg'),css=read('app/project-author.css');
 assert.match(svg,/viewBox="0 0 1211 455"/);assert.match(svg,/<path d="M /);assert.doesNotMatch(svg,/<image|<script|<rect|base64,/);
 assert.match(css,/mask:url\("\/project-author-signature\.svg"\)/);
 assert.match(css,/background-color:#d9dde0/);
 assert.match(css,/html\[data-theme="white"\] \.about-project \.project-author-signature\{background-color:#3e4145/);
 assert.match(read('app/layout.tsx'),/import "\.\/project-author\.css"/);
});
