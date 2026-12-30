const assert = require('node:assert/strict');
const fs = require('node:fs');
const { createRequire } = require('node:module');
const { resolve } = require('node:path');
const { test } = require('node:test');
const vm = require('node:vm');
const ts = require('typescript');

function load(path, dependencies = {}, globals = {}) {
  const filename = resolve(path);
  const module = { exports: {} };
  const realRequire = createRequire(filename);
  const source = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  }).outputText;
  vm.runInNewContext(source, {
    module, exports: module.exports, Response, Request, Buffer, console, process, URL, URLSearchParams,
    require: name => {
      if (name in dependencies) return dependencies[name];
      const candidate = resolve(filename, '..', name + '.ts');
      return name.startsWith('.') && fs.existsSync(candidate) ? load(candidate, dependencies, globals) : realRequire(name);
    },
    ...globals,
  }, { filename });
  return module.exports;
}

test('registration rechecks the current private answer and preserves account creation and welcome mail', async () => {
  let config = { code: 'old-code' };
  const attempts=[];
  let allowed=true;
  const calls = [];
  const evidence=[];
  const messages=[];
  const adminDb = { collection: () => ({ doc: () => ({ get: async () => ({ data: () => config }),collection:()=>({doc:()=>({set:async value=>evidence.push(value),delete:async()=>{}})}) }) }) };
  const adminAuth = {
    createUser: async input => { calls.push(input); return { uid: 'fixture' }; },
    createCustomToken: async () => { throw new Error('fixture signing is unavailable'); },
  };
  const deps = {
    '../../lib/accountMail': {scheduleAccountEmail:(_db,_request,...args)=>messages.push(args)},
    '../../lib/firebaseAdmin': { getAdminServices: () => ({ adminAuth, adminDb }) },
    '../../../lib/rateLimit': { consumeRateLimit: async (_db,_request,scope,limit) => { attempts.push([scope,limit]); return { allowed, retryAfterSeconds:90 }; } },
  };
  const globals={process:{env:{REGISTRATION_QUESTION_ANSWER:'1234'}}};
  const questionRoute = load('app/api/registration-code/route.ts', deps,globals);
  const register = load('app/api/register/route.ts', deps, {...globals, console: { error() {} } });
  const post = (route, body) => route.POST(new Request('http://localhost/api', { method: 'POST', body: JSON.stringify(body) }));
  const unconfigured = load('app/api/registration-code/route.ts',deps,{process:{env:{}}});
  assert.equal((await unconfigured.GET()).status,503);
  const publicQuestion = await questionRoute.GET();
  assert.equal(publicQuestion.headers.get('cache-control'),'no-store');
  assert.deepEqual(await publicQuestion.json(),{question:'Ve kterém roce získala obec svůj současný název?'});
  assert.equal((await post(questionRoute, { code: 'old-code' })).status, 400);
  assert.equal((await post(questionRoute, { answer: '1235' })).status, 403);
  const correct=await post(questionRoute,{answer:' 1234 '});
  assert.equal(correct.status,200);
  assert.deepEqual(await correct.json(),{valid:true,question:'Ve kterém roce získala obec svůj současný název?'});
  config={question:'Jak zní zkušební otázka?',answer:'Žlutý  kůň'};
  const answer='  ZLUTY kun ';
  assert.equal((await post(questionRoute,{answer})).status,200);
  assert.deepEqual(await (await questionRoute.GET()).json(),{question:config.question});
  const {TERMS_VERSION,PRIVACY_VERSION}=load('app/lib/legalVersions.ts');
  const legalAcceptance={termsAccepted:true,privacyAcknowledged:true,termsVersion:TERMS_VERSION,privacyVersion:PRIVACY_VERSION};
  const account = { email: ' Test@Example.org ', password: 'fixture password', answer: '1234',legalAcceptance };
  assert.equal((await post(register, account)).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await post(register,{...account,answer:undefined,code:'old-code'})).status,400);
  config={question:'Nedokončená otázka'};
  assert.equal((await questionRoute.GET()).status,503);
  assert.equal((await post(register,{...account,answer})).status,503);
  config={question:'Jak zní zkušební otázka?',answer:'Žlutý  kůň'};
  assert.equal((await post(register,{...account,answer,legalAcceptance:undefined})).status,400);
  assert.equal((await post(register,{...account,answer,legalAcceptance:{...legalAcceptance,termsVersion:'old'}})).status,400);
  assert.equal(messages.length,0);
  assert.equal(calls.length,0);
  const created = await post(register, { ...account, answer, signIn: 'password' });
  assert.deepEqual(await created.json(), { ok: true });
  assert.equal(calls[0].email, 'test@example.org');
  assert.equal(evidence.length,1);
  assert.equal(evidence[0].termsVersion,TERMS_VERSION);
  assert.equal(evidence[0].privacyVersion,PRIVACY_VERSION);
  assert.equal(evidence[0].privacyAcknowledged,true);
  assert.ok(Number.isFinite(evidence[0].acceptedAt));
  assert.ok(!('consent' in evidence[0]));
  const legacy = await post(register, { ...account, answer });
  assert.deepEqual(await legacy.json(), { ok: true });
  assert.deepEqual(messages,[['welcome','test@example.org','fixture'],['welcome','test@example.org','fixture']]);
  allowed=false;
  assert.equal((await post(questionRoute,{answer})).status,429);
  assert.equal((await post(register,{...account,answer})).status,429);
  assert.equal(calls.length,2);
  assert.ok(attempts.every(([scope,limit])=>scope==='registration-question'&&limit===20));
});

