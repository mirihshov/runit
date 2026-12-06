'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const api = lib('api.js');
let calls = 0;
const original = api.complete;
// chat.js toma complete al cargarse: el parche va antes de cargarlo.
api.complete = async (u, onTok) => {
  calls++;
  if (calls === 1) {
    const text = 'Mira:\n```sh\necho "hola\n```\nlisto';
    onTok(text);
    return { text, tokens: 3, cut: false };
  }
  return { text: '```sh\necho "hola"\n```', tokens: 2, cut: false };
};
const chat = lib('chat.js');

test('modo sin caja: un bloque roto no se muestra y la corrección verificada reemplaza al original', async () => {
  const r = await chat.ask('lista');
  assert.equal(calls, 2);
  assert.match(r, /echo "hola"\n```/);
  assert.ok(!r.includes('echo "hola\n```'));
  api.complete = original;
});
