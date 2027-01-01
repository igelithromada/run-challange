const fs = require('node:fs');
const assert = require('node:assert/strict');
const { test } = require('node:test');
const ts = require('typescript');

require.extensions['.ts'] = (module, filename) => {
  const { outputText } = ts.transpileModule(fs.readFileSync(filename, 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  });
  module._compile(outputText, filename);
};

const { normalizeAppearance, appearanceHour, isLightCustomColor, colorLuminance, customPreviewInk, timePeriod, weatherPalette } = require('../app/lib/appearance');

test('appearance normalizes older stored themes and validates custom colors', () => {
  assert.deepEqual(normalizeAppearance({ theme: 'white', customColor: '#892002', gradientEnabled: false }), {
    theme: 'light', customColor: '#892002', gradientEnabled: false,
  });
  assert.deepEqual(normalizeAppearance({ theme: 'unknown', customColor: '#invalid' }), {
    theme: 'default', customColor: '#36D1DC', gradientEnabled: true,
  });
});

test('time and weather palettes distinguish day, night, and changing conditions', () => {
  assert.deepEqual([0, 6, 8, 12, 17, 20].map(timePeriod),
    ['noc', 'svitani', 'rano', 'odpoledne', 'soumrak', 'noc']);
  const current = (type, isDay, wind) => ({ isDay, weatherCondition: { type }, wind: { speed: { value: wind } } });
  assert.equal(weatherPalette(current('CLOUDY', true, 16), 12), 'cloudy');
  assert.equal(weatherPalette(current('CLOUDY', false, 16), 12), 'cloudy-night');
  assert.equal(weatherPalette(current('SNOW', true, 10), 5), 'snow');
  assert.equal(weatherPalette(current('RAIN', false, 28), 12), 'rain-night');
  assert.equal(weatherPalette(current('CLEAR', undefined, 0), 22), 'night');
  assert.equal(weatherPalette(current('CLEAR', true, 30), 12), 'clear');
  assert.equal(weatherPalette(current('PARTLY_CLOUDY', true, 40), 12), 'partly');
  assert.equal(weatherPalette(current('PARTLY_CLOUDY', false, 40), 21), 'partly-night');
  assert.equal(weatherPalette(current('THUNDERSTORM', true, 44), 12), 'storm');
  assert.equal(weatherPalette({}, 12), null);
});


test('appearance uses Czech local time and chooses readable light controls for near-white shades', () => {
  assert.equal(appearanceHour(new Date('2026-11-29T12:00:00Z')), 13);
  assert.equal(appearanceHour(new Date('2026-07-29T11:00:00Z')), 13);
  for (const color of ['#ffffff', '#fdfcfc', '#f5f2ff']) assert.equal(isLightCustomColor(color), true);
  for (const color of ['#000000', '#221541']) assert.equal(isLightCustomColor(color), false);
});

test('custom swatch ink meets WCAG 4.5 contrast on a grid of 5832 colors', () => {
  const hex = n => n.toString(16).padStart(2, '0');
  for (let r=0;r<=255;r+=15) for (let g=0;g<=255;g+=15) for (let b=0;b<=255;b+=15) {
    const color='#'+hex(r)+hex(g)+hex(b);
    const a=colorLuminance(color), ink=colorLuminance(customPreviewInk(color));
    assert.ok((Math.max(a,ink)+.05)/(Math.min(a,ink)+.05)>=4.5,color);
  }
  assert.equal(customPreviewInk('#36d1dc'),'#17212b');
  assert.equal(customPreviewInk('#777777'),'#000000');
});


test('custom theme semantic icon colors maintain contrasting foregrounds even for vivid seeds',()=>{
 const {customPalette,colorLuminance}=require('../app/lib/appearance');
 const contrast=(a,b)=>(Math.max(colorLuminance(a),colorLuminance(b))+.05)/(Math.min(colorLuminance(a),colorLuminance(b))+.05);
 for(const seed of ['#ffff00','#fdca42','#ff00ff','#00ff00','#00ffff','#0000ff','#ff0000','#767676','#143958','#000000','#ffffff']){
  const {variables:v}=customPalette(seed);
  const icons=Object.entries(v).filter(([key])=>key.startsWith('--custom-icon-'));
  assert.equal(icons.length,15);
  for(const [key,color] of icons)for(const surface of ['--custom-card','--custom-inner','--custom-hover','--custom-selected','--custom-field','--custom-overlay','--custom-theme-color','--custom-end']){
   assert.ok(contrast(color,v[surface])>=3-1e-8,seed+' '+key+' '+surface);
  }
 }
});