test('only admin can read or replace the question and answer',async()=>{
  let config={code:'legacy'};
  let allowed=false;
  const saves=[];
  const adminDb={collection:()=>({doc:()=>({get:async()=>({data:()=>config}),set:async value=>{saves.push(value);config=value;}})})};
  const route=load('app/api/admin/registration-code/route.ts',{
    '../../../lib/apiAuth':{
      requireAdmin:async()=>{if(!allowed)throw new Error('Forbidden');return {adminDb};},
      authErrorResponse:()=>Response.json({}, {status:403}),
    },
  },{process:{env:{REGISTRATION_QUESTION_ANSWER:'1234'}}});
  const req=(body)=>new Request('http://localhost/api/admin/registration-code',body?{method:'POST',body:JSON.stringify(body)}:{});
  assert.equal((await route.GET(req())).status,403);
  assert.equal((await route.POST(req({question:'Testovací otázka?',answer:'Test'}))).status,403);
  assert.equal(saves.length,0);
  allowed=true;
  const initial=await route.GET(req());
  assert.equal(initial.headers.get('cache-control'),'no-store');
  assert.equal((await initial.json()).answer,'1234');
  assert.equal((await route.POST(req({question:'?',answer:'Test'}))).status,400);
  assert.equal((await route.POST(req({question:'Testovací otázka?',answer:''}))).status,400);
  assert.equal((await route.POST(req({question:' Testovací otázka? ',answer:' Test '}))).status,200);
  assert.equal(saves.length,1);
  assert.equal(config.question,'Testovací otázka?');
  assert.equal(config.answer,'Test');
  assert.ok(!('code' in config));
  assert.deepEqual(await (await route.GET(req())).json(),{question:'Testovací otázka?',answer:'Test'});
});

function find(node, predicate) {
  if (Array.isArray(node)) return node.map(child => find(child, predicate)).find(Boolean);
  if (node == null || typeof node !== 'object') return undefined;
  return predicate(node) ? node : find(node.props?.children, predicate);
}

function text(node) {
  if (Array.isArray(node)) return node.map(text).join('');
  if (typeof node === 'string') return node;
  return node?.props ? text(node.props.children) : '';
}

