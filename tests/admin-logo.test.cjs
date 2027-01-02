const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const read = path => fs.readFileSync(path, 'utf8');
function load(path, mocks) {
  const { outputText } = ts.transpileModule(read(path), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  const module = { exports: {} };
  new Function('module', 'exports', 'require', outputText)(module, module.exports, specifier => specifier in mocks ? mocks[specifier] : require(specifier));
  return module.exports.default;
}

test('logo navigation belongs to admin settings, and the old location redirects', () => {
  const appearance = read('app/components/AppearanceSettings.tsx');
  const admin = read('app/admin/page.tsx');
  assert.doesNotMatch(appearance, /settings\/logo|Návrhy loga/);
  assert.match(admin, /section==="settings" && <>\s*<Link href="\/admin\/logo"[^>]*>\s*<ImageIcon[^>]*\/><strong>Logo<\/strong>/);
  assert.match(admin, /url\.searchParams\.get\("section"\) === "settings"/);
  let redirectTo;
  load('app/settings/logo/page.tsx', { 'next/navigation': { redirect: path => { redirectTo = path; } } })();
  assert.equal(redirectTo, '/admin/logo');
  assert.equal(fs.existsSync('app/settings/logo/preview.module.css'), false);
});

test('only admins see the current real logo, installation icon and email branding', () => {
  const RouteLogo = load('app/components/RouteLogo.tsx', {});
  for (const access of ['loading', 'denied', 'allowed']) {
    const Page = load('app/admin/logo/page.tsx', {
      'next/navigation': { useRouter: () => ({ push() {} }) },
      '../../components/Navbar': () => null,
      '../../components/Sidebar': () => null,
      '../../components/BackButton': ({ children, href }) => React.createElement('a', { href }, children),
      '../../components/RouteLogo': RouteLogo,
      '../../lib/useAdminGuard': () => access,
      './logo.module.css': {},
    });
    const markup = renderToStaticMarkup(React.createElement(Page));
    if (access === 'allowed') {
      assert.match(markup, /app-crest route-logo/);
      assert.match(markup, /\/lhota-launch-512\.png/);
      assert.match(markup, /\/lhota-email-logo-mono\.png/);
      assert.match(markup, /href="\/admin\?section=settings"/);
      assert.equal((markup.match(/<h2>/g)||[]).length, 3);
    } else {
      assert.doesNotMatch(markup, /route-logo|lhota-launch-512|lhota-email-logo-mono/);
    }
    assert.doesNotMatch(markup, /Cíl v Lhotě|Napříč Lhotou|Hranice obce –|Návrhy loga/);
  }
  assert.match(read('scripts/generate-crest.mjs'), /lhota-launch-512\.png[\s\S]*"launch\.png"/);
  assert.match(read('app/lib/passwordResetMail.ts'), /lhota-email-logo-mono\.png/);
  for(const file of ['lhota-launch-512.png', 'lhota-email-logo-mono.png']) assert.ok(fs.statSync('public/'+file).size > 0);
});
