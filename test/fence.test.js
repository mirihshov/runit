'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const { FenceGate } = lib('fence.js');

function run(text, size) {
  let out = '';
  const g = new FenceGate(t => { out += t; });
  for (let i = 0; i < text.length; i += size) g.push(text.slice(i, i + size));
  g.end();
  return { out, bad: g.bad };
}

const TEXT = 'Prueba:\n```sh\necho "hola\n```\nBien:\n```sh\nls /tmp\n```\nfin';

for (const size of [1, 3, 50]) {
  test(`fence: bloque roto oculto y correcto visible (fragmentos de ${size})`, () => {
    const { out, bad } = run(TEXT, size);
    assert.equal(bad.length, 1);
    assert.ok(out.includes('ls /tmp'));
    assert.ok(!out.includes('echo "hola'));
    assert.match(out, /comando no mostrado/);
  });
}

test('fence: bloques de otros lenguajes no se verifican', () => {
  const { out, bad } = run('```js\nconst x = "abre\n```', 4);
  assert.equal(bad.length, 0);
  assert.ok(out.includes('const x'));
});

test('fence: bloque sin cerrar al final se devuelve tal cual', () => {
  const { out, bad } = run('texto\n```sh\nls', 5);
  assert.equal(bad.length, 0);
  assert.ok(out.includes('ls'));
});