function loginFixture({ fetch=async()=>Response.json({ok:true,delivery:"resend"}), signIn, reset=async()=>assert.fail('Client must not call Firebase email delivery'), initialSearch = "" }) {
  let index = 0;
  const slots = [];
  const destinations = [];
  const hooks = {
    useState: initial => {
      const key = index++;
      if (!(key in slots)) slots[key] = typeof initial === "function" ? initial() : initial;
      return [slots[key], value => { slots[key] = value; }];
    },
    useRef: initial => {
      const key = index++;
      return slots[key] ??= { current: initial };
    },
    useEffect() {},
  };
  const Login = load('app/login/page.tsx', {
    react: hooks,
    'next/navigation': { useRouter: () => ({ replace: path => destinations.push(path) }) },
    'firebase/auth': { signInWithEmailAndPassword: signIn, sendPasswordResetEmail: reset },
    '../lib/firebase': { auth: {} },
    '../components/PrivacyLink': {default:()=>null,__esModule:true},
    '../components/RouteLogo': {default:()=>null,__esModule:true},
  }, { fetch, window:{location:{search:initialSearch}} }).default;
  const render = () => { index = 0; return Login(); };
  const action = caption => find(render(), n => n.type === 'button' && text(n).includes(caption)).props.onClick();
  const fill = (name, value) => find(render(), n => n.type === 'input' && n.props.name === name).props.onChange({ target: { value } });
  const submit = () => find(render(), n => n.type === 'form').props.onSubmit({ preventDefault() {} });
  const feedback = role => text(find(render(), n => n.props?.role === role));
  async function fillRegistration() {
    action('Přidat se k nám');
    fill('registrationAnswer', 'fixture-answer');
    await submit();
    fill('email', 'user@example.org');
    fill('password', 'password1');
    fill('passwordConfirmation', 'password1');
    find(render(),n=>n.type==='input'&&n.props.name==='legalAcceptance').props.onChange({target:{checked:true}});
  }
  return { action, fill, submit, destinations, feedback, fillRegistration, render };
}

test('an interrupted automatic sign-in leaves a created account ready for normal login', async () => {
  let fail = true;
  const fixture = loginFixture({
    fetch: async url => Response.json(url === '/api/register' ? { ok: true } : { valid: true }),
    signIn: async (_auth, email, password) => {
      assert.equal(email, 'user@example.org');
      assert.equal(password, 'password1');
      if (fail) throw new Error('fixture connection error');
    },
  });
  await fixture.fillRegistration();
  await fixture.submit();
  assert.match(fixture.feedback('status'), /Účet je vytvořený/);
  assert.equal(fixture.destinations.length, 0);
  fail = false;
  fixture.fill('password', 'password1');
  await fixture.submit();
  assert.deepEqual(fixture.destinations, ['/app']);
});

test('a changed answer returns to the question step and taps cannot submit two requests', async () => {
  let finish, requests = 0;
  const fixture = loginFixture({
    fetch: async url => {
      if (url !== '/api/register') return Response.json({ valid: true });
      requests++;
      return new Promise(resolve => { finish = resolve; });
    },
  });
  await fixture.fillRegistration();
  const pending = fixture.submit();
  await fixture.submit();
  assert.equal(requests, 1);
  finish(Response.json({}, { status: 403 }));
  await pending;
  assert.match(fixture.feedback('alert'), /Otázka nebo odpověď se změnila/);
  fixture.fill('registrationAnswer', 'updated-answer');
});

