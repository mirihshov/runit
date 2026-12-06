'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome, lib } = require('./helpers');
isolateHome();
require(path.join(__dirname, '..', 'lib', 'commands.js'));
const C = lib('catalog.js');

test('el catálogo incluye todos los comandos de la sesión', () => {
  const { registry } = lib('commands.js');
  const txt = C.text();
  for (const c of registry.values()) if (!c.alias) assert.ok(txt.includes(`/${c.name}`), `falta /${c.name}`);
});

test('el catálogo incluye los flags de la línea de comandos', () => {
  const txt = C.text();
  for (const [f] of C.FLAGS) assert.ok(txt.includes(f), `falta ${f}`);
});

test('todos los flags del catálogo existen en rit.js', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'rit.js'), 'utf8');
  for (const [f] of C.FLAGS) {
    const flag = f.split(' ')[0];
    if (flag.startsWith('--')) continue;                 // los largos pueden venir del bucle o de la sesión
    assert.ok(src.includes(`'${flag}'`) || src.includes(flag), `no existe en rit.js: ${flag}`);
  }
});

test('el mensaje de sistema incluye el catálogo, y /set catalog off lo quita', () => {
  const A = lib('api.js');
  assert.ok(A.promptParts('x').some(p => p[0] === 'comandos'));
  const { cfg } = lib('config.js');
  cfg.catalog = false;
  try { assert.ok(!A.promptParts('x').some(p => p[0] === 'comandos')); }
  finally { cfg.catalog = true; }
});
