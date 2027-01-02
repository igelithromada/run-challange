const assert = require('node:assert/strict');
const fs = require('node:fs');
const { test } = require('node:test');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const filename=resolve('app/components/AdminInfrastructure.tsx');
const source=fs.readFileSync(filename,'utf8');

test('service directory is compact, accurate, and has safe external navigation without live data or secrets',()=>{
  const module={exports:{}},realRequire=createRequire(filename);
  const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,jsx:ts.JsxEmit.ReactJSX,esModuleInterop:true}}).outputText;
  vm.runInNewContext(js,{module,exports:module.exports,require:name=>name==='../lib/privacyContact'?{PRIVACY_CONTACT_EMAIL:'info@dolnilhotavpohybu.cz'}:realRequire(name)},{filename});
  const html=renderToStaticMarkup(React.createElement(module.exports.default));
  assert.match(html,/<details class="tile admin-disclosure admin-infrastructure">/);
  assert.doesNotMatch(html,/<details[^>]*\bopen(?:=|\s|>)/);
  for(const name of ['Vercel','GitHub','WEDOS','Firebase','Cloudinary','Google Cloud Monitoring','Seznam Email Profi','Resend','OpenStreetMap','Nominatim','Mapy.com','Open-Meteo'])assert.ok(html.includes(name),name);
  for(const id of ['dolnilhotavpohybu.cz','dolni-lhota-run','igelithromada/run-challange','info@dolnilhotavpohybu.cz','eu-west-1'])assert.ok(html.includes(id),id);
  assert.match(html,/Obnova hesla používá výhradně Resend/);
  const links=Array.from(html.matchAll(/<a\b[^>]*>/g),m=>m[0]);
  assert.ok(links.length>=12);
  for(const link of links){assert.match(link,/href="https:\/\//);assert.match(link,/target="_blank"/);assert.match(link,/rel="noopener noreferrer"/);}
  assert.doesNotMatch(source,/process\.env|fetch\(|useEffect|firebaseAdmin|NEXT_PUBLIC_|PASSWORD_RESET_RESEND_API_KEY/);
});

test('service directory renders exclusively within allowed administration services section',()=>{
  const page=fs.readFileSync('app/admin/page.tsx','utf8');
  const guard=page.indexOf('if (adminAccess !== "allowed") return');
  const entry=page.indexOf('{!selectedUser && section==="services" && <AdminInfrastructure/>}');
  assert.ok(guard>=0&&entry>guard);
  assert.equal((page.match(/<AdminInfrastructure\/>/g)||[]).length,1);
});