test('password reset presents the same accepted result for existing and unknown emails', async () => {
  const requested=[];
  const fixture = loginFixture({
    fetch: async(url, options) => {
      assert.equal(url, '/api/password-reset');
      requested.push(JSON.parse(options.body).email);
      return Response.json({ok:true,delivery:'resend'});
    },
  });
  fixture.action('Zapomněl jsem heslo');
  fixture.fill('email', 'Test@Example.org');
  await fixture.submit();
  const message = fixture.feedback('status');
  assert.match(message, /test@example.org/);
  assert.match(message, /info@dolnilhotavpohybu\.cz/);
  assert.match(text(fixture.render()), /Zkontroluj e-mail/);
  assert.doesNotMatch(text(fixture.render()), /Zadej e-mail/);
  assert.equal(find(fixture.render(), n => n.type === 'form'), undefined);
  fixture.action('Zkusit znovu nebo změnit e-mail');
  assert.match(text(fixture.render()), /Zadej e-mail/);
  await fixture.submit();
  assert.deepEqual(requested,['test@example.org','test@example.org']);
  assert.equal(fixture.feedback('status'), message);
  assert.equal(fixture.feedback('alert'), '');
});


test('password reset leaves the form available after delivery request fails', async () => {
  const fixture = loginFixture({ fetch: async () => { throw new Error('network'); } });
  fixture.action('Zapomněl jsem heslo');
  fixture.fill('email', 'test@example.org');
  await fixture.submit();
  assert.match(fixture.feedback('alert'), /Zkontroluj připojení/);
  assert.equal(fixture.feedback('status'), '');
  assert.ok(find(fixture.render(), n => n.type === 'form'));
});

test('unavailable or legacy password reset delivery cannot trigger Firebase sending',async()=>{
  const source=fs.readFileSync('app/login/page.tsx','utf8');
  assert.doesNotMatch(source,/sendPasswordResetEmail/);
  for(const [response,error] of [[Response.json({error:'Unavailable'},{status:503}),/dočasně nedostupné/],[Response.json({ok:true,delivery:'firebase'}),/nepodařilo odeslat/]]){
    const fixture=loginFixture({fetch:async()=>response});
    fixture.action('Zapomněl jsem heslo');fixture.fill('email','test@example.org');await fixture.submit();
    assert.match(fixture.feedback('alert'),error);
    assert.equal(fixture.feedback('status'),'');
  }
});

test('direct registration link opens the question step, not the login step',()=>{
  const fixture=loginFixture({initialSearch:'?register=1'});
  assert.match(text(fixture.render()),/Projekt je určený hlavně pro občany Dolní Lhoty.*krátká otázka o naší obci/);
  assert.ok(find(fixture.render(),n=>n.type==='input'&&n.props.name==='registrationAnswer'));
});
test('successful sign-in returns only to a validated internal destination',async()=>{
  for(const [next,expected] of [['/app#run-demo','/app#run-demo'],['/teams/abc','/teams/abc'],['//example.invalid','/app'],['javascript:alert(1)','/app']]){
    const fixture=loginFixture({initialSearch:'?next='+encodeURIComponent(next),signIn:async()=>{}});
    fixture.fill('email','user@example.org');fixture.fill('password','password1');
    await fixture.submit();
    assert.deepEqual(fixture.destinations,[expected]);
  }
});

test('activated password reset calls only the server-side sender', async () => {
 const calls=[];
 const fixture=loginFixture({initialSearch:'?reset=1',fetch:async(url,options)=>{
   calls.push([url,JSON.parse(options.body)]);
   return Response.json({ok:true,delivery:'resend'});
 },reset:async()=>assert.fail('Firebase SMTP must not send a duplicate')});
 fixture.fill('email','Test@Example.org');
 await fixture.submit();
 assert.deepEqual(calls,[['/api/password-reset',{email:'test@example.org'}]]);
 assert.match(fixture.feedback('status'),/info@dolnilhotavpohybu\.cz/);
});

test('server reset rate limits remain visible and do not fall back to another sender',async()=>{
 const fixture=loginFixture({fetch:async()=>Response.json({error:'rate limited'},{status:429}),reset:async()=>assert.fail('Rate limit cannot trigger an alternate sender')});
 fixture.action('Zapomněl jsem heslo');
 fixture.fill('email','test@example.org');
 await fixture.submit();
 assert.match(fixture.feedback('alert'),/Příliš mnoho pokusů/);
});
