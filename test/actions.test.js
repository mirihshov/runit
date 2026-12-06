'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
const A = lib('actions.js');
const { P } = lib('config.js');

test('extraer: «nota <texto>» dentro de un bloque rit es una acción note', () => {
  const acts = A.extractActions('Listo.\n```rit\nnota respóndeme más corto\n```');
  assert.equal(acts.length, 1);
  assert.equal(acts[0].type, 'note');
  assert.equal(acts[0].arg, 'respóndeme más corto');
});

test('extraer: «nota» sin texto no genera acción', () => {
  assert.equal(A.extractActions('```rit\nnota\n```').length, 0);
});

test('inspeccionar: muestra la preferencia con su archivo y pide confirmación (lvl 1)', () => {
  const it = A.inspectAction({ type: 'note', arg: 'prefiero español' });
  assert.equal(it.lvl, 1);
  assert.match(it.cmd, /recordar: prefiero español/);
  assert.deepEqual(it.act, { type: 'note', note: 'prefiero español' });
});

test('inspeccionar: una nota demasiado larga se bloquea', () => {
  assert.ok(A.inspectAction({ type: 'note', arg: 'x'.repeat(600) }).blocked);
});

test('ejecutar: escribe la línea en RIT.md y no la duplica', async () => {
  const r1 = await A.runAction({ type: 'note', note: 'uso Arch' });
  assert.equal(r1.code, 0);
  const r2 = await A.runAction({ type: 'note', note: 'uso Arch' });
  assert.match(r2.note, /ya estaba/);
  const lines = fs.readFileSync(P.notes, 'utf8').split('\n').filter(l => l === '- uso Arch');
  assert.equal(lines.length, 1);
  assert.ok(P.notes.startsWith(home));
});
