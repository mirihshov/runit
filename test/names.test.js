'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const { PREFIX_OK, NAME } = lib('names.js');

test('el nombre del comando es rit', () => assert.equal(NAME, 'rit'));

test('prefijos válidos: un símbolo que no choca con el shell ni con Runit', () => {
  for (const p of ['/', ':', ',', '+', '@', '%', '.']) assert.ok(PREFIX_OK.test(p), p);
});

test('prefijos inválidos: letras, números, espacios y símbolos reservados', () => {
  for (const p of ['a', '1', ' ', '!', '?', '-', '~', '$', '#', '|', '&', '', '//']) assert.ok(!PREFIX_OK.test(p), JSON.stringify(p));
});
