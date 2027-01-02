// Run with npm run test:visual after installing Chromium with npx playwright-core install chromium.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const { chromium } = require('playwright-core');

function loadTs(module, filename) {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true },
  });
  module._compile(outputText, filename);
}
require.extensions['.tsx'] = require.extensions['.ts'] = loadTs;
require.extensions['.css'] = (module, filename) => { module.exports=Object.fromEntries([...fs.readFileSync(filename,'utf8').matchAll(/\.([a-zA-Z][\w-]*)/g)].map(m=>[m[1],m[1]])); };
const { ActivityCardHeading, ActivityCardStats } = require('../app/components/ActivityCardContent');
const Team = require('../app/components/TeamCardContent').default;
const Challenge = require('../app/components/ChallengeSummaryCard').default;
const Row = require('../app/components/ResultsPersonRow').default;
const { default: Card, RecordMetrics } = require('../app/components/RecordCard');
const Metric = require('../app/components/Metric').default;
const render = (component, props) => renderToStaticMarkup(React.createElement(component, props));
const {customPalette}=require('../app/lib/appearance');
const css = ['styles','professional-ui','visual-hierarchy','chat','appearance','icon-palette','weather-effects','activity-track','landing','project-author','design-polish','overlay-viewport'].map(name => fs.readFileSync('app/'+name+'.css','utf8')).join('\n') + '\n*, *::before, *::after { transition: none !important; animation: none !important; }';

test('mobile record and summary layouts across themes', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox','--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    const heading = render(ActivityCardHeading, { nickname:'Veronika s velmi dlouhou přezdívkou', activityType:'běh', date:new Date('2026-11-18T06:07:00') });
    const record = (type, minutes) => render(ActivityCardStats, { activityType:type, run:{ km:5.2, minuty:minutes, repetitions:30, tempo:6 } });
    const summary = ['distance','time','pace'].map(tone => render(Metric,{tone,label:tone,value:12})).join('');
    const team = render(Card, {className:'record-summary-card',children:React.createElement(Team,{team:{name:'Sousedé',memberCount:3,description:'Denní procházky'}})});
    const teamDetail = description => render(Card, { className: 'record-summary-card', children: React.createElement(React.Fragment, null,
      React.createElement(Team, { team: { name: 'Sousedé', memberCount: 3, description }, detail: true }),
      React.createElement(RecordMetrics, { layout: 'summary' }, ['Běh', 'Chůze', 'Dřepy', 'Kliky'].map(label =>
        React.createElement(Metric, { key: label, label, value: 1 })
      )),
    ) });
    const challenge = render(Challenge, {challenge:{id:'test',name:'Pět kilometrů',kind:'distance',goal:5,state:'active',activityType:'běh',startDate:'2026-11-01',endDate:'2026-11-30',description:'Běháme společně'},joined:true});
    const results = render(Row, {person:{name:'Radek',km:5,count:1,pace:6,minutes:30,rank:1},type:'běh',metric:'km'});
    for (const width of [320,360,393]) {
      await page.setViewportSize({ width, height:800 });
      for (const theme of ['white','dark','default','auto','weather','custom']) {
        await page.setContent('<html data-theme="'+theme+'"><main class="container"><article id="run" class="activity-card activity-card-modern">'+heading+record('běh',30)+'</article><article id="one">'+record('kliky',0)+'</article><article id="two">'+record('dřepy',5)+'</article><div id="summary" class="tile-group activity-summary-grid" data-metric-layout="summary">'+summary+'</div><section id="team">'+team+'</section><section id="challenge">'+challenge+'</section>'+results+'<section id="team-with-description">'+teamDetail('Denní procházky')+'</section><section id="team-without-description">'+teamDetail('')+'</section>'+'</main></html>');
        await page.addStyleTag({content:css});
        const box = selector => page.locator(selector).boundingBox();
        const middle = rect => rect.x + rect.width/2;
        const near = (a,b) => assert.ok(Math.abs(a-b)<2, width+'px '+theme+': '+a+' vs '+b);
        for (const id of ['run','one','two']) {
          const group = '#'+id+' .activity-metrics';
          const first = await box(group+' > :first-child'), last = await box(group+' > :last-child');
          near(first.y,last.y);
          near(middle(await box(group)),(middle(first)+middle(last))/2);
        }
        const parity = (selector, properties) => page.locator(selector).first().evaluate((el, props) => props.map(p => getComputedStyle(el)[p]), properties);
        const headingProps = ['display','padding','gap'];
        for (const id of ['team','challenge']) {
          assert.deepEqual(await parity('#'+id+' article > header',headingProps),await parity('#run > header',headingProps));
          near((await box('#'+id+' .activity-avatar')).width,(await box('#run .activity-avatar')).width);
        }
        const divider = id => page.locator('#'+id+' .app-metric-grid').evaluate(el => {
          const rule = getComputedStyle(el, '::before');
          return { content: rule.content, height: rule.height, inset: rule.insetInlineStart };
        });
        assert.deepEqual(await divider('team-with-description'), { content: '""', height: '1px', inset: '8px' });
        assert.equal((await divider('team-without-description')).content, 'none');
        const linkCoversTitle = await page.locator('#challenge h3').evaluate(el => {
          const r = el.getBoundingClientRect(); el.scrollIntoView({ behavior: "instant", block: "center" });
          const visible = el.getBoundingClientRect();
          return r.width > 0 && Boolean(document.elementFromPoint(visible.x+2,visible.y+2)?.closest('a[href="/challenges/test"]'));
        });
        assert.equal(linkCoversTitle,true);
        assert.equal(await page.locator('.results-person .app-metric-value').count(),4);
        assert.equal(await page.locator('.results-person details').count(),0);
        const metrics=page.locator('.results-person .app-metric-grid');
        assert.equal(await metrics.evaluate(el=>getComputedStyle(el).display),'grid');
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const last = await box('#summary > :last-child');
        near(middle(last), middle(await box('#summary')));
        assert.ok(last.y > (await box('#summary > :first-child')).y);
        const name = await box('#run .activity-person-name'), date = await box('#run time');
        assert.ok(name.x+name.width<=date.x+1 && date.x+date.width<=width);
        assert.equal(await page.locator('#run .app-metric-icon svg').count(),3);
      }
    }
  } finally { await browser.close(); }
});

test('challenge participant count links to the same profile list as teams', async () => {
  const PeopleList = require('../app/components/PeopleList').default;
  const people = [{ id: 'radek', nickname: 'Radek' }, { id: 'verca', nickname: 'Verča' }];
  const challenge = render(Challenge, {
    challenge: { id: 'test', name: 'Společná výzva', kind: 'sharedDistance', goal: 5, state: 'active',
      activityType: 'běh', startDate: '2026-11-01', endDate: '2026-11-30', participantCount: 2 },
    joined: true, detail: true, participantsHref: '#ucastnici',
  });
  const roster = render(PeopleList, { id: 'ucastnici', title: 'Účastníci', people });
  const members = render(PeopleList, { id: 'clenove', title: 'Členové', people, managerId: 'radek' });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 600 } });
    await page.setContent('<main class="container">' + challenge + roster + members + '</main>');
    await page.addStyleTag({ content: css });
    const count = page.getByRole('link', { name: 'Účastníci 2' });
    await count.click();
    assert.equal(new URL(page.url()).hash, '#ucastnici');
    const participantLinks = page.getByRole('region', { name: 'Účastníci' }).getByRole('link');
    assert.equal(await participantLinks.count(), 2);
    assert.equal(await participantLinks.first().getAttribute('href'), '/user/radek');
    assert.equal(await participantLinks.first().getAttribute('class'),
      await page.getByRole('region', { name: 'Členové' }).getByRole('link').first().getAttribute('class'));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  } finally { await browser.close(); }
});

test('entry forms share light controls in every theme and chat picker is opaque', async () => {
  const Panel = require('../app/components/EntryFormPanel').default;
  const Field = require('../app/components/FormField').default;
  const field = (label, control) => React.createElement(Field, { label }, control);
  const forms = ['Přidat běh', 'Vytvořit tým', 'Vytvořit výzvu'].map((title, i) =>
    render(Panel, { title, children: React.createElement(React.Fragment, null,
      field('Název', React.createElement('input', { type: i ? 'text' : 'number' })),
      field('Popis', React.createElement('textarea')),
      field('Typ cíle', React.createElement('select', null, React.createElement('option', null, 'Vzdálenost'))),
    ) })
  ).join('');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    for (const width of [320, 360, 393, 768]) {
      await page.setViewportSize({ width, height: 800 });
      for (const theme of ['dark', 'white', 'default', 'auto', 'weather', 'custom']) {
        await page.setContent('<html data-theme="'+theme+'"><main class="container">'+forms+'</main><dialog class="chat-activity-picker">Záznamy</dialog></html>');
        await page.addStyleTag({ content: css + '\n.entry-form-fields * { transition: none !important; }' });
        const controls = page.locator('.entry-form-fields :is(input, textarea, select)');
        const styles = await controls.evaluateAll(elements => elements.map(element => {
          const { backgroundColor, color, colorScheme, fontSize, borderRadius } = getComputedStyle(element);
          return { backgroundColor, color, colorScheme, fontSize, borderRadius };
        }));
        assert.match(styles[0].backgroundColor, /^rgb\((245, 247, 249|255, 255, 255)\)$/);
        assert.equal(styles[0].colorScheme, 'light');
        for (const style of styles) assert.deepEqual(style, styles[0]);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        const background = await page.locator('dialog.chat-activity-picker').evaluate(dialog => {
          dialog.showModal();
          const canvas = document.createElement('canvas').getContext('2d');
          canvas.fillStyle = getComputedStyle(dialog).backgroundColor;
          canvas.fillRect(0, 0, 1, 1);
          return canvas.getImageData(0, 0, 1, 1).data[3];
        });
        assert.equal(background, 255);
      }
    }
  } finally { await browser.close(); }
});

test('running points, deductions and the rules fit mobile widths', async () => {
  const Summary = require('../app/components/ActivityPointSummary').default;
  const Rules = require('../app/components/RunningPointsRules').default;
  const { activityPoints } = require('../app/lib/activityPoints');
  const record = { id: 'run', type: 'běh', km: 20, timestamp: '2026-11-23T12:00:00Z' };
  const score = activityPoints([record], Date.parse('2026-12-23T12:00:00Z'));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    for (const width of [320, 393]) {
      await page.setViewportSize({ width, height: 720 });
      for (const theme of ['white', 'dark']) {
        const show = async props => {
          await page.setContent('<html data-theme="'+theme+'"><main class="container"><section class="tile">'+
            render(Summary, props)+render(Rules, {})+'</section></main></html>');
          await page.addStyleTag({ content: css });
        };
        await show({ score });
        assert.equal(await page.getByText('Výkon', { exact: true }).count(), 1);
        assert.equal(await page.locator('.activity-point-summary').getByText('Pravidelnost', { exact: true }).count(), 1);
        const distance = page.locator('.activity-point-source-card[data-point-tone="distance"]');
        const consistency = page.locator('.activity-point-source-card[data-point-tone="consistency"]');
        assert.equal(await distance.getByText('Výkon', { exact: true }).count(), 1);
        assert.equal(await distance.getByText('+133 bodů', { exact: true }).count(), 1);
        assert.equal(await consistency.getByText('Pravidelnost', { exact: true }).count(), 1);
        assert.equal(await consistency.getByText('0 bodů', { exact: true }).count(), 1);
        assert.equal(await page.locator('.activity-point-deduction b').textContent(), '−13 bodů');
        assert.equal(await page.locator('.activity-point-progress-values strong').textContent(), '120 bodů');
        await page.getByText('Pravidla bodování', { exact: true }).click();
        assert.equal(await page.getByRole('table', {name:'Běh',exact:true}).getByRole('row').filter({hasText:'5 km'}).filter({hasText:'27 bodů'}).first().isVisible(), true);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await show({ score, record: score.records.get('run') });
        assert.equal(await page.getByText('Za tuto aktivitu', { exact: true }).count(), 1);
        assert.equal(await page.locator('.activity-point-total').getByText('+133 bodů', { exact: true }).count(), 1);
        assert.equal(await page.locator('.activity-point-deduction b').textContent(), '−13 bodů');
        await show({ score: activityPoints([record], Date.parse('2026-11-24T12:00:00Z')) });
        assert.equal(await page.locator('.activity-point-deduction').count(), 0);
      }
    }
  } finally { await browser.close(); }
});

test('a running record shows the level as information and a single points button beside the activity type', async () => {
  const RunHeading = require('../app/components/ActivityRunHeading').default;
  const { activityPoints } = require('../app/lib/activityPoints');
  const timestamp = '2026-11-23T12:00:00Z';
  const score = activityPoints([{ id: 'run', km: 5.3, timestamp }], Date.parse(timestamp));
  const base = { nickname: 'Veronika s dlouhou přezdívkou', activityType: 'běh', date: new Date(timestamp), uid: 'u', score };
  const heading = render(RunHeading, { ...base, recordId: 'run' });
  const short = render(RunHeading, { ...base, recordId: 'short' });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 720 } });
    for (const theme of ['white', 'dark']) {
      await page.setContent('<html data-theme="'+theme+'"><main class="container"><article class="activity-card activity-card-modern" id="scored">'+heading+'</article><article class="activity-card activity-card-modern" id="short">'+short+'</article></main></html>');
      await page.addStyleTag({ content: css });
      const card = page.locator('#scored');
      assert.equal(await card.getByRole('img', { name: 'Úroveň 1', exact: true }).count(), 1);
      assert.equal(await card.locator('.activity-level-indicator button').count(), 0);
      const row = card.locator('.activity-kind-row');
      assert.equal(await row.getByText('Běh', { exact: true }).count(), 1);
      assert.equal(await row.getByRole('button', { name: 'Body za běh, +29 bodů' }).count(), 1);
      assert.equal(await card.getByRole('button').count(), 1);
      assert.equal(await page.locator('#short .activity-run-points').count(), 0);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  } finally { await browser.close(); }
});

