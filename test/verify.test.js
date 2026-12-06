'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const { verify, programs, syntaxError } = lib('verify.js');

test('sintaxis: válida devuelve null, rota devuelve el motivo', () => {
  assert.equal(syntaxError('ls -la | grep foo'), null);
  assert.match(syntaxError('echo "hola'), /EOF|unexpected/i);
});

test('sintaxis: el resultado se reutiliza (caché)', () => {
  const a = syntaxError('echo "cache');
  assert.equal(syntaxError('echo "cache'), a);
});

test('programs: toma el primer programa de cada tramo, saltando VAR=, sudo y palabras clave', () => {
  assert.deepEqual(programs('sudo apt update && ls -la | grep foo'), ['apt', 'ls', 'grep']);
  assert.deepEqual(programs('FOO=1 nohup env bar --x; if true; then echo a; fi'), ['bar', 'true', 'echo']);
});

test('programs: ignora rutas y subshells', () => {
  assert.deepEqual(programs('./script.sh && $(pwd)'), []);
});

test('verify: marca programas que no existen sin bloquear', () => {
  const v = verify('zzqxnope_no_existe --x && ls');
  assert.equal(v.syntax, null);
  assert.deepEqual(v.missing, ['zzqxnope_no_existe']);
});
