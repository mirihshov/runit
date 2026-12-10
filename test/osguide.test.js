'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome, lib, ROOT } = require('./helpers');
isolateHome();
const G = lib('osguide.js');
const { DEFAULTS } = lib('config.js');

test('hay una guía por sistema y cada una tiene su archivo en docs/es/os', () => {
  assert.equal(new Set(G.IDS).size, G.IDS.length);
  for (const id of G.IDS) {
    const f = path.join(ROOT, 'docs', 'es', 'os', id + '.md');
    assert.ok(fs.existsSync(f), id);
    assert.ok(G.guideText(id).startsWith('# Instalar Runit en'), id);
  }
});

test('sistema desconocido o vacío no devuelve guía', () => {
  assert.equal(G.guideText('solaris'), null);
  assert.equal(G.guideText(''), null);
  assert.equal(G.isOs('ARCH'), true);
});

test('Void no promete /schedule y Windows se documenta como WSL', () => {
  assert.match(G.guideText('void'), /xbps-install/);
  assert.match(G.guideText('void'), /no se pueden activar/);
  const win = G.guideText('windows');
  assert.match(win, /WSL/);
  assert.match(win, /PowerShell/);
});

test('las guías no usan negrita markdown dentro de una línea (el renderizador no la pinta)', () => {
  for (const id of G.IDS) assert.ok(!G.guideText(id).includes('**'), id);
});

test('el ajuste system existe, vacío por defecto', () => {
  assert.equal(DEFAULTS.system, '');
});

test('cada sistema tiene su icono Nerd Font (un glifo de área privada), sin repetir', () => {
  for (const o of G.OSES) assert.match(o.icon, /^[\uE000-\uF8FF]$/, o.id);
  assert.equal(new Set(G.OSES.map(o => o.icon)).size, G.OSES.length);
});