test('appearance settings fit every scheme and shared surfaces keep readable contrast', async () => {
  const AppearanceSettings = require('../app/components/AppearanceSettings').default;
  const { DEFAULT_APPEARANCE, TIME_PERIODS } = require('../app/lib/appearance');
  const schemes = ['default', 'light', 'dark', 'auto', 'weather', 'custom', 'kids'];
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 720 } });
    for (const theme of schemes) {
      const settings = render(AppearanceSettings, { appearance: { ...DEFAULT_APPEARANCE, theme }, onSave() {} });
      const mode = ['light', 'kids'].includes(theme) ? 'white' : theme;
      await page.setContent('<html data-theme="' + mode + '" data-appearance="' + theme + '"><body><main class="container settings-page">' + settings +
        '<section class="auth-card"><button class="auth-secondary">Přihlášení</button></section>' +
        '<section class="notification-panel">Upozornění</section>' +
        '<section class="app-fallback-card">Stránka nebyla nalezena</section>' +
        '<section class="trainer-day-modal">Trénink</section><section class="social-modal">Komentáře</section>' +
        '<dialog open class="activity-awards-dialog">Body za běh</dialog>' +
        '<dialog open class="chat-activity-picker">Výběr záznamu</dialog><dialog open class="app-confirm-dialog">Smazat záznam</dialog></main></body></html>');
      await page.addStyleTag({ content: css });
      const panel = page.getByRole('region', { name: 'Vzhled' });
      assert.equal(await panel.locator('.appearance-preset').count(), 7);
      assert.equal(await panel.getByRole('switch',{name:'Animace počasí'}).count(),1);
      assert.equal(await panel.getByRole('group',{name:'Umístění animace'}).getByRole('button').count(),2);
      assert.equal(await panel.locator('.appearance-preset[aria-pressed="true"]').count(), 1);
      assert.equal(await panel.getByRole('group',{name:'Umístění animace'}).locator('[aria-pressed="true"]').count(),1);
      assert.equal(await panel.getByRole('switch',{name:'Barevný přechod'}).count(), ['light','dark'].includes(theme)?0:1);
      const previewInk = await panel.locator('.appearance-preview svg').evaluateAll(icons => icons.map(icon => getComputedStyle(icon).color));
      assert.deepEqual(previewInk, ['rgb(40, 53, 67)', 'rgb(244, 245, 246)', 'rgb(224, 250, 255)', 'rgb(255, 255, 255)', 'rgb(255, 240, 188)', 'rgb(110, 69, 151)', 'rgb(23, 33, 43)']);
      const pageGradient = await page.locator('html').evaluate(root => getComputedStyle(root).backgroundImage);
      assert.equal(pageGradient.startsWith('linear-gradient'), !['light', 'dark'].includes(theme));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), mode);
      await page.evaluate(() => document.documentElement.toggleAttribute('data-solid-theme', true));
      if (theme === 'custom') await page.evaluate(() => document.documentElement.style.setProperty('--custom-theme-color', '#392c56'));

      const palettes = theme === 'auto' ? [...new Set(TIME_PERIODS.map(([, period]) => period))]
        : theme === 'weather' ? ['clear', 'cloudy', 'cloudy-night', 'partly', 'partly-night', 'night', 'fog', 'rain', 'rain-night', 'snow', 'snow-night', 'storm']
        : [''];
      const colors = new Set();
      for (const palette of palettes) {
        const result = await page.evaluate(({ theme, palette }) => {
          const root = document.documentElement;
          if (theme === 'auto') root.dataset.autoPeriod = palette;
          if (theme === 'weather') root.dataset.weather = palette;
          const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
          const luminance = color => {
            paint.clearRect(0, 0, 1, 1);
            paint.fillStyle = color;
            paint.fillRect(0, 0, 1, 1);
            const rgb = [...paint.getImageData(0, 0, 1, 1).data].slice(0, 3).map(value => value / 255)
              .map(value => value <= .04045 ? value / 12.92 : ((value + .055) / 1.055) ** 2.4);
            return .2126 * rgb[0] + .7152 * rgb[1] + .0722 * rgb[2];
          };
          const contrast = (foreground, background) => {
            const [low, high] = [luminance(foreground), luminance(background)].sort((a, b) => a - b);
            return (high + .05) / (low + .05);
          };
          const overlays = [...document.querySelectorAll('.auth-card,.app-fallback-card,.notification-panel,.trainer-day-modal,.social-modal,dialog')].map(node => {
            const style = getComputedStyle(node);
            return contrast(style.color, style.backgroundColor);
          });
          const styles = getComputedStyle(document.body);
          const background = getComputedStyle(root).backgroundColor;
          const pageContrast = contrast(styles.color, background);
          return { overlays, pageContrast, background, image: getComputedStyle(root).backgroundImage };
        }, { theme, palette });
        assert.equal(result.image, 'none', theme);
        assert.ok(result.pageContrast >= 4.5, theme + '/' + palette);
        for (const contrast of result.overlays) assert.ok(contrast >= 4.5, theme + '/' + palette);
        colors.add(result.background);
      }
      assert.equal(colors.size, palettes.length, theme + ' keeps its palettes with a solid background');
      await page.setViewportSize({ width: 940, height: 820 });
      const layout = await panel.locator('.appearance-presets').evaluate(grid => {
        const ordinary = [...grid.querySelectorAll('.appearance-preset:not([data-preview="custom"])')];
        const custom = grid.querySelector('.appearance-preset[data-preview="custom"]');
        const rect = custom.getBoundingClientRect();
        const gridRect = grid.getBoundingClientRect();
        return { rows:new Set(ordinary.map(button=>button.offsetTop)).size,
          fullWidth: Math.abs(rect.width-gridRect.width)<2,
          separate:rect.top>=Math.max(...ordinary.map(button=>button.getBoundingClientRect().bottom)) };
      });
      // Six presets on one desktop row; the approved custom colour option
      // occupies its own full-width row, not a seventh small tile.
      assert.equal(layout.rows, 1);
      assert.ok(layout.fullWidth && layout.separate);
      await page.setViewportSize({ width: 320, height: 720 });
    }
  } finally { await browser.close(); }
});

test('navigation follows the custom color and light cards stand out against the page', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 360, height: 780 } });
    await page.setContent('<main class="container settings-page"><section class="tile">Nastavení</section>' +
      '<article class="tile activity-card-modern">Záznam</article><article class="route-card">Trasa</article>' +
      '<section class="progress-chart-section">Pokrok</section></main>' +
      '<div class="site-sidebar-overlay"><nav class="site-sidebar-panel"><header class="site-sidebar-header">' +
      '<button class="site-sidebar-icon-button">Zavřít</button></header>' +
      '<button class="site-sidebar-profile is-active"><span class="site-sidebar-profile-icon">Ú</span>Můj účet</button>' +
      '<div class="site-sidebar-grid"><button class="site-sidebar-item is-active">Týmy</button>' +
      '<button class="site-sidebar-item">Výzvy</button></div></nav></div>');
    await page.addStyleTag({ content: css + '\nhtml .site-sidebar-panel button:is(.site-sidebar-item,.site-sidebar-profile,.site-sidebar-icon-button) { transition: none !important; }' });
    const palette = (theme, customColor) => page.evaluate(async ({ theme, customColor }) => {
      const root = document.documentElement;
      root.dataset.theme = theme;
      root.style.setProperty('--custom-theme-color', customColor);
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      const context = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
      const rgb = color => {
        context.clearRect(0, 0, 1, 1);
        context.fillStyle = color;
        context.fillRect(0, 0, 1, 1);
        return [...context.getImageData(0, 0, 1, 1).data];
      };
      const surfaces = ['.site-sidebar-panel', '.site-sidebar-profile', '.site-sidebar-profile-icon', '.site-sidebar-icon-button',
        '.site-sidebar-item.is-active', '.site-sidebar-item:not(.is-active)'].map(selector => {
        const { backgroundColor, color } = getComputedStyle(document.querySelector(selector));
        return { background: rgb(backgroundColor), foreground: rgb(color) };
      });
      const cards = [...document.querySelector('main').children].map(el => {
        const { backgroundColor, borderTopColor } = getComputedStyle(el);
        return { background: rgb(backgroundColor), border: rgb(borderTopColor) };
      });
      return { surfaces, cards };
    }, { theme, customColor });

    const violet = await palette('custom', '#a820e0');
    const green = await palette('custom', '#10b457');
    violet.surfaces.forEach(({ background, foreground }, index) => {
      assert.ok(background[2] > background[1] + 12, JSON.stringify({ index, background }));
      assert.ok(green.surfaces[index].background[1] > green.surfaces[index].background[2], JSON.stringify({ index, green: green.surfaces[index].background }));
      assert.ok(foreground[0] >= 240);
    });
    const light = await palette('white', '#a820e0');
    assert.deepEqual(light.surfaces[0].background, [255, 255, 255, 255]);
    for (const card of light.cards) {
      assert.deepEqual(card.background, [237, 242, 246, 255]);
      assert.ok(card.border[0] < 215);
    }
    assert.deepEqual(light.surfaces[5].background, light.cards[0].background);
  } finally { await browser.close(); }
});

test('weekly progress and calendar match shared mobile metrics and trainer colors', async () => {
  const Chart = require('../app/components/ProgressChart').default;
  const Calendar = require('../app/components/ActivityCalendar').default;
  const today = new Date();
  const runs = [{ id: 'a', km: 5, minuty: 30, timestamp: new Date(today.getFullYear(), today.getMonth(), today.getDate()) }];
  const chart = render(Chart, { runs, activityType: 'běh' });
  const calendar = render(Calendar, { runs, activityType: 'běh' });
  const records = render(RecordMetrics, { layout: 'summary', children: [
    React.createElement(Metric, { key: 'distance', tone: 'distance', label: 'Nejdelší aktivita', value: '5', unit: 'km' }),
    React.createElement(Metric, { key: 'pace', tone: 'pace', label: 'Nejrychlejší tempo', value: '6′00″', unit: '/km' }),
  ] });
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 780 } });
    for (const theme of ['default', 'white', 'dark']) {
      await page.setContent('<html data-theme="' + theme + '"><main class="container progress-page">' +
        chart + calendar + '<section class="tile progress-records">' + records + '</section>' +
        '<button class="trainer-calendar-day selected done" id="trainer-cell">Trénink</button></main></html>');
      await page.addStyleTag({ content: css });

      const slider = page.getByRole('slider', { name: 'Vybraný den' });
      assert.ok(await slider.isVisible());
      assert.match(await slider.getAttribute('aria-valuetext'), /, 5 km$/);
      const bar = slider.locator('polyline');
      const icon = page.locator('.progress-week-readout [data-metric-tone=distance] .app-metric-icon');
      const markColor = await icon.evaluate(el => getComputedStyle(el).getPropertyValue('--metric-mark').trim());
      assert.equal(await bar.evaluate(el => getComputedStyle(el).getPropertyValue('--metric-mark').trim()), markColor);
      assert.equal(await page.locator('.progress-week-readout .app-metric').count(), 4);
      const active = page.locator('.activity-month-calendar .done');
      assert.equal(await active.count(), 1);
      assert.equal(await active.locator('svg').count(), 1);
      const colors = el => {
        const style = getComputedStyle(el);
        return [style.backgroundColor, style.borderColor];
      };
      assert.deepEqual(await active.evaluate(colors), await page.locator('#trainer-cell').evaluate(colors));
      const pace = page.locator('.progress-records [data-metric-tone=pace] .app-metric-heading');
      const mark = await pace.locator('svg').boundingBox();
      const label = await pace.locator('span').last().boundingBox();
      assert.ok(mark.x + mark.width <= label.x);
      assert.ok(Math.abs(mark.y + mark.height / 2 - label.y - label.height / 2) < 2);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  } finally { await browser.close(); }
});

test('dark navigation is neutral and custom white and kids use light backgrounds', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({ viewport: { width: 320, height: 720 }, reducedMotion: 'reduce' });
    await page.setContent('<html data-theme="dark"><body>' +
      '<nav class="site-sidebar-panel"><button class="site-sidebar-profile">Účet</button>' +
      '<div class="site-sidebar-grid"><button class="site-sidebar-item">Týmy</button>' +
      '<button class="site-sidebar-item is-active">Nastavení</button></div></nav><main class="container"><div class="tile">Vzhled</div></main></body></html>');
    await page.addStyleTag({ content: css + '\nhtml .site-sidebar-panel .site-sidebar-item { transition: none !important; }' });
    const background = async selector => page.locator(selector).evaluate(el => {const ctx=document.createElement('canvas').getContext('2d');ctx.fillStyle=getComputedStyle(el).backgroundColor;ctx.fillRect(0,0,1,1);return 'rgb('+[...ctx.getImageData(0,0,1,1).data].slice(0,3).join(', ')+')';});
    assert.equal(await background('.site-sidebar-profile'), 'rgb(40, 40, 40)');
    assert.equal(await background('.site-sidebar-item.is-active'), 'rgb(62, 62, 62)');

    await page.evaluate(variables => {
      const root = document.documentElement;
      root.dataset.theme = 'white';
      root.dataset.appearance = 'custom';
      root.setAttribute('data-solid-theme', '');
      for(const [key,value] of Object.entries(variables))root.style.setProperty(key,value);
    },customPalette('#FFFFFF').variables);
    assert.equal(await background('body'), 'rgb(255, 255, 255)');
    assert.equal(await page.locator('body').evaluate(el => getComputedStyle(el).color), 'rgb(0, 0, 0)');
    await page.evaluate(variables => {for(const [key,value] of Object.entries(variables))document.documentElement.style.setProperty(key,value);},customPalette('#f8f8f8').variables);
    assert.equal(await background('body'), 'rgb(248, 248, 248)');
    await page.evaluate(() => { document.documentElement.dataset.appearance = 'kids'; });
    assert.equal(await background('body'), 'rgb(255, 240, 247)');
    assert.equal(await background('.tile'), 'rgb(249, 237, 250)');
  } finally { await browser.close(); }
});

test('results summary stays centered and full width with alphabetical navigation across mobile sizes',async()=>{
 const Summary=require('../app/components/ResultsSummary').default;
 const summary=render(Summary,{runs:[{uid:'a',km:31.51,minuty:211.866,type:'běh'}],type:'běh',mine:false});
 const person=render(Row,{person:{name:'Radek',km:31.51,count:8,pace:6.72,minutes:211.866,rank:1},type:'běh'});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const page=await browser.newPage();for(const width of [320,360,393]){await page.setViewportSize({width,height:800});for(const theme of ['white','dark','custom']){
 const renderMode=async alpha=>{await page.setContent('<html data-theme="'+theme+'"><main class="container statistics-page unified-results">'+summary+(alpha?'<nav class="results-alphabet"><button>R</button><button>V</button></nav>':'')+person+'</main></html>');await page.addStyleTag({content:css});return await page.locator('.results-overview').boundingBox();};
 const ranked=await renderMode(false),alphabet=await renderMode(true);assert.ok(Math.abs(ranked.x-alphabet.x)<1&&Math.abs(ranked.width-alphabet.width)<1);
 for(const selector of ['.results-overview','.results-person']){const card=await page.locator(selector).boundingBox(),grid=await page.locator(selector+' .app-metric-grid').boundingBox(),first=await page.locator(selector+' .app-metric').nth(0).boundingBox(),second=await page.locator(selector+' .app-metric').nth(1).boundingBox();assert.ok(Math.abs(card.x+card.width/2-grid.x-grid.width/2)<2);assert.ok(Math.abs(first.width-second.width)<1);assert.ok(Math.abs(second.x-grid.x-grid.width/2)<2);}
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }}}finally{await browser.close();}
});

test('shared form choice controls remain compact and long labels wrap on mobile',async()=>{const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});try{const page=await browser.newPage({viewport:{width:320,height:780}});for(const theme of ['white','dark','default','auto','weather','kids','custom']){await page.setContent('<html data-theme="'+theme+'"><main class="container"><div class="tile professional-form"><label class="professional-form-field"><span>Dlouhý popisek nastavení<small>Velmi dlouhé vysvětlení hodnoty</small></span><input type="text"></label><label><input type="checkbox"> Volba</label><label><input type="radio"> Výběr</label></div></main></html>');await page.addStyleTag({content:css});const dimensions=await page.locator('input').evaluateAll(nodes=>nodes.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height})));assert.ok(dimensions[0].w>150,theme);for(const d of dimensions.slice(1)){assert.ok(d.w<32&&d.h<32,theme+JSON.stringify(d));}assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,theme);}}finally{await browser.close();}});

test('team participation indicator uses the full card width across themes',async()=>{const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});try{const page=await browser.newPage({viewport:{width:320,height:780}});for(const theme of ['white','dark','default','auto','weather','kids','custom']){await page.setContent('<html data-theme="'+theme+'"><main class="container"><article class="tile activity-card-modern team-performance"><h2 class="team-performance-heading">Společně v pohybu</h2><div class="team-participation"><div class="team-performance-row"><span>Aktivní členové</span><strong>4 z 10</strong></div><progress class="team-participation-progress" value="4" max="10"></progress></div></article></main></html>');await page.addStyleTag({content:css});const parent=await page.locator('.team-participation').boundingBox(),bar=await page.locator('progress').boundingBox();assert.ok(Math.abs(parent.width-bar.width)<2,theme);assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,theme);}}finally{await browser.close();}});

test('automatic palettes change actual card, navbar and background, not only an invisible token',async()=>{const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});try{const page=await browser.newPage({viewport:{width:393,height:800}});for(const [theme,attr,palettes] of [['auto','autoPeriod',['noc','svitani','rano','odpoledne','soumrak']],['weather','weather',['clear','cloudy','rain','snow','storm','night','fog','partly','partly-night','cloudy-night','rain-night','snow-night']]]){await page.setContent('<html data-theme="'+theme+'"><body><header class="site-navbar-inner">Dolní Lhota</header><main class="container"><article class="tile activity-card-modern">Záznam</article></main></body></html>');await page.addStyleTag({content:css});const backgrounds=new Set(),cards=new Set(),headers=new Set();for(const palette of palettes){const colors=await page.evaluate(({attr,palette})=>{document.documentElement.dataset[attr]=palette;return [getComputedStyle(document.body).backgroundImage,getComputedStyle(document.querySelector('article')).backgroundColor,getComputedStyle(document.querySelector('header')).backgroundColor];},{attr,palette});backgrounds.add(colors[0]);cards.add(colors[1]);headers.add(colors[2]);}assert.equal(backgrounds.size,palettes.length,theme+' page');assert.equal(cards.size,palettes.length,theme+' card');assert.equal(headers.size,palettes.length,theme+' header');}}finally{await browser.close();}});

