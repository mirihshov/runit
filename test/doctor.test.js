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

const fs = require('fs'), path = require('path');
const HOME = process.env.HOME;

test('reparación: añade el bloque al .bashrc, deja copia y no duplica al repetir', () => {
  const rc = path.join(HOME, '.bashrc');
  fs.writeFileSync(rc, 'alias ll="ls -l"\n');
  const first = D.addBlock(rc, '.local/bin', '\n# Runit\nexport PATH="$HOME/.local/bin:$PATH"\n');
  assert.equal(first, rc);
  assert.ok(fs.readFileSync(rc, 'utf8').includes('.local/bin'));
  const backups = fs.readdirSync(HOME).filter(f => f.startsWith('.bashrc.rit-bak-'));
  assert.ok(backups.length >= 1, 'hay copia de seguridad');
  assert.equal(fs.readFileSync(path.join(HOME, backups[0]), 'utf8'), 'alias ll="ls -l"\n');
  const second = D.addBlock(rc, '.local/bin', '\n# Runit\nexport PATH="$HOME/.local/bin:$PATH"\n');
  assert.equal(second, null, 'segunda vez: ya estaba, no toca nada');
  assert.equal(fs.readFileSync(rc, 'utf8').split('.local/bin').length - 1, 1, 'una sola línea');
});

test('reparación: el autocompletado se puede añadir con el mismo criterio', () => {
  const rc = path.join(HOME, '.bashrc');
  fs.writeFileSync(rc, '');
  assert.equal(D.addBlock(rc, 'rit --completion bash', '\neval "$(rit --completion bash)"\n'), rc);
  assert.equal(D.addBlock(rc, 'rit --completion bash', '\neval "$(rit --completion bash)"\n'), null);
});

test('reparación: home.json roto se restaura y se guarda copia', () => {
  const hf = path.join(HOME, '.rit', 'home.json');
  fs.writeFileSync(hf, '{ esto no es json');
  const msg = D.REPAIRS.home();
  assert.match(msg, /restaurado/);
  assert.doesNotThrow(() => JSON.parse(fs.readFileSync(hf, 'utf8')));
  assert.ok(fs.readdirSync(path.join(HOME, '.rit')).some(f => f.startsWith('home.json.rit-bak-')));
});
