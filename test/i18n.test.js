'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome } = require('./helpers');
isolateHome();

// Cada cadena de __t('…') del código debe existir en las traducciones de inglés y esperanto.
const ROOT = path.join(__dirname, '..');
const files = [...fs.readdirSync(path.join(ROOT, 'lib')).filter(f => f.endsWith('.js') && f !== 'i18n.js').map(f => path.join(ROOT, 'lib', f)), path.join(ROOT, 'rit.js')];
const re = /__t\(\s*('(?:[^'\\\n]|\\.)*'|"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`)/g;
const keys = new Set();
for (const f of files) {
  const s = fs.readFileSync(f, 'utf8'); let m;
  while ((m = re.exec(s))) {
    if (m[1].startsWith('`') && m[1].includes('${')) continue;
    try { const v = (0, eval)(m[1]); if (typeof v === 'string' && v.trim().length > 1) keys.add(v); } catch {}
  }
}
const load = f => (new Function('module', fs.readFileSync(path.join(ROOT, 'lib', 'lang', f), 'utf8') + '; return module.exports;'))({ exports: {} });
const en = load('en.js'), eo = load('eo.js');

test('cada cadena de __t tiene traducción al inglés', () => {
  const missing = [...keys].filter(k => !(k in en));
  assert.deepEqual(missing, []);
});

test('cada cadena de __t tiene traducción al esperanto', () => {
  const missing = [...keys].filter(k => !(k in eo));
  assert.deepEqual(missing, []);
});