test('weather decoration never intercepts touches and honors reduced motion',async()=>{const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});try{const page=await browser.newPage({viewport:{width:320,height:780}});await page.setContent('<html><body><div class="weather-effects"><span class="weather-particle snow" style="--duration:12s;--delay:-1s;--x:10%;--size:3px"></span></div><div class="app-content-layer"><button>Test</button></div></body></html>');await page.addStyleTag({content:css+fs.readFileSync('app/weather-effects.css','utf8')});assert.equal(await page.locator('.weather-effects').evaluate(e=>getComputedStyle(e).pointerEvents),'none');await page.getByRole('button',{name:'Test'}).click();await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await page.locator('.weather-effects').evaluate(e=>getComputedStyle(e).display),'none');assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);}finally{await browser.close();}});

test('light theme legacy controls and weather symbols have visible ink and borders',async()=>{const browser=await chromium.launch({args:['--no-sandbox','--disable-dev-shm-usage']});try{const page=await browser.newPage({viewport:{width:360,height:800}});await page.setContent('<html data-theme="white" data-appearance="light"><body><main class="container trainer-page"><section class="tile"><span class="run-weather-location">Dolní Lhota</span><label class="team-avatar-upload">Vybrat fotografii</label><div class="challenge-month"><button>Předchozí</button></div><button class="gps-form-launch">GPS</button><div class="trainer-km-input"><input value="5"></div><div class="route-elevation-header"><strong>Výškový profil</strong></div><span class="weather-symbol"><svg><path class="wx-cloud" d="M0 0L10 10"/></svg></span></section></main></body></html>');await page.addStyleTag({content:css});const colors=await page.locator('.run-weather-location,.team-avatar-upload,.challenge-month button,.gps-form-launch,.trainer-km-input input,.route-elevation-header strong').evaluateAll(nodes=>nodes.map(e=>getComputedStyle(e).color));for(const c of colors){const rgb=c.match(/\d+/g).map(Number);assert.ok(Math.max(...rgb.slice(0,3))<140,c);}assert.equal(await page.locator('.wx-cloud').evaluate(e=>getComputedStyle(e).stroke),'rgb(83, 111, 134)');}finally{await browser.close();}});

test('custom palette keeps readable page ink at both gradient endpoints', async () => {
  const { isLightCustomColor } = require('../app/lib/appearance');
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox','--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage({viewport:{width:360,height:800}});
    await page.setContent('<html data-appearance="custom"><body><main class="container"><h1>Vlastní barva</h1><article class="tile activity-card-modern">Záznam</article></main></body></html>');
    await page.addStyleTag({content:css});
    for (const color of ['#000000','#ffffff','#ff0000','#00ff00','#0000ff','#777777','#767676','#808080','#ffff00','#36d1dc','#a820e0','#ff8800']) {
      const mode = isLightCustomColor(color) ? 'white' : 'custom';
      const ratios = await page.evaluate(({color,mode,variables}) => {
        const root = document.documentElement;
        root.dataset.theme=mode;
        for(const [key,value] of Object.entries(variables))root.style.setProperty(key,value);
        const context=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
        const rgba=value=>{context.clearRect(0,0,1,1);context.fillStyle=value;context.fillRect(0,0,1,1);return [...context.getImageData(0,0,1,1).data];};
        const lum=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
        const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
        const style=getComputedStyle(root), ink=rgba(getComputedStyle(document.body).color);
        return ['--page-color','--page-color-end'].map(token=>ratio(ink,rgba(style.getPropertyValue(token).trim())));
      },{color,mode,variables:customPalette(color).variables});
      for (const ratio of ratios) assert.ok(ratio>=4.5-0.01,color+' / '+ratio);
    }
  } finally { await browser.close(); }
});

test('all appearance modes retain readable social control ink and distinguishable borders', async () => {
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage({viewport:{width:360,height:800}});
    await page.setContent('<html data-theme="white" data-appearance="light"><body><main class="container"><article class="tile activity-card-modern"><div class="activity-social-actions">'+['','activity-social-like','activity-social-like has-likes','activity-social-like is-liked','activity-social-comment','activity-social-comment has-comments','has-photos'].map((state,i)=>'<button class="activity-social-button '+state+'" aria-label="Akce '+i+'"><svg width="16" height="16" viewBox="0 0 16 16"><path d="M2 2L14 14" stroke="currentColor"/></svg><span>3</span></button>').join('')+'</div></article></main></body></html>');
    await page.addStyleTag({content:css});
    for(const [appearance,variant] of [
      ...['light','custom','kids','dark','default','custom-dark'].map(mode=>[mode,'']),
      ...['noc','svitani','rano','odpoledne','soumrak'].map(period=>['auto',period]),
      ...['clear','partly','partly-night','cloudy','cloudy-night','night','fog','rain','rain-night','snow','snow-night','storm'].map(weather=>['weather',weather]),
    ]){
      const results=await page.evaluate(({appearance,variant,variables})=>{
        document.documentElement.dataset.appearance=appearance==='custom-dark'?'custom':appearance;
        document.documentElement.dataset.theme=['light','custom','kids'].includes(appearance)?'white':appearance==='custom-dark'?'custom':appearance;
        if(appearance==='auto')document.documentElement.dataset.autoPeriod=variant;else delete document.documentElement.dataset.autoPeriod;
        if(appearance==='weather')document.documentElement.dataset.weather=variant;else delete document.documentElement.dataset.weather;
        for(const [key,value] of Object.entries(variables))document.documentElement.style.setProperty(key,value);
        const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
        const rgb=value=>{ctx.clearRect(0,0,1,1);ctx.fillStyle=value;ctx.fillRect(0,0,1,1);return [...ctx.getImageData(0,0,1,1).data];};
        const lum=rgb=>rgb.slice(0,3).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((s,v,i)=>s+v*[.2126,.7152,.0722][i],0);
        const ratio=(a,b)=>(Math.max(lum(a),lum(b))+.05)/(Math.min(lum(a),lum(b))+.05);
        return [...document.querySelectorAll('.activity-social-button')].map(button=>{
          const style=getComputedStyle(button),bg=rgb(style.backgroundColor),border=rgb(style.borderTopColor);
          return {state:button.className,ink:ratio(rgb(style.color),bg),icon:ratio(rgb(getComputedStyle(button.querySelector('svg')).color),bg),border:ratio(border,bg),width:parseFloat(style.borderTopWidth)};
        });
      },{appearance,variant,variables:appearance.startsWith('custom')?customPalette(appearance==='custom-dark'?'#251047':'#ffff00').variables:{}});
      for(const row of results){
        assert.ok(row.ink>=4.5,JSON.stringify({appearance,...row}));
        assert.ok(row.icon>=3,JSON.stringify({appearance,...row}));
        assert.ok(row.width>=1 && row.border>=3,JSON.stringify({appearance,...row}));
      }
    }
  } finally {await browser.close();}
});

test('foreground weather overlay does not intercept clicks', async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const page=await browser.newPage({viewport:{width:360,height:720}});
    await page.setContent('<div class="weather-effects" data-layer="foreground"><span class="weather-particle rain"></span></div><div class="app-content-layer"><button id="action" onclick="this.textContent=\'Hotovo\'">Test</button></div>');
    await page.addStyleTag({content:css+'\n'+fs.readFileSync('app/weather-effects.css','utf8')});
    const overlay=page.locator('.weather-effects');
    assert.equal(await overlay.evaluate(el=>getComputedStyle(el).pointerEvents),'none');
    assert.ok(await overlay.evaluate(el=>Number(getComputedStyle(el).zIndex)>Number(getComputedStyle(document.querySelector('.app-content-layer')).zIndex)));
    await page.locator('#action').click();
    assert.equal(await page.locator('#action').textContent(),'Hotovo');
    await overlay.evaluate(el=>el.dataset.layer='background');
    assert.equal(await overlay.evaluate(el=>getComputedStyle(el).zIndex),'0');
  } finally {await browser.close();}
});

test('notification surfaces fit narrow and short mobile viewports', async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROME_BIN || undefined, args: ['--no-sandbox','--disable-dev-shm-usage'] });
  try {
    const page = await browser.newPage();
    const item = (unread) => `<button class="notification-item${unread?' is-unread':''}"><span class="notification-avatar">!</span><span class="notification-copy"><strong>Výzva je vyhodnocená</strong><span>Delší text upozornění na nový příspěvek a výsledky výzvy.</span><time>1. 1. 01:04</time></span></button>`;
    for (const [width, height] of [[320, 420], [393, 770]]) {
      await page.setViewportSize({ width, height });
      for (const theme of ['white', 'dark', 'default', 'auto', 'weather', 'custom']) {
        await page.setContent(`<html data-theme="${theme}" ${theme==='auto'?'data-auto-period="noc"':''} ${theme==='weather'?'data-weather="rain"':''}><body>
          <section class="tile notification-permission-offer"><strong>Upozornění v telefonu</strong><p>Zprávy a připomínky můžeš dostávat i mimo aplikaci.</p><div class="notification-permission-actions"><button>Teď ne</button><button>Povolit upozornění</button></div></section>
          <dialog class="notification-panel"><header class="notification-panel-header"><div><h2>Upozornění</h2><small>2 nepřečtená upozornění</small></div><button class="app-close-button">×</button></header><button class="notification-mark-all">Označit vše jako přečtené</button><div class="notification-list"><section class="notification-group"><h3 class="notification-group-title">Nepřečtené</h3>${item(true).repeat(2)}</section><section class="notification-group"><h3 class="notification-group-title">Přečtené</h3>${item(false).repeat(18)}</section></div><button class="notification-settings">Nastavení upozornění</button></dialog>
        </body></html>`);
        await page.addStyleTag({ content: css });
        const inside = async selector => {
          const box = await page.locator(selector).boundingBox();
          assert.ok(box && box.x >= 0 && box.y >= 0 && box.x + box.width <= width + 1 && box.y + box.height <= height + 1, `${selector} · ${width} · ${theme}`);
        };
        await inside('.notification-permission-offer');
        await inside('.notification-permission-actions button:last-child');
        await page.locator('dialog').evaluate(dialog => dialog.showModal());
        await inside('.notification-panel');
        await inside('.notification-mark-all');
        await inside('.notification-settings');
        const layout = await page.locator('.notification-panel').evaluate(panel => {
          const list = panel.querySelector('.notification-list');
          const [a,b,c] = panel.querySelectorAll('.notification-item');
          const r = e => e.getBoundingClientRect();
          const style = e => getComputedStyle(e);
          return {
            scrolls: list.scrollHeight > list.clientHeight,
            horizontalOverflow: list.scrollWidth > list.clientWidth + 1,
            gap: r(b).top - r(a).bottom,
            inset: r(a).left - r(panel).left,
            radius: parseFloat(style(a).borderTopLeftRadius),
            border: parseFloat(style(a).borderTopWidth),
            headingTransparent: style(panel.querySelector('.notification-group-title')).backgroundColor === 'rgba(0, 0, 0, 0)',
            unreadDistinct: style(a).backgroundColor !== style(c).backgroundColor,
            settingsInset: r(panel.querySelector('.notification-settings')).left - r(panel).left,
          };
        });
        assert.ok(layout.scrolls && !layout.horizontalOverflow, `${width} · ${theme}`);
        assert.ok(layout.gap >= 6 && layout.inset >= 8 && layout.radius >= 8 && layout.border >= 1 && layout.settingsInset >= 8, `${width} · ${theme} · ${JSON.stringify(layout)}`);
        assert.ok(layout.headingTransparent && layout.unreadDistinct, `${width} · ${theme}`);
      }
    }
  } finally { await browser.close(); }
});


test('result sorting controls fill their row and refresh stays compact across appearance modes',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  for(const width of [320,360,393,768])for(const theme of ['white','dark','default','auto','weather','custom','kids']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container unified-results"><div class="results-main-tabs results-ranking-tabs"><button aria-pressed="true">Kilometry</button><button aria-pressed="false">Tempo</button></div><div class="results-context-row"><p class="results-context">Výsledky týmů · 1. 12. 2026 – 31. 12. 2026</p><button class="ui-icon-button results-refresh-button" aria-label="Obnovit výsledky">↻</button></div></main></html>');
   await page.addStyleTag({content:css});
   const group=page.locator('.results-ranking-tabs'), buttons=group.locator('button');
   const a=await buttons.nth(0).boundingBox(),b=await buttons.nth(1).boundingBox(),g=await group.boundingBox();
   assert.ok(Math.abs(a.width-b.width)<2);
   assert.ok(a.width+b.width>g.width*.85);
   assert.ok(a.height>=44&&b.height>=44);
   const refresh=await page.locator('.results-refresh-button').boundingBox();
   assert.ok(refresh.width>=44&&refresh.width<=46&&refresh.height>=44);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('password reveal and duration controls fit narrow screens with visible labels',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:780}});
  for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'"><main class="container"><section class="auth-card"><div class="auth-form"><div class="auth-password-field"><label for="pw">Heslo</label><div class="auth-password-control"><input id="pw" type="password" value="abcdef123"><button class="auth-password-toggle" aria-label="Zobrazit heslo">◉</button></div></div></div></section><section class="entry-form-panel"><div class="professional-form entry-form-fields"><div class="run-form-time-fields"><label class="run-form-unit-field"><span class="duration-unit-label">Minuty</span><input type="number" value="30"></label><label class="run-form-unit-field"><span class="duration-unit-label">Sekundy</span><input type="number" value="15"></label></div></div></section></main></html>');
   await page.addStyleTag({content:css});
   const input=await page.locator('#pw').boundingBox(),button=await page.locator('.auth-password-toggle').boundingBox();
   assert.ok(button.width>=44&&button.height>=44);
   assert.ok(button.x+button.width<=input.x+input.width+1);
   assert.ok(await page.locator('#pw').evaluate(e=>parseFloat(getComputedStyle(e).paddingRight)>=50));
   assert.ok(await page.getByText('Minuty',{exact:true}).isVisible());
   assert.ok(await page.getByText('Sekundy',{exact:true}).isVisible());
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('team member metrics are centered and filters have no enclosing card; help and route data fit narrow screens',async()=>{
 const Profile=require('../app/components/RouteElevationProfile').default;
 const Rules=require('../app/components/RunningPointsRules').default;
 const person=render(Row,{person:{uid:'u',name:'Radek',km:5,count:1,pace:6,minutes:30,rank:1},type:'běh',mine:true});
 const profile=render(Profile,{samples:[{distanceKm:0,elevation:247,lat:49,lon:18},{distanceKm:8.9,elevation:307,lat:49.01,lon:18.01}],min:247,max:307,gain:176,onSelect:()=>{}});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  for(const width of [320,360,393])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html data-theme="'+theme+'"><main class="container team-detail-page"><section class="team-performance-controls"><div class="results-main-tabs team-period-tabs"><button>Tento týden</button><button>Tento měsíc</button><button>Celkem</button></div></section><section class="unified-results"><div class="unified-results-list results-compact-list">'+person+'</div></section>'+'<article class="tile route-card"><div class="route-visualization"><dl class="route-compact-stats route-live-stats"><div><dt>Vzdálenost</dt><dd>8,9 km</dd></div><div><dt>Stoupání</dt><dd>+176 m</dd></div><div><dt>Nadm. výška</dt><dd>247–307 m</dd></div></dl>'+profile+'</div></article>'+render(Rules,{})+'</main></html>');
   await page.addStyleTag({content:css});
   const card=await page.locator('.results-person').boundingBox(),grid=await page.locator('.results-person .app-metric-grid').boundingBox();
   assert.ok(Math.abs(card.x+card.width/2-grid.x-grid.width/2)<2,'team metrics centered '+theme);
   const cells=await page.locator('.results-person .app-metric').evaluateAll(nodes=>nodes.map(e=>e.getBoundingClientRect().width));
   assert.ok(Math.abs(cells[0]-cells[1])<1);
   const group=await page.locator('.results-main-tabs').evaluate(e=>({border:getComputedStyle(e).borderTopWidth,padding:getComputedStyle(e).paddingTop,bg:getComputedStyle(e).backgroundColor}));
   assert.equal(group.border,'0px');assert.equal(group.padding,'0px');assert.equal(group.bg,'rgba(0, 0, 0, 0)');
   await page.locator('.running-points-rules').evaluate(e=>e.open=true);
   assert.match(await page.locator('.running-rules-deduction').textContent(),/10 % bodů/);
   assert.ok(await page.locator('.running-points-rules').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   assert.ok(await page.locator('.route-live-stats dd').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16));
   assert.equal(await page.locator('.route-live-stats dd').count(),3);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('shared comfort scale keeps labels readable and controls tappable at small widths',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 const person=render(Row,{person:{uid:'u',name:'Dlouhé jméno účastníka',km:123.45,count:32,pace:6.25,minutes:1234,rank:1},type:'běh',mine:true});
 try {
  const page=await browser.newPage();
  for(const width of [320,360,393,768])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container unified-results">'+person+'<p class="chart-hint">Výsledky zahrnují všechny zaznamenané aktivity.</p><div class="results-main-tabs"><button aria-pressed="true">Jednotlivci</button><button>Já</button><button>Týmy</button></div><div class="entry-form-panel"><div class="run-form-heading"><div><h3>Upravit aktivitu</h3></div><button class="run-form-close">×</button></div><div class="professional-form entry-form-fields"><label class="professional-form-field"><span>Popis <small>volitelné</small></span><input type="text"></label><button class="run-primary-button">Uložit změny</button></div></div><div class="settings-notification-copy"><small>Připomínka dnešního tréninku.</small></div></main></html>');
   await page.addStyleTag({content:css});
   for(const selector of ['.chart-hint','.app-metric-heading','.professional-form-field small','.settings-notification-copy small']){
    const font=await page.locator(selector).first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
    assert.ok(font>=14,theme+' '+width+' '+selector+' '+font);
   }
   for(const selector of ['.results-main-tabs button','.run-primary-button','.run-form-close']){
    const box=await page.locator(selector).first().boundingBox();assert.ok(box.height>=44,theme+' '+selector);
   }
   const value=await page.locator('.app-metric-value').first().evaluate(e=>parseFloat(getComputedStyle(e).fontSize));
   assert.ok(value>=20);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),theme+' '+width);
  }
 }finally{await browser.close();}
});


