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
  let closed = 0, canvas;
  const api = load('app/lib/preparePhoto.ts', {}, { HTMLImageElement: class {}, createImageBitmap: async () => ({ width: 4000, height: 3000, close() { closed++; } }),
    document: { createElement: () => canvas = { getContext: () => ({ fillRect() {}, drawImage() {} }), toBlob: fn => fn(new Blob([new Uint8Array(500000)], { type: 'image/jpeg' })) } } });
  const result = await api.preparePhoto(new File([new Uint8Array(10 * 1024 * 1024)], 'camera.jpg', { type: 'image/jpeg' }));
  assert.equal(result.size, 500000); assert.equal(result.type, 'image/jpeg');
  assert.equal(canvas.width, 1920); assert.equal(canvas.height, 1440); assert.equal(closed, 1);
});
test('photo resizing keeps small pictures and portrait aspect ratios', () => {
  const api = load('app/lib/preparePhoto.ts');
  assert.deepEqual({ ...api.fitPhotoDimensions(3000, 4000) }, { width: 1440, height: 1920 });
  assert.deepEqual({ ...api.fitPhotoDimensions(400, 300) }, { width: 400, height: 300 });
  assert.throws(() => api.fitPhotoDimensions(0, 1));
});

test('GPS and screen wake lock recover from unavailable services, hiding and intentional pause', async () => {
  let hook = 0, now = 1000000, enabled = false, watcher, watches = 0, nextTimer = 0;
  const slots = [], effects = [], timers = new Map(), visibilityListeners = new Set(), locks = [];
  const windowListeners=new Map();let permissionState="granted";
  let requests = 0, locationRequests = 0, rejectWakeLock = true;
  const document = { visibilityState:'visible', get hidden(){return this.visibilityState==='hidden';}, addEventListener(name,fn){if(name==='visibilitychange') visibilityListeners.add(fn);},
    removeEventListener(name,fn){if(name==='visibilitychange') visibilityListeners.delete(fn);} };
  const changeVisibility = value => {
    document.visibilityState = value;
    visibilityListeners.forEach(fn=>fn());
  };
  const wakeLock = { async request(type) {
    requests++;
    assert.equal(type,'screen');
    if (rejectWakeLock) throw new Error('Úsporný režim');
    let onRelease;
    const lock = {released:false, addEventListener(name,fn){if(name==='release') onRelease=fn;},
      async release(){this.released=true; onRelease?.();} };
    locks.push(lock);
    return lock;
  }};
  const flush = () => new Promise(resolve => setImmediate(resolve));
  const hooks = { useState: initial => { const i = hook++; if (!(i in slots)) slots[i] = typeof initial === 'function' ? initial() : initial; return [slots[i], value => slots[i] = typeof value === 'function' ? value(slots[i]) : value]; },
    useRef: value => { const i = hook++; return slots[i] || (slots[i] = { current: value }); },
    useEffect: (fn, deps) => { const i = hook++; const previous = slots[i]; if (!previous || deps.some((v, n) => v !== previous.deps[n])) { effects.push(() => { previous?.cleanup?.(); slots[i] = { deps, cleanup: fn() }; }); } } };
  class Clock extends Date { static now() { return now; } }
  const position = () => ({ coords: { latitude: 49, longitude: 18, accuracy: 5 }, timestamp: now });
  const Component = load('app/components/ActivityRecorder.tsx', { react: hooks, './InstallPwaPrompt': () => null, './AppConfirmation':{requestConfirmation:async()=>true} }, {
    Date: Clock, document,
    window: { setInterval: (fn, ms) => { const id = ++nextTimer; timers.set(id, { fn, ms }); return id; }, clearInterval: id => timers.delete(id), addEventListener(name,fn){if(!windowListeners.has(name))windowListeners.set(name,new Set());windowListeners.get(name).add(fn);}, removeEventListener(name,fn){windowListeners.get(name)?.delete(fn);} },
    navigator: { wakeLock, permissions: { query: async () => ({ state: permissionState }) }, geolocation: {
      getCurrentPosition: (yes, no, options) => {assert.equal(options.maximumAge,0);locationRequests++;return enabled ? yes(position()) : no({ code: 2 });},
      watchPosition: (yes, no) => { watcher = { yes, no }; return ++watches; }, clearWatch() {},
    } },
  }).WebActivityRecorder;
  function render() { hook = 0; const tree = Component({ type: 'běh' }); effects.splice(0).forEach(fn => fn()); return tree; }
  const tick = async ms => { const timer = [...timers.values()].find(t => t.ms === ms); assert.ok(timer, `timer ${ms}`); timer.fn(); await new Promise(resolve => setImmediate(resolve)); };
  render(); await new Promise(resolve => setImmediate(resolve));
  assert.match(text(render()), /Poloha nedostupná/);
  enabled = true; await tick(2000); assert.match(text(render()), /Připraveno/);
  enabled=false; await tick(2000); assert.match(text(render()), /Poloha nedostupná/); assert.doesNotMatch(text(render()), /Přesnost GPS/);
  enabled=true; windowListeners.get("focus").forEach(fn=>fn()); await flush(); assert.match(text(render()), /Připraveno/);
  permissionState="prompt"; await tick(2000); assert.match(text(render()), /Poloha neověřena/); assert.doesNotMatch(text(render()), /Připraveno/);
  permissionState="granted"; button(render(),"Ověřit polohu").props.onClick(); await flush(); assert.match(text(render()), /Připraveno/);
  button(render(), 'Spustit').props.onClick();
  assert.equal(requests, 1, 'requests the screen lock before the first GPS fix');
  watcher.yes(position());
  await flush();
  assert.match(text(render()), /Udržování displeje se nezapnulo/);
  rejectWakeLock = false;
  await tick(10000);
  assert.match(text(render()), /Displej zůstává zapnutý/);
  await locks.at(-1).release();
  await tick(10000);
  assert.match(text(render()), /Displej zůstává zapnutý/);
  assert.match(text(render()), /GPS aktivní/);
  const beforeWatchdog = locationRequests; await tick(2500); assert.equal(locationRequests,beforeWatchdog,'fresh GPS watch does not trigger a redundant request');
  enabled = false; now += 10000; await tick(2500); assert.match(text(render()), /Poloha nedostupná/);
  enabled = true; now += 5000; await tick(2500);
  assert.match(text(render()), /GPS aktivní/); assert.equal(watches, 2, 'restarts the watch after recovery');
  changeVisibility('hidden');
  assert.equal(locks.at(-1).released,true);
  now += 11000;
  changeVisibility('visible');
  await flush();
  assert.equal(watches,3,'restarts stalled GPS after prolonged hiding');
  assert.match(text(render()), /Část trasy/);
  assert.match(text(render()), /Displej zůstává zapnutý/);
  const beforePause = requests;
  button(render(), 'Pozastavit').props.onClick(); render(); const pausedRequests=locationRequests; await tick(2500); await tick(10000); assert.equal(locationRequests,pausedRequests,'intentional pause does not request GPS fixes');
  assert.equal(locks.at(-1).released,true);
  assert.equal(requests,beforePause);
  assert.match(text(render()), /Pozastaveno/, 'an intentional pause is preserved');
  button(render(), 'Pokračovat').props.onClick();
  await flush();
  assert.match(text(render()), /Displej zůstává zapnutý/);
  await button(render(), 'Ukončit').props.onClick();
  assert.equal(locks.at(-1).released,true);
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
