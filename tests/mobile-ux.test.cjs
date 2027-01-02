const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm'), Module = require('node:module'), ts = require('typescript');
function load(file, dependencies = {}, globals = {}) {
  const filename = path.resolve(file), module = { exports: {} }, requireFile = Module.createRequire(filename);
  const code = ts.transpileModule(fs.readFileSync(filename, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  vm.runInNewContext(code, { module, exports: module.exports, require: name => {if(dependencies[name])return dependencies[name];if(name.startsWith("."))for(const ext of [".ts",".tsx"]){const target=path.resolve(path.dirname(filename),name+ext);if(fs.existsSync(target))return load(target,dependencies,globals);}return requireFile(name);}, console, Date, Intl, URL, File, Blob, Uint8Array, process:{env:{}}, ...globals }, { filename });
  return module.exports;
}
const text = node => typeof node === 'string' ? node : typeof node === 'number' ? String(node) : Array.isArray(node) ? node.map(text).join('') : node?.props ? text(node.props.children) : '';
function button(node, label) { if (!node) return; if (Array.isArray(node)) { for (const child of node) { const found = button(child, label); if (found) return found; } return; } if (node.type === 'button' && text(node).includes(label)) return node; return button(node.props?.children, label); }

test('a 10 MB photo is resized before upload and decoded resources are released', async () => {
  let closed=0,canvas,encodings=0;const draws=[],qualities=[];
  const limits=load('app/lib/photoLimits.ts').PHOTO_LIMITS.activity;
  assert.deepEqual({...limits},{edge:1600,bytes:600000,targetBytes:300000});
  const api=load('app/lib/preparePhoto.ts',{}, {HTMLImageElement:class{},createImageBitmap:async()=>({width:4000,height:3000,close(){closed++;}}),
    document:{createElement:()=>canvas={getContext:()=>({fillRect(){},drawImage(_source,x,y,w,h){draws.push([w,h]);}}),toBlob:(fn,type,quality)=>{qualities.push(quality);assert.equal(type,'image/jpeg');fn(new Blob([new Uint8Array([500000,420000,355000,260000][encodings++])],{type}));}}}});
  const result=await api.preparePhoto(new File([new Uint8Array(10*1024*1024)],'camera.jpg',{type:'image/jpeg'}));
  assert.equal(result.size,260000);assert.equal(result.type,'image/jpeg');assert.equal(closed,1);
  assert.deepEqual(draws,[[1600,1200],[1280,960]],'reduce quality before reducing dimensions');
  assert.deepEqual(qualities,[.80,.74,.68,.68]);assert.equal(canvas.width,1280);assert.equal(canvas.height,960);
});
test('photo resizing keeps small pictures and portrait aspect ratios',()=>{
  const api=load('app/lib/preparePhoto.ts');
  assert.deepEqual({...api.fitPhotoDimensions(3000,4000)},{width:1200,height:1600});
  assert.deepEqual({...api.fitPhotoDimensions(400,300)},{width:400,height:300});
  assert.throws(()=>api.fitPhotoDimensions(0,1));
});
test('activity photo falls back below hard byte limit or rejects and closes bitmap',async()=>{
  for(const size of [500000,600001]){
    let closed=0,encodings=0;
    const api=load('app/lib/preparePhoto.ts',{}, {HTMLImageElement:class{},createImageBitmap:async()=>({width:4000,height:3000,close(){closed++;}}),document:{createElement:()=>({getContext:()=>({fillRect(){},drawImage(){}}),toBlob:fn=>{encodings++;fn(new Blob([new Uint8Array(size)],{type:'image/jpeg'}));}})}});
    const task=api.preparePhoto(new File(['camera'],'camera.jpg',{type:'image/jpeg'}));
    if(size>600000)await assert.rejects(task,/Fotografii se nepodařilo připravit/);else assert.equal((await task).size,size);
    assert.equal(encodings,6);assert.equal(closed,1);
  }
});

test('GPS and screen wake lock recover from unavailable services, hiding and intentional pause', async()=>{
  const {createWebGps}=require('./helpers/web-gps.cjs');
  const gps=createWebGps({initialEnabled:false});
  try{
    gps.render();await gps.flush();gps.emitError(2);assert.equal(gps.status().status,'Poloha nedostupná');assert.equal(gps.activeWatches,0);
    gps.setEnabled(true);gps.advance(6000);await gps.tick(2000);gps.emitFix(1000);assert.equal(gps.status().status,'GPS připravena');
    gps.setEnabled(false);gps.emitError(2);assert.equal(gps.status().status,'Poloha nedostupná');assert.equal(gps.status().accuracy,null);
    gps.setPermission('denied');gps.advance(2000);await gps.tick(2000);assert.equal(gps.status().status,'Poloha není povolená');
    gps.setPermission('granted');gps.setEnabled(true);gps.focus();await gps.flush();gps.emitFix(1000);assert.equal(gps.status().status,'GPS připravena');
    gps.rejectWakeLock(true);gps.click('Spustit běh');gps.render();assert.equal(gps.requests,1,'request screen lock before first fix');
    gps.acquire();await gps.flush();assert.match(gps.text(),/Udržování displeje se nezapnulo/);
    gps.rejectWakeLock(false);await gps.tick(10000);assert.match(gps.text(),/Displej zůstává zapnutý/);
    await gps.locks.at(-1).release();await gps.tick(10000);assert.match(gps.text(),/Displej zůstává zapnutý/);
    const beforeWatchdog=gps.locationRequests;await gps.tick(2500);assert.equal(gps.locationRequests,beforeWatchdog,'fresh watch avoids redundant location requests');
    gps.setEnabled(false);gps.advance(10000);await gps.tick(2500);assert.equal(gps.status().status,'Poloha nedostupná');
    gps.setEnabled(true);gps.advance(5000);const beforeRecovery=gps.watchCount;await gps.tick(2500);gps.acquire();assert.equal(gps.watchCount,beforeRecovery+1);
    gps.visibility('hidden');assert.equal(gps.locks.at(-1).released,true);gps.advance(11000);const beforeReturn=gps.watchCount;gps.visibility('visible');await gps.flush();assert.equal(gps.watchCount,beforeReturn+1);assert.match(gps.text(),/Část trasy/);assert.match(gps.text(),/Displej zůstává zapnutý/);
    const oldWatch=gps.lastWatch;gps.click('Pozastavit');gps.render();assert.equal(gps.activeWatches,0);
    oldWatch.no({code:2});oldWatch.yes(gps.position); // Ignore queued callbacks from the cancelled watch.
    const pausedRequests=gps.locationRequests,beforePause=gps.requests;await gps.tick(2500);await gps.tick(10000);
    assert.equal(gps.locationRequests,pausedRequests);assert.equal(gps.requests,beforePause);assert.equal(gps.locks.at(-1).released,true);assert.equal(gps.status().status,'Pozastaveno');
    gps.click('Pokračovat');gps.acquire();await gps.flush();assert.match(gps.text(),/Displej zůstává zapnutý/);
    await gps.click('Ukončit');assert.equal(gps.locks.at(-1).released,true);assert.equal(gps.status().status,'Měření dokončeno');
  }finally{gps.dispose();}
});

test('the header hides the notification bell when there are no notifications', () => {
  const React = require('react');
  const { renderToStaticMarkup } = require('react-dom/server');
  const Navbar = load('app/components/Navbar.tsx', { 'next/navigation': { useRouter: () => ({ push() {} }) }, '../lib/firebase': { auth: { currentUser: null } }, '../lib/notifications/target': { notificationTarget() {} }, '../lib/imageUrl': { cloudinaryImageUrl: value => value } }).default;
  const html = renderToStaticMarkup(React.createElement(Navbar, { onMenuClick() {} }));
  assert.doesNotMatch(html, /aria-label="Upozornění/);
  assert.match(html, /aria-label="Otevřít navigaci"/);
  assert.doesNotMatch(html, /notification-wrap/, 'removes the fourth header track when there are no notifications');
});

test('team and challenge covers use a smaller bounding box and byte budget than activity photos', async () => {
  let canvas, encodings = 0;
  const api = load('app/lib/preparePhoto.ts', {}, {
    HTMLImageElement: class {}, createImageBitmap: async () => ({ width: 1200, height: 1600, close() {} }),
    document: { createElement: () => canvas = { getContext: () => ({ fillRect() {}, drawImage() {} }),
      toBlob: fn => fn(new Blob([new Uint8Array(++encodings === 1 ? 400000 : 220000)], { type: 'image/jpeg' })) } },
  });
  const file = await api.preparePhoto(new File([new Uint8Array(500000)], 'cover.png', { type: 'image/png' }), 'cover');
  assert.equal(canvas.width, 720); assert.equal(canvas.height, 960);
  assert.equal(file.size, 220000); assert.equal(encodings, 2);
});