test('menu tiles accommodate enlarged text and photo navigation preserves all original controls',async()=>{
 const Viewer=require('../app/components/PhotoViewer').default;
 const props={url:'https://example.test/photo.jpg',onClose:()=>{},onMove:()=>{},onDelete:()=>{}};
 const photo=render(Viewer,props);
 assert.match(photo,/Předchozí fotografie/);assert.match(photo,/Další fotografie/);
 assert.match(photo,/Přiblížit fotografii/);assert.match(photo,/Oddálit fotografii/);assert.match(photo,/Smazat fotografii/);assert.match(photo,/Zavřít fotografii/);
 assert.doesNotMatch(render(Viewer,{...props,canNavigate:false}),/Další fotografie/);
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:600}});
  for(const size of [16,20,24]){
   await page.setContent('<html data-theme="white" style="font-size:'+size+'px"><body><div class="site-sidebar-overlay"><nav class="site-sidebar-panel"><div class="site-sidebar-groups"><section class="site-sidebar-section"><h2>Moje aktivita</h2><div class="site-sidebar-grid">'+['Tréninkový plán','Doporučené trasy','Moje záznamy'].map(label=>'<button class="site-sidebar-item"><svg width="22" height="22"></svg><span class="sidebar-item-label">'+label+'</span></button>').join('')+'</div></section></div></nav></div></body></html>');
   await page.addStyleTag({content:css});
   await page.locator('.site-sidebar-panel').evaluate(require('../app/lib/sidebarGeometry').measureSidebarTiles);
   assert.ok(await page.locator('.site-sidebar-item').evaluateAll(nodes=>nodes.every(e=>e.scrollHeight<=e.clientHeight+2)));
   assert.ok(await page.locator('.site-sidebar-item').evaluateAll(nodes=>Math.max(...nodes.map(e=>e.getBoundingClientRect().height))-Math.min(...nodes.map(e=>e.getBoundingClientRect().height))<2));
  }
  await page.setContent(photo);await page.addStyleTag({content:css});await page.locator('dialog').evaluate(e=>e.showModal());
  assert.equal(await page.locator('.shared-photo-toolbar button').count(),6);
  assert.ok(await page.locator('.shared-photo-toolbar button').evaluateAll(nodes=>nodes.every(e=>{const r=e.getBoundingClientRect();return r.width>=44&&r.height>=44&&r.right<=innerWidth+1;})));
 }finally{await browser.close();}
});


test('all navigation groups share the same tile geometry',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const page=await browser.newPage({viewport:{width:320,height:600}});
 for(const size of [16,20,24]){
  await page.setContent('<html data-theme="white" style="font-size:'+size+'px"><body><nav class="site-sidebar-panel"><div class="site-sidebar-groups">'+[['Tréninkový plán','Moje záznamy','Můj pokrok'],['Týmy','Výzvy a akce','Výsledky'],['Doporučené trasy','Moje galerie','Počasí'],['O projektu','Nastavení','Administrace']].map(labels=>'<section class="site-sidebar-section"><div class="site-sidebar-grid">'+labels.map(label=>'<button class="site-sidebar-item"><svg width="22" height="22"></svg><span class="sidebar-item-label">'+label+'</span></button>').join('')+'</div></section>').join('')+'</div></nav></body></html>');
  await page.addStyleTag({content:css});
  await page.locator('.site-sidebar-panel').evaluate(require('../app/lib/sidebarGeometry').measureSidebarTiles);
  const sizes=await page.locator('.site-sidebar-item').evaluateAll(nodes=>nodes.map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height,scroll:e.scrollHeight,client:e.clientHeight})));
  assert.ok(sizes.every(s=>Math.abs(s.h-sizes[0].h)<1&&Math.abs(s.w-sizes[0].w)<1&&s.scroll<=s.client+2));
 }
 }finally{await browser.close();}
});


test('GPS metrics keep the distance label intact on narrow displays',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const page=await browser.newPage();
 for(const width of [320,360,393]){
  await page.setViewportSize({width,height:800});
  await page.setContent('<html data-theme="dark"><main class="container"><section class="run-form-panel entry-form-panel"><section class="activity-recorder"><div data-metric-layout="row" class="activity-recorder-metrics">'+render(Metric,{tone:'distance',label:'Vzdálenost',value:'0',unit:'km'})+render(Metric,{tone:'time',label:'Čas',value:'0:00'})+render(Metric,{tone:'pace',label:'Tempo',value:'—'})+'</div></section></section></main></html>');
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.activity-recorder-metrics .app-metric-heading > span:not(.app-metric-icon)').evaluateAll(nodes=>nodes.every(e=>{const cell=e.closest('.app-metric').getBoundingClientRect(),r=e.getBoundingClientRect();return e.scrollWidth<=e.clientWidth+1&&r.left>=cell.left-1&&r.right<=cell.right+1;})));
 }
 }finally{await browser.close();}
});


test('account photo stays circular and weather refresh stays aligned across mobile widths and themes',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  for(const width of [320,360,393,768])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container profile-page"><section class="tile settings-avatar"><button class="activity-avatar user-avatar settings-avatar-preview"><svg width="20" height="20"></svg></button><div class="settings-avatar-copy"><h3>Profilová fotografie</h3><p>Fotografie se zobrazuje u tvých aktivit.</p><label class="avatar-upload-button">Změnit fotografii</label><small>Před uložením uprav výřez.</small></div></section><section class="tile"><div class="profile-email-row"><div><strong>E-mail</strong><span>velmi.dlouha.adresa.uzivatele@example.test</span></div></div><div class="settings-password-grid"><div class="auth-password-field"><label for="pw">Nové heslo</label><div class="auth-password-control"><input id="pw" type="password"><button class="auth-password-toggle">◉</button></div></div></div></section><section class="tile weather-card weather-card-improved"><div class="weather-location-selector"><button>Dolní Lhota</button><button><svg width="16" height="16"></svg><span class="weather-location-label">Moje poloha (GPS)</span></button><button class="ui-icon-button weather-refresh-button">↻</button></div></section></main></html>');
   await page.addStyleTag({content:css});
   const avatar=await page.locator('.settings-avatar-preview').boundingBox();
   assert.ok(Math.abs(avatar.width-avatar.height)<1,theme+' '+width+' avatar '+JSON.stringify(avatar));
   assert.ok(await page.locator('.settings-avatar-preview').evaluate(e=>getComputedStyle(e).borderRadius==='50%'));
   const controls=await page.locator('.weather-location-selector button').evaluateAll(nodes=>nodes.map(e=>{const r=e.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};}));
   assert.ok(controls.every(e=>Math.abs(e.y-controls[0].y)<1&&Math.abs(e.h-controls[0].h)<1&&e.h>=44),theme+' '+width+' '+JSON.stringify(controls));
   assert.ok(Math.abs(controls[0].w-controls[1].w)<1);
   assert.ok(controls[2].w>=44);
   assert.ok(await page.locator('.profile-email-row span').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('form placeholders and responsive avatar crop remain readable at narrow widths',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  for(const width of [280,320,360,393])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:700});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container"><div class="professional-form"><input placeholder="Název výzvy"><textarea placeholder="Popis výzvy"></textarea><select><option>Celé období</option></select></div><div class="results-search"><input placeholder="Najít účastníka"></div></main><dialog class="avatar-crop-dialog" open><h2>Uprav profilovou fotku</h2><p>Kruh ukazuje výsledný výřez.</p><div class="avatar-crop-frame"><img alt="" style="width:200%;height:100%;left:75%;top:50%;transform:translate(-50%,-50%)"></div><div class="avatar-crop-actions"><button class="tile-button">Zrušit</button><button class="tile-button">Uložit fotografii</button></div></dialog></html>');
   await page.addStyleTag({content:css});
   assert.ok(await page.locator('.professional-form input').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=16&&getComputedStyle(e,'::placeholder').opacity==='1'));
   assert.ok(await page.locator('.professional-form input').evaluate(e=>e.getBoundingClientRect().height>=44));
   const frame=await page.locator('.avatar-crop-frame').boundingBox(),dialog=await page.locator('.avatar-crop-dialog').boundingBox(),image=await page.locator('.avatar-crop-frame img').boundingBox();
   assert.ok(Math.abs(frame.width-frame.height)<1);
   assert.ok(frame.x>=dialog.x-1&&frame.x+frame.width<=dialog.x+dialog.width+1);
   assert.ok(Math.abs(image.width/frame.width-2)<.03);
   assert.ok(await page.locator('.avatar-crop-actions button').evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=44)));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('visual hierarchy distinguishes navigation tabs, secondary filters and sport tiles without losing actions',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  for(const width of [320,360,393,768])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><header class="site-navbar is-visible"><div class="site-navbar-inner"><button class="site-navbar-button">⌂</button><span>Výsledky</span><button class="site-navbar-button">☰</button></div></header><main class="container team-detail-page unified-results"><button class="ui-icon-button team-back-button">←</button><div class="activity-type-selector"><button aria-pressed="true">Běh</button><button>Chůze</button></div><div class="results-main-tabs results-scope-tabs"><button aria-pressed="true">Jednotlivci</button><button>Já</button><button>Týmy</button></div><div class="results-main-tabs results-ranking-tabs"><button aria-pressed="true">Kilometry</button><button>Tempo</button><button>Abecedně</button></div><div class="results-context-row"><p class="results-context">Všichni účastníci · Celé období</p><div class="results-inline-actions"><button class="run-secondary-button results-pdf-button ui-quiet-action">PDF celkových výsledků</button><button class="ui-icon-button results-refresh-button">↻</button></div></div><div class="tile date-filter"><label class="date-field">Od data<input type="date"></label><label class="date-field">Do data<input type="date"></label></div><div class="results-main-tabs team-period-tabs"><button>Tento týden</button><button aria-pressed="true">Tento měsíc</button><button>Celkem</button></div></main></html>');
   await page.addStyleTag({content:css});
   const style=selector=>page.locator(selector).first().evaluate(e=>{const s=getComputedStyle(e);return {bg:s.backgroundColor,border:s.borderTopWidth,shadow:s.boxShadow,weight:Number(s.fontWeight),height:e.getBoundingClientRect().height};});
   const activeTab=await style('.results-scope-tabs button'),inactiveTab=await style('.results-scope-tabs button:nth-child(2)'),activeFilter=await style('.results-ranking-tabs button'),inactiveFilter=await style('.results-ranking-tabs button:nth-child(2)'),sport=await style('.activity-type-selector button');
   assert.equal(activeTab.bg,'rgba(0, 0, 0, 0)');assert.equal(inactiveTab.bg,activeTab.bg);assert.equal(activeTab.border,'0px');assert.notEqual(activeTab.shadow,inactiveTab.shadow);
   assert.equal(inactiveFilter.bg,'rgba(0, 0, 0, 0)');assert.notEqual(activeFilter.bg,inactiveFilter.bg);assert.ok(activeFilter.weight>inactiveFilter.weight);
   assert.notEqual(sport.border,'0px');
   for(const selector of ['.results-scope-tabs button','.results-ranking-tabs button','.team-period-tabs button','.results-inline-actions button','.team-back-button']){
    assert.ok(await page.locator(selector).evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=44)),theme+' '+width+' '+selector);
   }
   const back=await page.locator('.team-back-button').boundingBox(),nav=await page.locator('.site-navbar-inner').boundingBox();
   assert.ok(back.y>=nav.y+nav.height-1,theme+' '+width+' back button under navbar');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),theme+' '+width);
  }
 }finally{await browser.close();}
});


test('calendar day numbers and completion marks never overlap and chat remains reachable',async()=>{
 const Calendar=require('../app/components/ActivityCalendar').default;
 const now=new Date(),date=new Date(now.getFullYear(),now.getMonth(),1,12);
 const calendar=render(Calendar,{runs:[{id:'a',timestamp:date,km:123.45,minuty:60}],activityType:'běh'});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  for(const width of [320,360,393,768])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><div class="app-content-layer"><main class="container">'+calendar+'<div class="trainer-bulk-panel"><div><strong>5 dní</strong><span>Společný cíl pro vybrané dny</span></div><label>km / den<input type="number" value="10"></label><button class="progress-save">Naplánovat</button></div></main></div><button class="floating-chat" aria-label="Otevřít společný chat">Chat</button></body></html>');
   await page.addStyleTag({content:css});
   const cell=page.locator('.activity-month-calendar .done').first();
   assert.ok(await cell.evaluate(e=>{const day=e.querySelector('span').getBoundingClientRect(),value=e.querySelector('small').getBoundingClientRect(),mark=e.querySelector('svg').getBoundingClientRect();return day.bottom<=value.top+1&&value.bottom<=mark.top+1&&e.scrollWidth<=e.clientWidth+1;}),theme+' '+width);
   assert.ok(await page.locator('.trainer-calendar-day').evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=44)));
   assert.ok(await page.locator('.trainer-bulk-panel input').evaluate(e=>e.getBoundingClientRect().height>=44));
   const chat=await page.locator('.floating-chat').boundingBox();
   assert.ok(chat.width>=44&&chat.height>=44&&chat.x+chat.width<=width);
   if(width<=480)assert.ok(chat.width<=48.5);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),theme+' '+width);
  }
 }finally{await browser.close();}
});


test('notification permissions and forecast explanation use compact mobile layouts',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  for(const width of [320,360,393,768])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container settings-page"><section class="tile settings-notification-section"><h2>Upozornění</h2><div class="settings-notification-row settings-device-permission"><span class="settings-notification-copy"><strong>Upozornění v telefonu</strong><small>Povol oznámení mimo aplikaci.</small></span><button class="run-secondary-button">Povolit</button></div><label class="settings-notification-row"><span class="settings-notification-copy"><span class="settings-notification-title"><svg width="18" height="18"></svg>Chat v aplikaci</span><small>Nové zprávy při používání aplikace.</small></span><input type="checkbox" checked></label><label class="settings-notification-row"><span class="settings-notification-copy"><span class="settings-notification-title">Výzvy</span><small>Začátek a výsledky tvých výzev, změny účastníků u výzev, které pořádáš.</small></span><input type="checkbox"></label><div class="settings-notification-row settings-trainer-day-row"><span class="settings-notification-copy"><strong>Dnešní plán</strong><small>Připomínka dnešního tréninku.</small></span><select class="settings-time-input"><option>08:00</option></select><input type="checkbox"></div></section><section class="tile weather-card weather-card-improved"><div class="weather-current-grid"><div class="weather-current-main"><div class="weather-current-icon-block">Dolní Lhota</div><div class="weather-current-copy"><div class="weather-current-caption"><small>Aktuálně</small><button class="ui-icon-button weather-model-info" aria-label="Proč sněžení při 0,0 mm?" aria-haspopup="dialog">ⓘ</button></div><strong class="weather-temperature">−1°C</strong><span class="weather-description">Slabé sněžení</span><small>Pocitově −4°C</small></div></div></div><section class="weather-hour-section"><h3>Předpověď na 24 hodin</h3></section></section></main></html>');
   await page.addStyleTag({content:css});
   const permit=await page.getByRole('button',{name:'Povolit'}).boundingBox();
   assert.ok(permit.height>=44&&permit.width>=72);
   assert.ok(await page.locator('.settings-device-permission button').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&getComputedStyle(e).whiteSpace==='nowrap'));
   const rows=await page.locator('.settings-notification-row').evaluateAll(nodes=>nodes.map(e=>({border:getComputedStyle(e).borderLeftWidth,overflow:e.scrollWidth>e.clientWidth+1})));
   assert.ok(rows.every(r=>r.border==='0px'&&!r.overflow),theme+' '+width);
   const checks=await page.locator('label.settings-notification-row input').evaluateAll(nodes=>nodes.map(e=>e.getBoundingClientRect().right));
   assert.ok(Math.abs(checks[0]-checks[1])<1);
   const info=await page.locator('.weather-model-info').boundingBox();
   assert.ok(info.width>=44&&info.height>=44);
   assert.equal(await page.locator('.weather-model-dialog').count(),0);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),theme+' '+width);
  }
 }finally{await browser.close();}
});


