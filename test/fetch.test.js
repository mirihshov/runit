'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
require(path.join(__dirname, '..', 'lib', 'commands.js'));
const strip = s => s.replace(/\x1b\[[0-9;]*m/g, '');
const write = c => fs.writeFileSync(path.join(home, '.rit', 'home.json'), JSON.stringify(c));

test('fuente runit: muestra los módulos con su etiqueta', () => {
  write({ fetch: { source: 'runit' } });
  const txt = strip(lib('fetch.js').render().join('\n'));
  assert.match(txt, /Usuario/);
  assert.match(txt, /Memoria/);
});

test('fuente custom: muestra la salida de tu comando', () => {
  write({ fetch: { source: 'custom', command: 'echo hola-custom' } });
  assert.match(lib('fetch.js').render().join('\n'), /hola-custom/);
});

test('fuente custom sin comando: avisa, no falla', () => {
  write({ fetch: { source: 'custom', command: '' } });
  assert.match(strip(lib('fetch.js').render().join('\n')), /no hay comando/);
});

test('fuente custom con comando que falla: avisa, no falla', () => {
  write({ fetch: { source: 'custom', command: 'comando_que_no_existe_zz' } });
  assert.match(strip(lib('fetch.js').render().join('\n')), /falló|no hay/);
});

test('fuente fastfetch sin fastfetch instalado: avisa con la orden', () => {
  write({ fetch: { source: 'fastfetch' } });
  const saved = process.env.PATH; process.env.PATH = '/nonexistent-dir-zz';
  try { assert.match(strip(lib('fetch.js').render().join('\n')), /no está instalado/); }
  finally { process.env.PATH = saved; }
});

test('sanitize: conserva colores y cursor de composición, quita borrado de pantalla', () => {
  const { sanitize } = lib('fetch.js');
  assert.equal(sanitize('a\x1b[5Cb\x1b[2Jc\x1b[31md'), 'a\x1b[5Cbc\x1b[31md');
  assert.equal(sanitize('\x1b]8;;http://x\x07txt'), 'txt');
});

test('screenize: compone logo y datos lado a lado con movimientos de cursor', () => {
  const { screenize } = lib('fetch.js');
  const out = screenize('LOGO1\nLOGO2\nLOGO3\n\x1b[2A\x1b[10Ginfo', 30).map(l => l.replace(/\x1b\[[0-9;]*m/g, ''));
  assert.equal(out[1].trimEnd(), 'LOGO2    info');
  assert.equal(out.length, 3);
});

test('screenize: avanzar columnas no pisa lo que ya hay', () => {
  const { screenize } = lib('fetch.js');
  assert.equal(screenize('AB\n\x1b[1A\x1b[5CCD', 20)[0], 'AB   CD');
});
