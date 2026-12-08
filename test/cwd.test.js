'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), os = require('os'), path = require('path');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
const { safeCwd, ensureCwd } = lib('cwd.js');
const { xlog } = lib('exec.js');
const { P } = lib('config.js');

// Entra en una carpeta temporal, la borra y vuelve al cwd original al terminar.
function withDeletedCwd(fn) {
  const original = process.cwd();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rit-cwd-'));
  process.chdir(tmp);
  fs.rmSync(tmp, { recursive: true, force: true });
  try { return fn(); } finally { process.chdir(original); }
}

test('con la carpeta actual en uso, safeCwd devuelve esa carpeta', () => {
  assert.equal(safeCwd(), process.cwd());
});

test('si la carpeta actual fue borrada, safeCwd devuelve la personal sin lanzar error', () => {
  withDeletedCwd(() => {
    assert.throws(() => process.cwd(), /ENOENT/);             // así fallaba antes
    assert.equal(safeCwd(), os.homedir());
    assert.equal(process.cwd(), os.homedir());                // y el proceso queda en la carpeta personal
  });
});

test('ensureCwd avisa una vez de que la carpeta ya no existe', () => {
  assert.equal(ensureCwd(), false);
  withDeletedCwd(() => assert.equal(ensureCwd(), true));
});

test('registrar un comando recrea ~/.rit si fue borrada durante la sesión', () => {
  fs.rmSync(P.dir, { recursive: true, force: true });
  xlog({ decision: 'prueba' });
  assert.ok(fs.existsSync(path.join(P.dir, 'exec.log')));
});