test('feedback messages wrap with accessible dismissal at small widths',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({reducedMotion:"reduce"});
  for(const width of [280,320,393,768])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:600});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><div class="app-toast app-toast-error"><div class="app-toast-content" role="alert"><svg width="22" height="22"></svg><span>Záznam se nepodařilo uložit. Zkontroluj připojení k internetu a zkus to znovu.</span></div><button class="app-toast-close" aria-label="Zavřít oznámení">×</button></div></body></html>');
   await page.addStyleTag({content:css});
   const {toast,button}=await page.locator(".app-toast").evaluate(e=>{const box=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};};return {toast:box(e),button:box(e.querySelector(".app-toast-close"))};});
   assert.ok(toast.x>=0&&toast.x+toast.width<=width+1,theme+' '+width);
   assert.ok(button.width>=44&&button.height>=44&&button.x+button.width<=toast.x+toast.width+1,theme+" "+width+" "+JSON.stringify({toast,button}));
   assert.ok(await page.locator('.app-toast-content span').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&parseFloat(getComputedStyle(e).fontSize)>=14));
  }
 }finally{await browser.close();}
});


test('confirmation and loading states stay readable and tappable across appearances',async()=>{
 const Skeleton=require('../app/components/LoadingSkeleton').default;
 const markup=render(Skeleton,{count:2,label:"Načítám doporučené trasy…"});
 assert.match(markup,/Načítám doporučené trasy/);
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({reducedMotion:"reduce"});
  for(const width of [280,320,393,768])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setViewportSize({width,height:600});
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><main class="container">'+markup+'<div class="tile activity-empty-state"><strong>Žádné aktivity v tomto období</strong><p>Změň filtr nebo přidej novou aktivitu.</p></div></main><dialog open class="app-confirm-dialog"><h2>Smazat záznam</h2><p>Záznam i jeho fotografie budou trvale odstraněny.</p><div class="app-confirm-actions"><button class="run-secondary-button">Zrušit</button><button class="run-danger-button">Smazat záznam</button></div></dialog></body></html>');
   await page.addStyleTag({content:css});
   assert.ok(await page.locator('.app-confirm-actions button').evaluateAll(nodes=>nodes.every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1;})),theme+' '+width);
   assert.ok(await page.locator('.app-confirm-dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
   assert.ok(await page.locator('.loading-skeleton-label').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=14));
   assert.ok(await page.locator('.activity-empty-state p').evaluate(e=>parseFloat(getComputedStyle(e).fontSize)>=14&&getComputedStyle(e).opacity==='1'));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('secondary departure and delete controls are quieter than primary actions',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:780},reducedMotion:"reduce"});
  for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container challenge-detail-page"><section class="challenge-action-row"><button class="run-primary-button">Přidat se k výzvě</button></section><section id="ucastnici" class="tile">Účastníci</section><section class="tile challenge-results-section">Výsledky</section><section class="detail-secondary-actions"><button class="detail-quiet-action">Odejít z výzvy</button><button class="detail-quiet-action is-danger">Smazat výzvu</button></section></main></html>');
   await page.addStyleTag({content:css});
   assert.ok(await page.locator('.detail-secondary-actions').evaluate(e=>e.getBoundingClientRect().top>=document.querySelector('.challenge-results-section').getBoundingClientRect().bottom));
   assert.ok(await page.locator('.detail-quiet-action').evaluateAll(nodes=>nodes.every(e=>getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'&&e.getBoundingClientRect().height>=44&&e.scrollWidth<=e.clientWidth+1)));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('detail editing and draft discard stay secondary on small screens',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:780},reducedMotion:"reduce"});
  for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container challenge-detail-page"><section class="challenge-edit-card detail-edit-section"><button class="detail-quiet-action detail-edit-launch">Upravit výzvu</button></section><section class="run-form-panel entry-form-panel"><div class="professional-form entry-form-fields"><div class="run-form-actions run-form-actions-single"><button class="run-primary-button">Uložit aktivitu</button></div><button class="detail-quiet-action is-danger draft-discard-action">Zahodit rozepsaný záznam</button></div></section></main></html>');
   await page.addStyleTag({content:css});
   assert.ok(await page.locator('.detail-edit-section').evaluate(e=>getComputedStyle(e).borderTopWidth==='0px'&&getComputedStyle(e).boxShadow==='none'));
   assert.ok(await page.locator('.detail-edit-launch,.draft-discard-action').evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=44&&e.scrollWidth<=e.clientWidth+1)));
   assert.ok(await page.locator('.draft-discard-action').evaluate(e=>e.getBoundingClientRect().top>=document.querySelector('.run-primary-button').getBoundingClientRect().bottom));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  }
 }finally{await browser.close();}
});


test('themed calendar fits narrow screens and keeps selected and unavailable days distinct',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:680}});
  for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><dialog class="app-date-time-dialog"><div class="picker-heading"><h2>Datum a čas aktivity</h2><button class="picker-icon">×</button></div><div class="picker-month-nav"><button class="picker-icon">«</button><button class="picker-icon">‹</button><strong>Prosinec 2026</strong><button class="picker-icon">›</button><button class="picker-icon" disabled>»</button></div><div class="picker-days">'+['Po','Út','St','Čt','Pá','So','Ne'].map(d=>'<span class="picker-weekday">'+d+'</span>').join('')+Array.from({length:42},(_,i)=>'<button class="picker-day" aria-pressed="'+(i===12)+'" '+(i>12?'disabled':'')+'>'+(i%31+1)+'</button>').join('')+'</div><div class="picker-time"><label>Hodiny<input value="08"></label>:<label>Minuty<input value="30"></label></div><p class="picker-summary">13. 12. 2026 · 08:30</p><div class="picker-actions"><button class="run-secondary-button">Zrušit</button><button class="run-primary-button">Potvrdit</button></div></dialog></body></html>');
   await page.addStyleTag({content:css});
   await page.locator('dialog').evaluate(e=>e.showModal());
   assert.ok(await page.locator('dialog').evaluate(e=>e.getBoundingClientRect().width<=innerWidth&&e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().height<=innerHeight));
   assert.ok(await page.locator('.picker-day[aria-pressed=true]').evaluate(e=>getComputedStyle(e).boxShadow!=='none'));
   assert.ok(await page.locator('.picker-day:disabled').first().evaluate(e=>Number(getComputedStyle(e).opacity)<.6));
   assert.ok(await page.locator('.picker-actions button').evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=44)));
  }
 }finally{await browser.close();}
});


test('date fields, green selected day and primary confirmation have explicit contrasting colors',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:680}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'" style="--custom-field:#283b4c;--custom-ink:#fff;--custom-muted:#d9e3eb;--custom-accent:#83d9e9;--custom-button-ink:#17232b"><main class="container"><div class="professional-form entry-form-fields"><input value="Datum"><button class="app-date-time-field">13. 12. 2026</button></div></main><dialog class="app-date-time-dialog"><div class="picker-days"><button class="picker-day" aria-pressed="true">13</button><button class="picker-day" disabled>14</button></div><div class="picker-time picker-wheel-time"><div class="time-wheel"><div class="time-wheel-frame"><div class="time-wheel-selection"></div><div class="time-wheel-scroll">'+Array.from({length:60},(_,i)=>'<div class="time-wheel-option" data-selected="'+(i===27)+'">'+i+'</div>').join('')+'</div></div></div></div><div class="picker-actions"><button class="run-primary-button">Potvrdit</button></div></dialog></html>');
  await page.addStyleTag({content:css});await page.locator('dialog').evaluate(e=>e.showModal());
  assert.ok(await page.locator('.picker-actions .run-primary-button').evaluate(e=>{const s=getComputedStyle(e);return s.color!==s.backgroundColor&&s.opacity==='1';}));
  assert.ok(await page.locator('.picker-day[aria-pressed=true]').evaluate(e=>{const r=e.getBoundingClientRect();return getComputedStyle(e).borderTopWidth==='2px'&&Math.abs(r.width-r.height)<2;}));
  assert.ok(await page.locator('.time-wheel-scroll').evaluate(e=>{const row=e.querySelector('.time-wheel-option').getBoundingClientRect().height;e.scrollTop=27*row;return row===56&&Math.abs(e.scrollTop-27*row)<2&&e.scrollHeight>e.clientHeight;}));
  assert.ok(await page.locator('.time-wheel-frame').evaluate(e=>{const s=getComputedStyle(e);return s.borderTopWidth==='0px'&&s.backgroundColor==='rgba(0, 0, 0, 0)'&&e.getBoundingClientRect().height===168;}));
  assert.ok(await page.locator('dialog').evaluate(e=>{const day=getComputedStyle(e.querySelector('.picker-day[aria-pressed=true]')),wheel=getComputedStyle(e.querySelector('.time-wheel-selection')),number=getComputedStyle(e.querySelector('.time-wheel-option[data-selected=true]'));return day.backgroundColor===wheel.backgroundColor&&day.color===number.color&&day.borderTopColor===wheel.borderTopColor;}));
  assert.ok(await page.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().top>=0&&e.getBoundingClientRect().bottom<=innerHeight));
 }
 }finally{await browser.close();}
});


test('square calendar days and enlarged wheels fit mobile widths including six-week months',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage();
 for(const width of [320,360,384,430]){
  await page.setViewportSize({width,height:720});
  await page.setContent('<html><body><dialog class="app-date-time-dialog"><div class="picker-heading"><h2>Datum a čas aktivity</h2><button class="picker-icon">×</button></div><div class="picker-month-nav"><button>«</button><button>‹</button><strong>Srpen 2026</strong><button>›</button><button>»</button></div><div class="picker-days">'+['Po','Út','St','Čt','Pá','So','Ne'].map(d=>'<span class="picker-weekday">'+d+'</span>').join('')+Array.from({length:42},(_,i)=>'<button class="picker-day">'+(i%31+1)+'</button>').join('')+'</div><div class="picker-time picker-wheel-time">'+['Hodiny','Minuty'].map(label=>'<div class="time-wheel"><span class="time-wheel-label">'+label+'</span><div class="time-wheel-frame"><div class="time-wheel-selection"></div><div class="time-wheel-scroll">'+Array.from({length:60},(_,i)=>'<div class="time-wheel-option" data-selected="'+(i===27)+'">'+i+'</div>').join('')+'</div></div></div>').join('<span class="picker-time-colon">:</span>')+'</div><p class="picker-summary">13. 8. 2026 · 08:27</p><div class="picker-actions"><button class="run-secondary-button">Zrušit</button><button class="run-primary-button">Potvrdit</button></div></dialog></body></html>');
  await page.addStyleTag({content:css});await page.locator('dialog').evaluate(e=>e.showModal());
  assert.ok(await page.locator('.picker-day').evaluateAll(nodes=>nodes.every(e=>{const r=e.getBoundingClientRect();return Math.abs(r.width-r.height)<2;})));
  assert.ok(await page.locator('.time-wheel-scroll').evaluateAll(nodes=>nodes.every(e=>e.clientHeight===168&&e.clientWidth>=100)));
  assert.ok(await page.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().height<=innerHeight));
  const confirm=page.getByRole('button',{name:'Potvrdit'});await confirm.scrollIntoViewIfNeeded();assert.ok(await confirm.isVisible());
 }
 }finally{await browser.close();}
});

test('invalid time is red while calendar selection remains green',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:384,height:800}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><dialog class="app-date-time-dialog"><div class="picker-days"><button class="picker-day" aria-pressed="true">13</button></div><div class="picker-wheel-time" data-invalid="true"><div class="time-wheel-selection"></div><div class="time-wheel-option" data-selected="true">11</div></div><p class="picker-summary" data-invalid="true">Datum a čas nesmí být v budoucnosti.</p><div class="picker-actions"><button class="run-primary-button" disabled>Potvrdit</button></div></dialog></body></html>');
  await page.addStyleTag({content:css});await page.locator('dialog').evaluate(e=>e.showModal());
  assert.ok(await page.locator('dialog').evaluate(e=>{const day=getComputedStyle(e.querySelector('.picker-day')),wheel=getComputedStyle(e.querySelector('.time-wheel-selection')),number=getComputedStyle(e.querySelector('.time-wheel-option'));return day.backgroundColor!==wheel.backgroundColor&&day.color!==number.color&&wheel.backgroundColor==='rgb(251, 226, 228)'&&number.color==='rgb(148, 45, 59)';}));
  assert.ok(await page.getByRole('button',{name:'Potvrdit'}).isDisabled());
  await page.locator('.picker-wheel-time').evaluate(e=>e.dataset.invalid='false');
  assert.ok(await page.locator('dialog').evaluate(e=>getComputedStyle(e.querySelector('.picker-day')).backgroundColor===getComputedStyle(e.querySelector('.time-wheel-selection')).backgroundColor));
 }
 }finally{await browser.close();}
});


test('settings switches share a green on state and reminders fit narrow phones',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage();
 for(const width of [320,384,430])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setViewportSize({width,height:780});
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container settings-page"><section class="tile settings-notification-section"><label class="settings-notification-row"><span class="settings-notification-copy"><strong>Výzvy</strong><small>Začátek a výsledky tvých výzev.</small></span><input class="app-setting-switch" role="switch" type="checkbox" checked></label><div class="settings-notification-row settings-trainer-day-row"><span class="settings-notification-copy"><strong>Zítřejší plán</strong><small>Připomínka zítřejšího tréninku.</small></span><button class="app-date-time-field settings-time-input">08:00</button><input class="app-setting-switch" role="switch" type="checkbox" aria-label="Připomínka"></div></section><section class="tile appearance-settings"><label class="appearance-background"><span>Animace počasí</span><input class="app-setting-switch" role="switch" type="checkbox" checked></label></section></main></html>');
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.app-setting-switch').evaluateAll(nodes=>nodes.every(e=>{const r=e.getBoundingClientRect();return r.width===48&&r.height===28;})));
  assert.ok(await page.locator('.app-setting-switch:checked').evaluateAll(nodes=>nodes.every(e=>getComputedStyle(e).backgroundColor==='rgb(220, 239, 226)')));
  assert.ok(await page.locator('.settings-notification-row').evaluateAll(nodes=>nodes.every(e=>e.scrollWidth<=e.clientWidth+1)));
  const reminder=page.getByRole('switch',{name:'Připomínka'});await reminder.check();assert.equal(await reminder.isChecked(),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 }finally{await browser.close();}
});

