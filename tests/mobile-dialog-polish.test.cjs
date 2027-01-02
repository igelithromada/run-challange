const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const React=require('react');
const {renderToStaticMarkup}=require('react-dom/server');
const ts=require('typescript');
const path=require('node:path');
const Module=require('node:module');
const read=p=>fs.readFileSync(p,'utf8');
function load(file,overrides={}){
 const full=path.resolve(file),m={exports:{}},req=Module.createRequire(full);
 const code=ts.transpileModule(read(full),{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 new Function('module','exports','require',code)(m,m.exports,n=>{if(n in overrides)return overrides[n];if(n.startsWith('.'))for(const ext of ['.ts','.tsx']){const p=path.resolve(path.dirname(full),n+ext);if(fs.existsSync(p))return load(p,overrides);}return req(n);});return m.exports;
}
test('Android remains public, uses the navbar and is linked from the project page',()=>{
 const android=read('app/android/page.tsx'),about=read('app/about/page.tsx');
 assert.match(android,/<Navbar title="Aplikace pro Android"/);assert.match(android,/signedIn\?"\/app":"\/"/);
 assert.match(android,/Stáhnout APK/);assert.match(android,/android-install-steps/);assert.doesNotMatch(android,/<RouteLogo|Nejnovější verze|Na této stránce je vždy/);
 assert.match(about,/href="\/android" className="tile about-android-link"/);
 assert.match(read('app/page.tsx'),/href="\/android"/);assert.doesNotMatch(read('app/lib/navigation.ts'),/route: "\/android"/);
 assert.equal(load('app/lib/entryNavigation.ts').isPublicPath('/android'),true);
});
test('public and internal project descriptions share the same two texts',()=>{
 for(const name of ['app/page.tsx','app/about/page.tsx']){const source=read(name);for(const token of ['PROJECT_PURPOSE','PROJECT_IDEA','Proč projekt vznikl','Myšlenka projektu'])assert.ok(source.includes(token),name+': '+token);}
 assert.doesNotMatch(read('app/teams/page.tsx'),/TeamRules|Jak fungují týmy/);
});
test('entry form panel defaults to a modal, embedded activity and preview explicitly opt out',()=>{
 const OverlayDialog=({label,children})=>React.createElement('dialog',{'aria-label':label},children);
 const Panel=load('app/components/EntryFormPanel.tsx',{'./OverlayDialog':{__esModule:true,default:OverlayDialog},'./AppToast':{APP_TOAST_EVENT:'test-toast'}}).default;
 const props={title:'Upravit aktivitu',onClose(){},children:React.createElement('input',{defaultValue:'5'})};
 assert.match(renderToStaticMarkup(React.createElement(Panel,props)),/<dialog aria-label="Upravit aktivitu">/);
 assert.doesNotMatch(renderToStaticMarkup(React.createElement(Panel,{...props,inline:true})),/<dialog/);
 for(const name of ['app/components/RunForm.tsx','app/components/LandingAppPreview.tsx'])assert.match(read(name),/<EntryFormPanel inline /);
 const myruns=read('app/myruns/page.tsx');assert.match(myruns,/<Fragment key=\{run.id\}>\s*<ActivityCard[^>]+(?:>|\/>)[\s\S]*?\{editingId === run.id && <EntryFormPanel/);
 for(const name of ['app/teams/page.tsx','app/teams/[id]/page.tsx','app/challenges/page.tsx','app/challenges/[id]/page.tsx','app/challenges/events/[id]/page.tsx','app/routes/page.tsx']){assert.match(read(name),/<EntryFormPanel title=/,name);assert.doesNotMatch(read(name),/<EntryFormPanel inline/,name);}
 const common=read('app/components/OverlayDialog.tsx');assert.match(common,/event.target!==event.currentTarget/);assert.match(common,/dismiss&&dismissOnBackdrop/);
});
test('calendar centers on the visual viewport with safe margins and fixed actions outside scrollable body',()=>{
 const css=read('app/appearance.css'),picker=read('app/components/DateTimeField.tsx');
 assert.match(css,/--picker-bottom-gap:max\(28px,calc\(env\(safe-area-inset-bottom\) \+ 12px\)\)/);assert.match(css,/top:calc\(var\(--overlay-top,0px\) \+ \(var\(--picker-viewport\)/);
 assert.doesNotMatch(css,/dialog\.app-date-time-dialog\s*\{inset:auto 0 0/);
 assert.match(css,/\.picker-body \{[^}]*overflow-y:auto/);assert.match(css,/\.picker-heading,\.app-date-time-dialog \.picker-actions \{flex:none/);
 assert.match(picker,/<div className="picker-body">[\s\S]+?<\/div>\s*<div className="picker-actions">/);
});
test('active comments use high contrast semantic colors, independent of the current teal theme',()=>{
 const css=read('app/appearance.css');assert.match(css,/--social-comment-ink:#133958;\s*--social-comment-bg:#b9dcf4/);assert.match(css,/--social-comment-ink:#fff;\s*--social-comment-bg:#225e8a/);assert.match(css,/\.activity-social-button\.has-comments \{[\s\S]*?--social-state-bg:var\(--social-comment-bg\)/);
});
test('the floating form header is not clipped by the legacy rounded inner panel',()=>{
 const legacy=read('app/styles.css'),css=read('app/activity-track.css');
 assert.match(legacy,/\.run-form-panel\s*\{[^}]*border-radius:var\(--card-radius\)\s*!important/);
 for(const selector of [
   'html body .container .run-form-shell dialog.activity-entry-dialog .run-form-panel',
   'html body .container dialog.entry-form-dialog .entry-form-panel'
 ]){
   const start=css.indexOf(selector+'{')>=0?css.indexOf(selector+'{'):css.indexOf(selector+' {');
   assert.ok(start>=0,selector);
   const rule=css.slice(start,css.indexOf('}',start)+1);
   assert.match(rule,/border-radius:0!important/);
 }
 assert.match(css,/dialog\.entry-form-dialog \.entry-form-panel \{[^}]*overflow:visible!important/);
 assert.match(css,/dialog\.entry-form-dialog \.run-form-heading \{[^}]*padding:4px 4px \.45rem/);
 assert.match(css,/dialog\.entry-form-dialog \.entry-form-fields \{[^}]*overflow-y:auto/);
});
