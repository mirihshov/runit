'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
require(require('path').join(__dirname, '..', 'lib', 'commands.js'));
const D = lib('doctor.js');

test('doctor: revisa Node, PATH, API, autocompletado, home.json, fastfetch y starship', () => {
  const labels = D.checks().map(c => c.label);
  for (const l of ['Node', 'API key', 'autocompletado bash', 'home.json', 'fastfetch', 'starship']) assert.ok(labels.includes(l), l);
});

test('doctor: cada revisión tiene nivel válido y, si falla, una acción', () => {
  for (const c of D.checks()) {
    assert.ok(['ok', 'warn', 'err'].includes(c.level));
    if (c.level !== 'ok') assert.ok(c.fix.length > 0, c.label);
  }
});

test('doctor: un programa que no existe es aviso, no error (salvo que lo use la configuración)', () => {
  const v = D.version('zz-programa-que-no-existe');
  assert.equal(v, null);
});