test('profile identity, collapsed password and avatar actions fit small screens',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:780}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container profile-page"><section class="tile profile-card"><div class="settings-avatar profile-avatar-row"><span class="activity-avatar user-avatar settings-avatar-preview"></span><div class="settings-avatar-copy"><h3>Dlouhá uživatelská přezdívka</h3><label class="avatar-upload-button">Změnit fotografii</label></div></div><label class="settings-field-label">Přezdívka<input value="Uživatel"></label><button class="run-primary-button settings-save-button" disabled>Uložit přezdívku</button><div class="profile-email-row"><div><strong>E-mail</strong><span>dlouha.adresa.uzivatele@example.test</span></div></div></section><details class="tile settings-password-section profile-password-disclosure"><summary class="settings-section-heading"><svg width="20" height="20"></svg><div><h2>Změna hesla</h2></div><svg width="18" height="18"></svg></summary><div class="settings-password-grid"><input type="password"></div></details></main><dialog class="avatar-crop-dialog"><div class="avatar-crop-actions"><button class="run-secondary-button">Zrušit</button><button class="run-primary-button">Uložit fotografii</button></div></dialog></html>');
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.profile-avatar-row').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&getComputedStyle(e).borderLeftWidth==='0px'));
  assert.equal(await page.locator('.profile-password-disclosure').evaluate(e=>e.open),false);
  await page.locator('.profile-password-disclosure summary').click();assert.equal(await page.locator('.profile-password-disclosure').evaluate(e=>e.open),true);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('dialog').evaluate(e=>e.showModal());assert.ok(await page.locator('.avatar-crop-actions .run-primary-button').evaluate(e=>{const s=getComputedStyle(e);return s.color!==s.backgroundColor;}));
 }
 }finally{await browser.close();}
});

test('logout is a full width high contrast non-destructive account action',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:780}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'" style="--custom-button-ink:#17232b;--custom-accent:#a8e4ed"><main class="container profile-page"><section class="profile-account-actions profile-session-actions"><button class="run-secondary-button profile-logout-button">Odhlásit se</button></section><section class="profile-account-actions profile-danger-zone detail-secondary-actions"><button class="profile-delete-account-button detail-quiet-action is-danger">Smazat účet</button></section></main></html>');
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.profile-logout-button').evaluate(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return Math.abs(r.width-e.parentElement.clientWidth)<2&&r.height>=50&&s.backgroundColor!=='rgba(0, 0, 0, 0)'&&s.color!==s.backgroundColor;}));
  assert.ok(await page.locator('.profile-delete-account-button').evaluate(e=>e.getBoundingClientRect().width<e.parentElement.clientWidth));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 }finally{await browser.close();}
});

test('choice dialogs and feedback status remain readable on mobile',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:680}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container"><button class="app-choice-field" data-empty="true">Vyber člena</button><div class="feedback-notice">Děkujeme za zpětnou vazbu.</div><div class="feedback-notice" data-error="true">Odeslání se nezdařilo.</div></main><dialog class="app-choice-dialog app-date-time-dialog"><div class="picker-heading"><h2>Nový správce týmu</h2><button class="picker-icon">×</button></div><div class="app-choice-options">'+Array.from({length:25},(_,i)=>'<button aria-pressed="'+(i===2)+'"><span>'+('Velmi dlouhá přezdívka člena týmu '+i)+'</span></button>').join('')+'</div></dialog></html>');
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.feedback-notice').evaluateAll(nodes=>getComputedStyle(nodes[0]).backgroundColor!==getComputedStyle(nodes[1]).backgroundColor));
  await page.locator('dialog').evaluate(e=>e.showModal());
  assert.ok(await page.locator('dialog').evaluate(e=>e.scrollWidth<=e.clientWidth+1&&e.getBoundingClientRect().height<=innerHeight));
  assert.ok(await page.locator('.app-choice-options button[aria-pressed=true]').evaluate(e=>getComputedStyle(e).backgroundColor==='rgb(220, 239, 226)'));
  assert.ok(await page.locator('.app-choice-options button').evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=48&&e.scrollWidth<=e.clientWidth+1)));
 }
 }finally{await browser.close();}
});

test('period filters and gallery summaries fit narrow screens with clear active states',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:780}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container myruns-page"><details class="activity-date-range app-period-disclosure" data-filtered="true" open><summary class="app-period-trigger"><svg width="18" height="18"></svg><div><strong>Období</strong><small>1. 12. 2026 – 31. 12. 2026</small></div><svg width="18" height="18"></svg></summary><div class="date-filter app-period-fields"><label>Od data<button class="app-date-time-field">1. 12. 2026</button></label><label>Do data<button class="app-date-time-field">31. 12. 2026</button></label></div></details><div class="results-filter-panel app-period-fields"><div class="results-filter-actions app-period-actions"><button>Zrušit filtry</button><button class="run-primary-button app-period-apply">Hotovo</button></div></div><div class="gallery-overview"><div><svg width="19" height="19"></svg><span>Načtené fotografie</span><strong>20</strong></div><div><svg width="19" height="19"></svg><span>Načtené záznamy s fotkami</span><strong>12</strong></div></div></main></html>');
  if(theme==='custom') await page.evaluate(variables=>{for(const [key,value] of Object.entries(variables))document.documentElement.style.setProperty(key,value);},customPalette('#251047').variables);
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.app-period-trigger').evaluate(e=>getComputedStyle(e).backgroundColor==='rgb(220, 239, 226)'&&e.getBoundingClientRect().height>=48));
  assert.ok(await page.locator('.app-date-time-field,.gallery-overview,.app-period-actions').evaluateAll(nodes=>nodes.every(e=>e.scrollWidth<=e.clientWidth+1)));
  assert.ok(await page.locator('.app-period-apply').evaluate(e=>{const s=getComputedStyle(e);return s.color!==s.backgroundColor;}));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 }finally{await browser.close();}
});

test('trainer controls and route management preserve clear hierarchy on narrow screens',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:720}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container trainer-page routes-page"><button class="trainer-bulk-toggle active">Zrušit výběr</button><article class="tile route-card"><details class="route-management-disclosure route-card-management"><summary>Správa trasy</summary><div class="route-admin-actions"><button>Upravit</button><button>Deaktivovat</button><button class="detail-quiet-action is-danger">Smazat</button></div></details></article></main><dialog><div class="trainer-day-modal"><div class="trainer-day-modal-actions"><button class="run-primary-button trainer-confirm-action">Naplánovat</button><button class="trainer-remove-action">Odebrat trénink</button></div></div></dialog></html>');
  if(theme==='custom') await page.evaluate(variables=>{for(const [key,value] of Object.entries(variables))document.documentElement.style.setProperty(key,value);},customPalette('#251047').variables);
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.trainer-bulk-toggle').evaluate(e=>getComputedStyle(e).backgroundColor==='rgb(220, 239, 226)'));
  assert.equal(await page.locator('.route-card-management').evaluate(e=>e.open),false);
  await page.locator('.route-card-management summary').click();assert.ok(await page.getByRole('button',{name:'Upravit'}).isVisible());
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('dialog').evaluate(e=>e.showModal());assert.ok(await page.locator('.trainer-confirm-action').evaluate(e=>{const s=getComputedStyle(e);return s.color!==s.backgroundColor&&e.getBoundingClientRect().height>=48;}));
 }
 }finally{await browser.close();}
});

test('compact routes keep chart and map, and trainer input uses one focusable field',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:780}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container routes-page"><article class="tile route-card"><div class="route-visualization route-visualization-compact"><dl class="route-compact-stats"><div><dt>Vzdálenost</dt><dd>8,9 km</dd></div><div><dt>Stoupání</dt><dd>+176 m</dd></div><div><dt>Nadm. výška</dt><dd>247–307 m</dd></div></dl><p class="route-compact-description">Popis trasy</p><div class="route-elevation-profile route-elevation-compact"><svg role="img"></svg></div><div class="route-map-shell"><div class="route-map"></div></div></div><button class="route-compact-detail">Detail trasy</button></article></main><dialog><div class="trainer-day-modal"><div class="trainer-km-field"><input type="number" placeholder="Např. 5"><b>km</b></div></div></dialog></html>');
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.route-compact-stats').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  assert.ok(await page.locator('.route-elevation-compact svg').evaluate(e=>e.getBoundingClientRect().height===50));
  assert.ok(await page.locator('.route-map-shell').evaluate(e=>e.getBoundingClientRect().height===130));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.locator('dialog').evaluate(e=>e.showModal());await page.locator('.trainer-km-field input').focus();
  assert.ok(await page.locator('.trainer-km-field input').evaluate(e=>{const s=getComputedStyle(e);return s.borderTopWidth==='0px'&&s.boxShadow==='none'&&s.outlineStyle==='none';}));
  assert.ok(await page.locator('.trainer-km-field').evaluate(e=>getComputedStyle(e).outlineStyle==='solid'&&e.scrollWidth<=e.clientWidth+1));
 }
 }finally{await browser.close();}
});

test('live route metrics remain compact and profile accepts touch in directory and detail',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:780}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container routes-page"><article class="route-card"><dl class="route-compact-stats route-live-stats" data-scrubbing="true"><div><dt>Bod na trase</dt><dd>3,23 km</dd></div><div><dt>Stoupání dosud</dt><dd>+58 m</dd></div><div><dt>Nadm. výška</dt><dd>256 m n. m.</dd></div></dl><div class="route-elevation-profile route-elevation-compact"><svg class="interactive-route-profile" role="slider" tabindex="0"></svg></div></article></main></html>');
  await page.addStyleTag({content:css});
  assert.ok(await page.locator('.route-live-stats').evaluate(e=>e.scrollWidth<=e.clientWidth+1));
  const active=await page.locator('.route-live-stats dd').evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return {color:s.color,background:s.backgroundColor,shadow:s.boxShadow,x:r.x,y:r.y,width:r.width,height:r.height};}));
  assert.ok(active.every(e=>e.background==='rgba(0, 0, 0, 0)'&&e.shadow==='none'),theme+' active values must have no tile');
  await page.locator('.route-live-stats').evaluate(e=>e.dataset.scrubbing='false');
  const idle=await page.locator('.route-live-stats dd').evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return {color:s.color,x:r.x,y:r.y,width:r.width,height:r.height};}));
  assert.ok(active.every((e,i)=>e.color!==idle[i].color&&e.x===idle[i].x&&e.y===idle[i].y&&e.width===idle[i].width&&e.height===idle[i].height),theme+' only the text color changes');
  assert.ok(await page.locator('.interactive-route-profile').evaluate(e=>getComputedStyle(e).pointerEvents!=='none'&&getComputedStyle(e).touchAction==='pan-y'));
 }
 }finally{await browser.close();}
});

test('route and result sorting share the same active and inactive styles',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:360,height:780}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><main class="container unified-results"><div class="results-main-tabs results-ranking-tabs"><button aria-pressed="true">Kilometry</button><button aria-pressed="false">Tempo</button></div></main><main class="container routes-page"><div class="routes-toolbar"><div class="routes-sort-toolbar"><button aria-pressed="true">Nejkratší</button><button aria-pressed="false">Nejdelší</button></div></div></main></body></html>');
  await page.addStyleTag({content:css});
  const styles=selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e);return {background:s.backgroundColor,color:s.color,border:s.borderTopColor,shadow:s.boxShadow,weight:s.fontWeight,radius:s.borderTopLeftRadius};}));
  assert.deepEqual(await styles('.routes-sort-toolbar button'),await styles('.results-ranking-tabs button'),theme);
 }
 }finally{await browser.close();}
});

test('route detail uses shared close button and equal map and GPX actions',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage();
 for(const width of [320,360,384,430])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setViewportSize({width,height:780});
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><button class="ui-icon-button app-close-button" id="reference">×</button><dialog class="route-detail-modal" style="width:100%;max-width:100%;box-sizing:border-box;padding:12px"><div class="route-detail-header"><div><h2>Trasa</h2></div><button class="ui-icon-button app-close-button" aria-label="Zavřít podrobnosti">×</button></div><div class="route-card-actions route-detail-actions"><a class="route-primary-action run-primary-button" href="#"><svg width="19" height="19"></svg><span>Mapy.com</span></a><a class="route-secondary-action run-secondary-button" href="#"><svg width="19" height="19"></svg><span>Stáhnout GPX</span></a></div></dialog></body></html>');
  await page.addStyleTag({content:css});
  await page.locator('dialog').evaluate(e=>e.showModal());
  const style=selector=>page.locator(selector).evaluate(e=>{const s=getComputedStyle(e);return {background:s.backgroundColor,border:s.borderTopColor,radius:s.borderTopLeftRadius};});
  assert.deepEqual(await style('.route-detail-header button'),await style('#reference'));
  const actions=await page.locator('.route-detail-actions a').evaluateAll(nodes=>nodes.map(e=>{const r=e.getBoundingClientRect();return {width:r.width,height:r.height,y:r.y,overflow:e.scrollWidth>e.clientWidth+1};}));
  assert.ok(actions.every(e=>e.height>=48&&!e.overflow)&&Math.abs(actions[0].width-actions[1].width)<1&&Math.abs(actions[0].height-actions[1].height)<1&&actions[0].y===actions[1].y,theme+' '+width);
 }
 }finally{await browser.close();}
});

test('shared close control has the same size, color and surface in ordinary dialogs and forms',async()=>{
 const CloseButton=require('../app/components/CloseButton').default;
 const close=label=>render(CloseButton,{label,onClick:()=>{},className:label==='Formulář'?'run-form-close':label==='Komentáře'?'social-modal-close':''});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:780}});
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body><main class="container"><div class="run-form-heading">'+close('Formulář')+'</div></main><dialog open class="social-modal-backdrop"><section class="social-modal"><header class="social-modal-header">'+close('Komentáře')+'</header></section></dialog><dialog open class="notification-panel"><header class="notification-panel-header">'+close('Upozornění')+'</header></dialog><dialog open class="route-detail-modal"><header class="route-detail-header">'+close('Trasa')+'</header></dialog><dialog open class="trainer-day-modal-overlay"><div class="trainer-day-modal"><header class="trainer-day-modal-header">'+close('Trenér')+'</header></div></dialog></body></html>');
  await page.addStyleTag({content:css});
  const controls=await page.locator('.app-close-button').evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e),r=e.getBoundingClientRect();return {width:r.width,height:r.height,color:s.color,background:s.backgroundColor,border:s.borderTopColor,radius:s.borderTopLeftRadius};}));
  assert.equal(controls.length,5);assert.ok(controls.every(e=>e.width===44&&e.height===44),theme);
  controls.forEach(e=>assert.deepEqual(e,controls[0],theme));
 }
 }finally{await browser.close();}
});

test('training goal editor uses shared field dimensions and full width save on phones',async()=>{
 const FormField=require('../app/components/FormField').default;
 const field=(label,value)=>render(FormField,{label,hint:'km',children:React.createElement('input',{type:'number',defaultValue:value})});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage();
 for(const width of [320,384,430])for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setViewportSize({width,height:780});
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container trainer-page"><section class="tile progress-goal-settings"><details class="training-goals-editor" open><summary class="training-goals-trigger"><span>Upravit cíle</span><svg width="18" height="18"></svg></summary><div class="progress-goal-inputs professional-form">'+field('Týdenní cíl',25)+field('Měsíční cíl',100)+'<button class="run-primary-button goal-save-action">Uložit cíle</button></div></details></section></main></html>');
  await page.addStyleTag({content:css});
  const fields=await page.locator('.progress-goal-inputs input').evaluateAll(nodes=>nodes.map(e=>{const r=e.getBoundingClientRect();return {width:r.width,height:r.height,y:r.y};}));
  assert.ok(fields.every(e=>e.height>=48)&&Math.abs(fields[0].width-fields[1].width)<1&&fields[0].y===fields[1].y,theme+' '+width);
  assert.ok(await page.locator('.goal-save-action').evaluate(e=>Math.abs(e.getBoundingClientRect().width-e.parentElement.clientWidth)<2));
  await page.locator('.progress-goal-inputs input').first().focus();
  assert.ok(await page.locator('.progress-goal-inputs input').first().evaluate(e=>getComputedStyle(e).boxShadow==='none'&&getComputedStyle(e).outlineStyle==='solid'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 }finally{await browser.close();}
});

test('sport pickers match across home trainer results and challenge forms in all appearances',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage({viewport:{width:320,height:780}});
 const picker='<div class="activity-picker"><div class="activity-type-selector" role="group"><button class="active" aria-pressed="true"><span class="activity-type-icon" data-sport="běh"></span><span>Běh</span></button><button aria-pressed="false"><svg class="activity-type-icon" data-sport="chůze"></svg><span>Chůze</span></button><button aria-pressed="false"><svg class="activity-type-icon" data-sport="dřepy"></svg><span>Dřepy</span></button></div><div class="activity-scroll-track" hidden><span></span></div></div>';
 for(const theme of ['white','dark','default','auto','weather','kids','custom']){
  await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><body>'+['home-page','trainer-page','statistics-page unified-results','challenges-page'].map((cls,i)=>'<main id="picker'+i+'" class="container '+cls+'">'+(i===3?'<section class="challenges-create professional-form">'+picker+'</section>':picker)+'</main>').join('')+'<main class="container"><div class="app-metric" data-metric-tone="count"><span class="app-metric-icon"><svg class="lucide-list-checks"></svg></span></div><h2 class="progress-section-title"><svg class="lucide-list-checks"></svg></h2></main></body></html>');
  await page.addStyleTag({content:css});
  const styles=selector=>page.locator(selector).evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e);return {background:s.backgroundColor,color:s.color,border:s.borderTopColor,shadow:s.boxShadow,weight:s.fontWeight,radius:s.borderTopLeftRadius,height:e.getBoundingClientRect().height};}));
  const reference=await styles('#picker0 .activity-type-selector button');
  for(const id of [1,2,3])assert.deepEqual(await styles('#picker'+id+' .activity-type-selector button'),reference,theme+' screen '+id);
  assert.ok(reference.every(s=>s.height>=48));
  assert.ok(await page.locator('.activity-scroll-track').evaluateAll(nodes=>nodes.every(e=>getComputedStyle(e).display==='none')));
  const colors=await page.locator('.lucide-list-checks').evaluateAll(nodes=>nodes.map(e=>getComputedStyle(e).color));
  assert.equal(colors[0],colors[1],theme);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
 }
 }finally{await browser.close();}
});

