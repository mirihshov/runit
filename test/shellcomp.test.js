'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
require(path.join(__dirname, '..', 'lib', 'commands.js'));
const SC = lib('shellcomp.js');

test('candidatos: comandos con el prefijo', () => {
  assert.deepEqual(SC.candidates('', '/se'), ['/set', '/setup']);
  assert.ok(SC.candidates('', '/s').includes('/set'));
});

test('candidatos: flags', () => {
  assert.ok(SC.candidates('', '-c').includes('-c'));
});

test('candidatos: argumentos de un comando', () => {
  assert.deepEqual(SC.candidates('/set', 'ret'), ['retries']);
});

test('candidatos: sin prefijo de Runit no devuelve nada (la shell sigue con sus archivos)', () => {
  assert.deepEqual(SC.candidates('', 'archivo'), []);
});

test('script: solo bash; otras shells no tienen script', () => {
  assert.match(SC.script('bash'), /complete -o default -F _rit_complete rit/);
  assert.match(SC.script('fish'), /solo bash/);
  assert.match(SC.script('zsh'), /solo bash/);
});

test('stripBashrc: quita la cabecera y la línea eval, y deja el resto', () => {
  const rc = path.join(home, '.bashrc');
  fs.writeFileSync(rc, 'export A=1\n\n# Autocompletado de rit\neval "$(rit --completion bash)"\nexport B=2\n');
  assert.equal(SC.stripBashrc(), true);
  assert.equal(fs.readFileSync(rc, 'utf8'), 'export A=1\n\nexport B=2\n');
  assert.equal(SC.stripBashrc(), false);
});

test('status: solo bash, y refleja si está en ~/.bashrc', () => {
  fs.writeFileSync(path.join(home, '.bashrc'), '');
  assert.equal(SC.status().bash.ok, false);
  fs.writeFileSync(path.join(home, '.bashrc'), 'eval "$(rit --completion bash)"\n');
  assert.equal(SC.status().bash.ok, true);
});
