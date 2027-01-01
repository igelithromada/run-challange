const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const postcss = require('postcss');

const read = path => fs.readFileSync(path, 'utf8');
const compile = path => ts.transpileModule(read(path), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022, esModuleInterop: true },
}).outputText;
for (const ext of ['.ts', '.tsx']) require.extensions[ext] = (module, filename) => module._compile(compile(filename), filename);
const { RUN_POINTS, RUN_POINT_FIELDS } = require('../app/lib/runningPointsConfig');

function loadSettings(rules = RUN_POINTS) {
  const path = 'app/components/AdminRunningPointsSettings.tsx';
  const realRequire = createRequire(require('node:path').resolve(path));
  const module = { exports: {} };
  const mocks = {
    '../lib/firebase': { auth: {} },
    '../lib/useRunningPointsRules': { useRunningPointsRules: () => ({ rules }), applyRunningPointsRules() {}, refreshRunningPointsRules() {} },
    './RunningPointsRules': () => null,
  };
  new Function('module', 'exports', 'require', compile(path))(module, module.exports, specifier => specifier in mocks ? mocks[specifier] : realRequire(specifier));
  return module.exports;
}
const formFor = rules => {
  const form = new FormData();
  for (const { key } of RUN_POINT_FIELDS) form.set(key, String(rules[key]));
  rules.weeklyBonuses.slice(1).forEach((value,i) => form.set('day-'+(i+1), String(value)));
  rules.activeTypes.forEach(type => form.append('activeTypes', type));
  return form;
};
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props)).replace(/\u00a0/g, ' ');

test('admin scoring explanations and examples follow the actual formulas and draft values', () => {
  const { default: Settings, PointsExample, readRunningPointsForm } = loadSettings();
  const markup = render(Settings, {});
  for (const { key, hint } of RUN_POINT_FIELDS) {
    assert.ok(markup.includes('name="'+key+'"'), key);
    assert.ok(markup.includes(hint), key);
  }
  assert.match(markup, /75 % bodů/);
  assert.match(markup, /Dny nemusí následovat po sobě/);
  assert.match(markup, /1 bod za 5 kliků nebo 10 dřepů/);
  assert.match(markup, /5 km: běh <b>27 bodů<\/b>, chůze <b>20 bodů/);
  assert.match(markup, /10 km: běh <b>58 bodů<\/b>, chůze <b>44 bodů/);
  assert.match(markup, /Po 30 dnech: <b>900 bodů/);
  assert.match(markup, /Po 60 dnech: <b>810 bodů/);
  assert.match(markup, /Úroveň 3: <b>300 bodů/);
  const form = formFor({...RUN_POINTS, perKm:8, distanceBonusCapKm:0, inactivityDays:14, inactivityPercent:20, levelFactor:80});
  const edited = readRunningPointsForm(form);
  assert.equal(edited.perKm, 8);
  assert.equal(edited.distanceBonusCapKm, 0);
  assert.match(render(PointsExample,{group:'distance', rules:edited}), /5 km: běh <b>40 bodů<\/b>, chůze <b>30 bodů/);
  assert.match(render(PointsExample,{group:'inactivity', rules:edited}), /Po 28 dnech: <b>640 bodů/);
  assert.match(render(PointsExample,{group:'levels', rules:edited}), /Úroveň 3: <b>480 bodů/);
  form.set('inactivityPercent','0');
  assert.match(render(PointsExample,{group:'inactivity', rules:readRunningPointsForm(form)}), /1 000 bodů/);
  form.set('perKm','');
  assert.equal(readRunningPointsForm(form), null);
  form.set('perKm','1000');
  assert.equal(readRunningPointsForm(form), null);
});

test('semantic menu icons do not depend on active navigation, and route text is not clamped', () => {
  const css = postcss.parse(read('app/appearance.css'));
  const sidebar = read('app/components/Sidebar.tsx');
  assert.match(sidebar, /id === "weather" \? <WeatherVisual/);
  assert.doesNotMatch(sidebar, /id === "weather" && isActive/);
  let allIconColors = false;
  const colors = new Map();
  css.walkRules(rule => {
    if (rule.selector.includes('.site-sidebar-grid > .site-sidebar-item > svg') &&
        !rule.selector.includes('is-active')) allIconColors = rule.nodes.some(d => d.prop === 'color' && d.value.includes('--nav-icon-color'));
    if (rule.selector.startsWith('.site-sidebar-item:has(')) {
      const match = /lucide-([a-z-]+)/.exec(rule.selector);
      const color = rule.nodes.find(d => d.prop === '--nav-icon-color');
      if (match && color) colors.set(match[1], color.value);
    }
    if (rule.selector === '.route-compact-description') {
      assert.ok(rule.nodes.some(d => d.prop === 'white-space' && d.value === 'pre-wrap'));
      assert.ok(rule.nodes.some(d => d.prop === 'overflow-wrap' && d.value === 'anywhere'));
      assert.ok(!rule.nodes.some(d => d.prop.includes('line-clamp') || d.prop === 'overflow' && d.value === 'hidden'));
    }
  });
  assert.ok(allIconColors);
  for (const icon of ['calendar-days','list-checks','trending-up','users','target','trophy','camera','map','sliders-horizontal','info','shield-check']) assert.ok(colors.has(icon), icon);
  assert.match(read('app/components/RouteMap.tsx'), /previewDescription\}<\/p>/);
  assert.match(read('app/routes/page.tsx'), /route-compact-description">\{route.description\}<\/p>/);
});