test('legal documents share one account card and standard back control on narrow screens',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage({viewport:{width:320,height:780}});
  for(const theme of ['white','dark','default','auto','weather','kids','custom']){
   await page.setContent('<html data-theme="'+(theme==='kids'?'white':theme)+'" data-appearance="'+theme+'"><main class="container profile-page"><section class="tile"><h2>Změna hesla</h2></section><nav class="tile legal-links-group"><a class="privacy-section-link" href="/privacy?from=profile"><svg width="20" height="20"></svg><span>Ochrana osobních údajů</span><svg width="18" height="18"></svg></a><a class="privacy-section-link" href="/terms?from=profile"><svg width="20" height="20"></svg><span>Podmínky používání</span><svg width="18" height="18"></svg></a></nav></main><main class="container privacy-page"><a class="app-back-control" href="/profile"><svg width="18" height="18"></svg>Zpět na můj účet</a><article class="tile privacy-card">Podmínky používání</article></main></html>');
   if(theme==='custom')await page.evaluate(variables=>{for(const [key,value] of Object.entries(variables))document.documentElement.style.setProperty(key,value);},customPalette('#251047').variables);
   await page.addStyleTag({content:css});
   const rows=await page.locator('.legal-links-group > a').evaluateAll(nodes=>nodes.map(e=>{const s=getComputedStyle(e),b=e.getBoundingClientRect();return {height:b.height,width:b.width,background:s.backgroundColor,border:s.borderTopWidth};}));
   assert.equal(rows.length,2);
   assert.ok(rows.every(x=>x.height>=48&&x.background==='rgba(0, 0, 0, 0)'),theme);
   assert.ok(Math.abs(rows[0].width-rows[1].width)<1,theme);
   assert.equal(rows[0].border,'0px');assert.equal(rows[1].border,'1px');
   assert.ok(await page.locator('.app-back-control').evaluate(e=>e.getBoundingClientRect().height>=44));
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),theme);
  }
 }finally{await browser.close();}
});


test('sport selector and community metrics preserve whole words at enlarged font sizes',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  const picker='<div class="activity-picker"><div class="activity-type-selector" role="group">'+['Běh','Chůze','Dřepy','Kliky'].map(label=>'<button aria-pressed="false"><svg class="activity-type-icon" width="25" height="25"></svg><span>'+label+'</span></button>').join('')+'</div></div>';
  const metrics=[['count','Sportovci',12],['distance','Vzdálenost','12,3'],['repetitions','Opakování',35]].map(([tone,label,value])=>render(Metric,{tone,label,value,unit:tone==='distance'?'km':undefined})).join('');
  for(const width of [320,360,393,480])for(const size of [16,20,24,28]){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html lang="cs" data-theme="dark" style="font-size:'+size+'px"><body><main class="container home-page">'+picker+'<article class="tile activity-card-modern community-pulse"><div class="progress-section-title"><h2>Dnešní pohyb Lhoty</h2></div><div class="activity-metrics" data-metric-layout="row">'+metrics+'</div></article></main></body></html>');
   await page.addStyleTag({content:css});
   const problems=await page.locator('.activity-type-selector > button > span:not(.activity-type-icon),.community-pulse .app-metric-heading > span:not(.app-metric-icon)').evaluateAll(nodes=>nodes.flatMap(e=>{
    const rect=e.getBoundingClientRect(),parent=e.closest('button,.app-metric').getBoundingClientRect(),style=getComputedStyle(e),range=document.createRange();range.selectNodeContents(e);
    const lines=Array.from(range.getClientRects());return lines.length!==1||rect.left<parent.left-1||rect.right>parent.right+1||e.scrollWidth>e.clientWidth+1||style.whiteSpace!=='nowrap'?[e.textContent]:[];
   }));
   assert.deepEqual(problems,[],width+'px / font '+size+'px');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+'px / font '+size+'px');
  }
 }finally{await browser.close();}
});

test('large-font dense cards preserve labels and allow additional rows',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
 const page=await browser.newPage();
 const metrics=[['distance','Vzdálenost','56,37','km'],['time','Čas','4:06:30'],['pace','Tempo','4′22″','/km']].map(([tone,label,value,unit])=>render(Metric,{tone,label,value,unit})).join('');
 for(const width of [320,360,393])for(const size of [16,24,28])for(const theme of ['white','dark','weather']){
  await page.setViewportSize({width,height:800});
  await page.setContent('<html lang="cs" data-theme="'+theme+'" style="font-size:'+size+'px"><main class="container"><article class="tile activity-card-modern"><div class="activity-metrics" data-metric-layout="row">'+metrics+'</div></article><section class="activity-recorder"><div class="activity-recorder-metrics" data-metric-layout="row">'+metrics+'</div><div class="activity-recorder-actions"><button class="run-primary-button gps-action gps-action-finish">Vytvořit záznam</button><button class="detail-quiet-action is-danger gps-discard-action">Zahodit měření</button></div></section><div class="route-visualization"><dl class="route-compact-stats"><div><dt>Vzdálenost</dt><dd>8,9 km</dd></div><div><dt>Stoupání</dt><dd>+176 m</dd></div><div><dt>Nadm. výška</dt><dd>247–307 m</dd></div></dl></div></main></html>');
  await page.addStyleTag({content:css});
  const bad=await page.locator('.app-metric-heading > span:not(.app-metric-icon),.route-compact-stats dt').evaluateAll(nodes=>nodes.filter(e=>{const r=document.createRange();r.selectNodeContents(e);return e.scrollWidth>e.clientWidth+1||(!e.textContent.includes(' ')&&r.getClientRects().length!==1);}).map(e=>({label:e.textContent,context:e.closest('.activity-recorder,.activity-card-modern,.route-visualization')?.className,width:e.clientWidth,scroll:e.scrollWidth})));
  assert.deepEqual(bad,[],width+' '+size+' '+theme);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' '+size+' '+theme);
  const primary=await page.locator('.gps-action-finish').boundingBox(),actions=await page.locator('.activity-recorder-actions').boundingBox();assert.ok(Math.abs(primary.width-actions.width)<2);
 }
 }finally{await browser.close();}
});


test('appearance choices remain readable with enlarged type',async()=>{
 const AppearanceSettings=require('../app/components/AppearanceSettings').default;
 const {DEFAULT_APPEARANCE}=require('../app/lib/appearance');
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{const page=await browser.newPage();for(const width of [320,360,393])for(const size of [16,24,28]){
  await page.setViewportSize({width,height:800});
  const settings=render(AppearanceSettings,{appearance:{...DEFAULT_APPEARANCE,theme:'dark'},onSave(){}});
  await page.setContent('<html lang="cs" data-theme="dark" data-appearance="dark" style="font-size:'+size+'px"><body><main class="container settings-page">'+settings+'</main></body></html>');await page.addStyleTag({content:css});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),width+' '+size);
  assert.ok(await page.locator('.appearance-preset > span:not(.appearance-preview)').evaluateAll(nodes=>nodes.every(e=>e.scrollWidth<=e.clientWidth+1)),width+' '+size);
 }}finally{await browser.close();}
});

test('GPS completion has its save action in the initial mobile viewport and its confirmation fits', async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  const metrics=render(Metric,{tone:'distance',label:'Vzdálenost',value:'4,52',unit:'km'})+render(Metric,{tone:'time',label:'Čas',value:'30′30″'});
  for(const width of [320,360,393])for(const theme of ['dark','white'])for(const font of [16,20]){
   await page.setViewportSize({width,height:640});
   await page.setContent('<html lang="cs" data-theme="'+theme+'" style="font-size:'+font+'px"><body><main class="container"><div style="height:180px"></div><div class="run-form-shell activity-entry-compact"><section class="run-form-panel entry-form-panel"><div class="run-form-heading"><div><h3>Dokončit běh</h3></div><button class="run-form-close">×</button></div><div class="professional-form entry-form-fields"><div class="measured-activity-summary" data-metric-layout="row">'+metrics+'</div><button class="run-secondary-button measured-details-toggle">Upravit údaje, přidat popis či fotky</button><div class="run-form-actions run-form-actions-single activity-entry-save"><button class="run-primary-button">Uložit aktivitu</button></div><button class="detail-quiet-action is-danger draft-discard-action">Zahodit rozepsaný záznam</button></div></section></div><div style="height:700px"></div></main></body></html>');
   await page.addStyleTag({content:css});
   await page.locator('.run-form-panel').evaluate(e=>e.scrollIntoView({block:'start'}));
   const save=await page.getByRole('button',{name:'Uložit aktivitu'}).boundingBox();
   assert.ok(save.y>=0&&save.y+save.height<=640,width+' '+theme+' '+font+' '+JSON.stringify(save));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   await page.evaluate(()=>{const d=document.createElement('dialog');d.className='app-confirm-dialog';d.innerHTML='<h2>Ukončit měření trasy?</h2><p>Po ukončení můžeš aktivitu uložit.</p><div class="app-confirm-actions"><button class="run-secondary-button">Pokračovat v měření</button><button class="run-primary-button">Ukončit měření</button></div>';document.body.appendChild(d);d.showModal();});
   assert.ok(await page.locator('.app-confirm-actions button').evaluateAll(nodes=>nodes.every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.right<=innerWidth+1&&e.scrollWidth<=e.clientWidth+1;})));
  }
 }finally{await browser.close();}
});

test('compact activity entry fits ordinary mobile screens and keeps save visible on short screens',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  const field=(label,content,cls='')=>'<label class="professional-form-field '+cls+'"><span>'+label+'</span>'+content+'</label>';
  const duration='<fieldset class="professional-form-field app-form-group activity-entry-duration"><legend class="professional-form-label">Celkový čas</legend><div class="run-form-time-fields">'+['Minuty','Sekundy'].map((l,i)=>'<label class="run-form-unit-field"><span class="duration-unit-label">'+l+'</span><input type="number" placeholder="'+(i?'s':'min')+'" value="'+(i?'25':'32')+'" aria-label="'+l+'"></label>').join('')+'</div></fieldset>';
  const values='<div class="activity-entry-values">'+field('Kilometry','<input type="number" value="4.52" aria-label="Vzdálenost v kilometrech">','activity-entry-distance')+duration+'</div>';
  for(const [width,height,font] of [[320,640,16],[360,640,16],[393,640,16],[360,440,20],[320,520,24]])for(const theme of ['dark','white']) {
   await page.setViewportSize({width,height});
   await page.setContent('<html lang="cs" data-theme="'+theme+'" style="font-size:'+font+'px"><body><main class="container"><div style="height:260px"></div><div class="run-form-shell activity-entry-compact"><section class="run-form-panel entry-form-panel"><div class="run-form-heading"><div><h3>Přidat běh</h3></div><button class="run-form-close">×</button></div><div class="professional-form entry-form-fields"><button class="run-secondary-button gps-form-launch">Změřit trasu pomocí GPS</button>'+values+'<div class="run-form-pace"><span>Vypočítané tempo</span><strong>7:10 /km</strong></div>'+field('Popis <small>volitelné</small>','<textarea class="run-form-description" rows="1" placeholder="Poznámka k aktivitě"></textarea>')+field('Datum a čas aktivity','<button class="app-date-time-field">20. 12. 2026 · 21:33</button>')+'<label class="run-form-upload">Přidat fotografie (max. 3)<input type="file"></label><div class="run-form-actions run-form-actions-single activity-entry-save"><button class="run-primary-button">Uložit aktivitu</button></div><button class="detail-quiet-action is-danger draft-discard-action">Zahodit rozepsaný záznam</button></div></section></div><div style="height:700px"></div></main></body></html>');
   await page.addStyleTag({content:css});
   await page.locator('.run-form-panel').evaluate(e=>e.scrollIntoView({block:'start',behavior:'instant'}));
   const save=page.getByRole('button',{name:'Uložit aktivitu'});
   const rect=await save.boundingBox();
   assert.ok(rect.y>=0&&rect.y+rect.height<=height,`save not visible ${width} ${height} ${font} ${theme} ${JSON.stringify(rect)}`);
   assert.equal(await save.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,'save must receive taps');
   assert.ok(await page.locator('.activity-entry-values input').evaluateAll(nodes=>nodes.every(e=>e.getBoundingClientRect().height>=44)));
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   if(font===16){
     const photo=await page.locator('.run-form-upload').boundingBox();
     assert.ok(photo.y>=0&&photo.y+photo.height<=rect.y+1,'standard form must fit without overlapping save '+width+' '+theme+' '+JSON.stringify([photo,rect]));
     const inputs=await page.locator('.activity-entry-values input').evaluateAll(nodes=>nodes.map(e=>e.getBoundingClientRect().y));
     assert.ok(Math.max(...inputs)-Math.min(...inputs)<2,'kilometres, minutes, seconds should share a row '+width+' '+theme+' '+JSON.stringify(inputs));
   }else{
     await page.locator('.run-form-description').evaluate(e=>{e.value='Dlouhý popis\n'.repeat(12);e.focus({preventScroll:true});});
     const after=await save.boundingBox();assert.ok(after.y>=0&&after.y+after.height<=height,'save must remain visible after optional content expands');
   }
  }
 }finally{await browser.close();}
});

test('empty challenges align the icon and multiline message with a real gap on mobile',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  const {Target,Users}=require('lucide-react');
  const icon=render(Target,{size:30,'aria-hidden':true});
  const teamIcon=render(Users,{size:30,'aria-hidden':true});
  const challengeSource=fs.readFileSync('app/challenges/page.tsx','utf8');
  assert.match(challengeSource,/className="tile teams-empty teams-empty--inline"><Target size=\{30\} aria-hidden="true"\/>/);
  for(const width of [320,360,393,768])for(const theme of ['white','dark','default','custom']){
   await page.setViewportSize({width,height:800});
   await page.setContent('<html lang="cs" data-theme="'+theme+'"><main class="container challenges-page"><section><div class="tile teams-empty teams-empty--inline">'+icon+'<strong>V tomto měsíci nejsou žádné plánované výzvy ani společné aktivity.</strong></div><div class="tile teams-empty">'+teamIcon+'<strong>Zatím nejsi členem žádného týmu</strong><p>Přidej se k existujícímu týmu nebo vytvoř vlastní.</p><button class="run-primary-button">Prohlédnout všechny týmy</button></div></section></main></html>');
   await page.addStyleTag({content:css});
   const card=page.locator('.teams-empty--inline'),i=await card.locator('svg').boundingBox(),t=await card.locator('strong').boundingBox(),c=await card.boundingBox();
   assert.ok(t.x-(i.x+i.width)>=11,`${width} ${theme}: gap`);
   assert.ok(Math.abs((i.y+i.height/2)-(t.y+t.height/2))<1,`${width} ${theme}: vertical centering`);
   assert.ok(Math.abs(i.width-30)<1,`${width} ${theme}: icon must not shrink`);
   assert.ok(t.x+t.width<=c.x+c.width,`${width} ${theme}: text fits`);
   assert.equal(await card.locator('strong').evaluate(el=>getComputedStyle(el).textAlign),'left');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${width} ${theme}: document overflow`);
   const team=page.locator('.teams-empty:not(.teams-empty--inline)');
   const teamText=await team.locator('strong').boundingBox(),teamSvg=await team.locator('svg').boundingBox();
   assert.ok(teamText.y-teamSvg.y-teamSvg.height>=9,`${width} ${theme}: team empty state separates icon and message`);
   assert.equal(await team.locator('button').evaluate(el=>el.getBoundingClientRect().height>=44),true);
  }
 }finally{await browser.close();}
});

test('scoring hints, colored menu icons and complete route description stay readable on phones', async () => {
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try {
  const page=await browser.newPage();
  const FormField=require('../app/components/FormField').default;
  const {RUN_POINT_FIELDS,RUN_POINTS}=require('../app/lib/runningPointsConfig');
  const {NAVIGATION_ITEMS}=require('../app/lib/navigation');
  const WeatherVisual=require('../app/components/WeatherVisual').default;
  const fields=RUN_POINT_FIELDS.map(({key,label,hint})=>render(FormField,{label,hint,className:'admin-point-field',children:React.createElement('input',{type:'number',defaultValue:RUN_POINTS[key]})})).join('');
  const buttons=NAVIGATION_ITEMS.map(({id,Icon,label})=>'<button class="site-sidebar-item" type="button">'+(id==='weather'?render(WeatherVisual,{type:'PARTLY_CLOUDY',size:22,className:'sidebar-weather-symbol'}):render(Icon,{size:22}))+'<span class="sidebar-item-label">'+label+'</span></button>').join('');
  for(const [width,size] of [[320,16],[393,16],[320,20]])for(const theme of ['white','dark','auto','weather','custom']){
   await page.setViewportSize({width,height:780});
   await page.setContent('<html data-theme="'+theme+'" '+(theme==='auto'?'data-auto-period="noc"':'')+' style="font-size:'+size+'px"><body><main class="container admin-page"><section class="tile"><form class="professional-form admin-points-form"><fieldset><legend>Body za vzdálenost</legend><div class="admin-point-fields">'+fields+'</div><div class="admin-points-example"><strong>Příklady bodů za trasu</strong><p>10 km: běh <b>58 bodů</b>, chůze <b>44 bodů</b></p></div></fieldset></form></section><article class="tile route-card"><p class="route-compact-description">'+('Dlouhý popis doporučené trasy vede lesem, mezi domy a pokračuje směrem k další obci. '.repeat(5))+'</p></article></main><nav class="site-sidebar-panel"><section class="site-sidebar-section"><div class="site-sidebar-grid">'+buttons+'</div></section></nav></body></html>');
   await page.addStyleTag({content:css});
   assert.ok(await page.locator('.admin-point-field').evaluateAll(nodes=>nodes.every(e=>{const label=e.querySelector('span'),input=e.querySelector('input'),hint=e.querySelector('small');const r=label.getBoundingClientRect(),i=input.getBoundingClientRect();return r.right<=i.left+1&&label.scrollWidth<=label.clientWidth+1&&hint.scrollWidth<=hint.clientWidth+1&&i.width>=48;})),theme+' '+width);
   assert.ok(await page.locator('.route-compact-description').evaluate(e=>{const s=getComputedStyle(e);return e.scrollHeight<=e.clientHeight+1&&e.clientHeight>parseFloat(s.lineHeight)*3&&e.scrollWidth<=e.clientWidth+1;}),theme+' '+width);
   assert.ok(await page.locator('.site-sidebar-item > svg').evaluateAll(nodes=>nodes.every(svg=>{
    const button=svg.parentElement, label=button.querySelector('.sidebar-item-label'), color=getComputedStyle(svg).color;
    button.classList.add('is-active');button.setAttribute('aria-current','page');
    const activeColor=getComputedStyle(svg).color;
    button.classList.remove('is-active');button.removeAttribute('aria-current');
    return color===activeColor&&color!==getComputedStyle(label).color;
   })),theme+' '+width);
   assert.ok(await page.locator('.sidebar-weather-symbol').evaluate(e=>{const r=e.getBoundingClientRect();return Math.abs(r.width-r.height)<1;}),theme+' '+width);
  }
 }finally{await browser.close();}
});

test('activity entry shows both GPS and manual entry with permanent unit labels on the first mobile view',async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
 try{
  const page=await browser.newPage();
  const field=(label,content,cls='')=>'<label class="professional-form-field '+cls+'"><span>'+label+'</span>'+content+'</label>';
  const unit=(name,unit,cls='activity-entry-unit-input')=>'<span class="'+cls+'"><input type="number" aria-label="'+name+'"><span class="activity-entry-unit" aria-hidden="true">'+unit+'</span></span>';
  const values='<div class="activity-entry-values">'+field('Vzdálenost',unit('Vzdálenost v kilometrech','km'),'activity-entry-distance')+'<fieldset class="professional-form-field app-form-group activity-entry-duration"><legend class="professional-form-label">Celkový čas</legend><div class="run-form-time-fields">'+unit('Minuty','min','run-form-unit-field activity-entry-unit-input')+unit('Sekundy','s','run-form-unit-field activity-entry-unit-input')+'</div></fieldset></div>';
  const {MapPin,Save,Footprints}=require('lucide-react');
  const picker='<div class="activity-entry-type-panel"><div class="activity-picker"><div class="activity-type-selector" role="group">'+['Běh','Chůze','Dřepy','Kliky'].map((name,i)=>'<button aria-pressed="'+(i===0)+'" class="'+(i===0?'active':'')+'">'+render(Footprints,{size:25})+'<span>'+name+'</span></button>').join('')+'</div><div class="activity-scroll-track"><span></span></div></div></div>';
  const form='<main class="container"><div class="run-form-shell activity-entry-compact"><dialog class="activity-entry-dialog activity-entry-dialog-form"><section class="run-form-panel entry-form-panel"><div class="run-form-heading"><h3>Přidat běh</h3><button class="run-form-close">×</button></div><div class="professional-form entry-form-fields"><div class="activity-entry-content">'+picker+'<button class="activity-entry-method activity-entry-method-gps">'+render(MapPin,{size:23})+'<span><strong>Změřit trasu mobilem</strong><small>Telefon změří trasu pomocí GPS.</small></span></button><div class="activity-entry-manual-heading"><strong>Aktivitu už mám změřenou</strong><small>Zadej údaje třeba z chytrých hodinek.</small></div>'+values+field('Popis <small>volitelné</small>','<textarea class="run-form-description" rows="1" placeholder="Poznámka k aktivitě"></textarea>')+field('Datum a čas aktivity','<button class="app-date-time-field">1. 1. 2027 · 14:21</button>')+'<label class="run-form-upload">Přidat fotografie (max. 3)<input type="file"></label></div><div class="activity-entry-footer"><button class="run-primary-button">'+render(Save,{size:18})+'Uložit aktivitu</button></div></div></section></dialog></div></main>';
  const trackCss=fs.readFileSync('app/activity-track.css','utf8');
  for(const [width,height] of [[320,640],[360,640],[393,720],[430,800]])for(const theme of ['white','dark','default','auto']){
   await page.setViewportSize({width,height});
   await page.setContent('<html lang="cs" data-theme="'+theme+'" '+(theme==='auto'?'data-auto-period="odpoledne"':'')+'><body>'+form+'</body></html>');
   await page.addStyleTag({content:css+trackCss});
   await page.locator('dialog').evaluate(el=>el.showModal());
   for(const selector of ['.activity-entry-method-gps','.activity-entry-manual-heading','.activity-entry-distance input','.activity-entry-footer .run-primary-button']){
    const el=page.locator(selector),r=await el.boundingBox();
    assert.ok(r.y>=0&&r.y+r.height<=height,'first view '+selector+' '+width+' '+theme+' '+JSON.stringify(r));
    assert.equal(await el.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true,selector+' appears without scrolling');
   }
   const gps=await page.locator('.activity-entry-method-gps').evaluate(e=>{
    const style=getComputedStyle(e),icon=getComputedStyle(e.querySelector('svg'));
    return {background:style.backgroundColor,justify:style.justifyContent,icon:icon.color,textAlign:getComputedStyle(e.querySelector('span')).textAlign};
   });
   assert.equal(gps.background,theme==='white'?'rgb(230, 243, 246)':'rgba(54, 217, 255, 0.15)',theme+' GPS button');
   assert.equal(gps.icon,theme==='white'?'rgb(6, 119, 115)':'rgb(98, 216, 209)');
   assert.equal(gps.justify,'center');
   assert.equal(gps.textAlign,'center');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
   for(const [label,value] of [['Vzdálenost v kilometrech','4.52'],['Minuty','32'],['Sekundy','25']])await page.getByLabel(label,{exact:true}).fill(value);
   const units=await page.locator('.activity-entry-unit').evaluateAll(elements=>elements.map(e=>{const r=e.getBoundingClientRect(),p=e.parentElement.querySelector('input').getBoundingClientRect();return {text:e.textContent,inside:r.x>=p.x&&r.right<=p.right&&r.y>=p.y&&r.bottom<=p.bottom,display:getComputedStyle(e).display};}));
   assert.deepEqual(units.map(r=>r.text),['km','min','s']);
   assert.ok(units.every(r=>r.inside&&r.display!=='none'));
   if(process.env.ENTRY_SCREENSHOT&&width===393&&theme==='default')await page.screenshot({path:process.env.ENTRY_SCREENSHOT});
  }
 }finally{await browser.close();}
});

test('pinch zoom keeps menus, date pickers and foreground dialogs within the visual viewport', async () => {
  const {bindVisibleViewport}=require('../app/lib/visibleViewport');
  const {measureSidebarTiles}=require('../app/lib/sidebarGeometry');
  const browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
  try {
    const context=await browser.newContext({viewport:{width:393,height:780},isMobile:true,hasTouch:true,deviceScaleFactor:2});
    const page=await context.newPage();
    const cdp=await context.newCDPSession(page);
    const button=(text,cls='run-secondary-button')=>'<button type="button" class="'+cls+'">'+text+'</button>';
    const calendar='<div class="picker-heading"><h2>Datum a čas aktivity</h2>'+button('×','picker-icon')+'</div><div class="picker-body"><div class="picker-calendar"><div class="picker-month-nav">'+button('«','picker-icon')+button('‹','picker-icon')+button('Leden 2027','calendar-month-trigger')+button('›','picker-icon')+button('»','picker-icon')+'</div><div class="picker-days">'+['Po','Út','St','Čt','Pá','So','Ne'].map(x=>'<span class="picker-weekday">'+x+'</span>').join('')+Array.from({length:35},(_,i)=>'<button class="picker-day" type="button" aria-pressed="'+(i===23)+'">'+(i%31+1)+'</button>').join('')+'</div></div><p class="picker-summary">24. 1. 2027 · 12:00</p></div><div class="picker-actions">'+button('Zrušit')+button('Potvrdit','run-primary-button')+'</div>';
    const form='<div class="entry-form-panel"><div class="run-form-heading"><h3>Upravit aktivitu</h3>'+button('×')+'</div><div class="entry-form-fields">'+Array.from({length:8},(_,i)=>'<label>Údaj '+i+'<input value="123"></label>').join('')+button('Uložit aktivitu','run-primary-button')+'</div></div>';
    const navigation='<div class="site-sidebar-header"><div class="site-sidebar-identity"><span class="site-sidebar-name">Dolní Lhota v pohybu</span></div>'+button('×','site-sidebar-icon-button')+'</div><div class="site-sidebar-groups"><section class="site-sidebar-section"><div class="site-sidebar-grid">'+['Domovská stránka','Moje záznamy','Tréninkový plán','Společné aktivity','Doporučené trasy','Administrace'].map(x=>'<button class="site-sidebar-item"><span class="sidebar-item-label">'+x+'</span></button>').join('')+'</div></section></div>';
    await page.setContent('<html data-theme="white"><head><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"></head><body><main class="container" style="min-height:1800px"><div style="height:600px"></div><dialog class="app-date-time-dialog" id="date">'+calendar+'</dialog><dialog class="entry-form-dialog" id="form">'+form+'</dialog><dialog class="app-confirm-dialog" id="confirm"><h2>Uložit změny?</h2><p>Potvrď uložení změn.</p><div class="app-confirm-actions">'+button('Zrušit')+button('Potvrdit','run-primary-button')+'</div></dialog><dialog class="route-detail-modal" id="route"><header class="route-detail-header"><h2>Doporučená trasa</h2>'+button('×')+'</header><p>Popis trasy</p>'+button('Stáhnout GPX')+'</dialog></main><div class="site-sidebar-overlay" id="sidebar" style="display:none!important"><nav class="site-sidebar-panel">'+navigation+'</nav></div></body></html>');
    await page.addStyleTag({content:css});
    await page.addScriptTag({content:'window.bindVisibleViewport='+bindVisibleViewport.toString()+'; window.measureSidebarTiles='+measureSidebarTiles.toString()+';'});
    const open=async id=>page.evaluate(id=>{
      const element=document.getElementById(id);
      if(id==='sidebar'){
        element.style.removeProperty('display');
        window.disposeViewport=window.bindVisibleViewport(element,'sidebar-viewport');
        window.measureSidebarTiles(element.querySelector('nav'));
      }else{
        window.disposeViewport=window.bindVisibleViewport(element);
        element.showModal();
      }
    },id);
    const close=async id=>page.evaluate(id=>{
      window.disposeViewport();const element=document.getElementById(id);
      if(id==='sidebar')element.style.setProperty('display','none','important');else element.close();
    },id);
    const scale=async value=>{
      await cdp.send('Emulation.setPageScaleFactor',{pageScaleFactor:value});
      await page.waitForFunction(value=>Math.abs(window.visualViewport.scale-value)<.03,value);
      await page.waitForTimeout(70);
    };
    const fits=async (id,childSelector)=>page.evaluate(({id,childSelector})=>{
      const element=document.getElementById(id),child=childSelector?element.querySelector(childSelector):element;
      const r=child.getBoundingClientRect(),v=window.visualViewport;
      return {ok:r.left>=v.offsetLeft-2&&r.right<=v.offsetLeft+v.width+2&&r.top>=v.offsetTop-2&&r.bottom<=v.offsetTop+v.height+2,
        rect:{left:r.left,right:r.right,top:r.top,bottom:r.bottom},visual:{left:v.offsetLeft,top:v.offsetTop,width:v.width,height:v.height,scale:v.scale}};
    },{id,childSelector});
    const assertFits=async(id,child)=>{const bounds=await fits(id,child);assert.ok(bounds.ok,id+' '+JSON.stringify(bounds));};
    await open('sidebar');
    await scale(1.5);await assertFits('sidebar','nav');
    await scale(2);await assertFits('sidebar','nav');
    await page.locator('#sidebar .site-sidebar-panel').evaluate(element=>{element.scrollTop=element.scrollHeight;});
    assert.ok(await page.locator('#sidebar .site-sidebar-item').last().evaluate(node=>{const r=node.getBoundingClientRect(),p=node.closest('nav').getBoundingClientRect();return r.top>=p.top-2&&r.bottom<=p.bottom+2;}));
    await scale(3);await assertFits('sidebar','nav');
    await close('sidebar');
    for(const id of ['date','form','confirm','route']){
      await scale(1);await open(id);
      await scale(2);await assertFits(id);
      if(id==='date'){
        assert.equal(await page.locator('#date .picker-month-nav').evaluate(e=>getComputedStyle(e).gridTemplateColumns.split(' ').length),4);
        const selected=page.locator('#date .picker-day[aria-pressed=true]');
        assert.ok(await selected.evaluate(e=>e.scrollWidth<=e.clientWidth+2),'selected date remains readable');
      }
      if(id==='date'||id==='form'){
        const last=page.locator('#'+id+' button').last();
        await last.evaluate(e=>e.scrollIntoView({block:'nearest'}));
        assert.ok(await last.evaluate(e=>{const r=e.getBoundingClientRect(),d=e.closest('dialog').getBoundingClientRect();return r.bottom<=d.bottom+2&&r.top>=d.top-2&&r.left>=d.left-2&&r.right<=d.right+2;}),id+' final action accessible');
      }
      await scale(3);await assertFits(id);
      await scale(1);assert.equal(await page.locator('#'+id).getAttribute('data-viewport-zoomed'),null);
      await close(id);
    }
    await scale(2.5);
    await open('date');await assertFits('date');await close('date');
    await context.close();
  } finally {await browser.close();}
});
