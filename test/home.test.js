'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
require(path.join(__dirname, '..', 'lib', 'commands.js'));
const { loadHome, defaultHome } = lib('home.js');
const T = lib('themes.js');

test('el diseño por defecto incluye todos los temas incluidos', () => {
  const d = defaultHome();
  assert.deepEqual(Object.keys(d.themes).sort(), Object.keys(T.PRESETS).sort());
});

test('sin home.json se usa el diseño por defecto, sin error', () => {
  const { error } = loadHome();
  assert.equal(error, null);
});

test('home.json roto: se señala el error y se usa el diseño por defecto', () => {
  fs.writeFileSync(path.join(home, '.rit', 'home.json'), '{ "layout": [ ');
  const { conf, error } = loadHome();
  assert.match(error, /JSON no válido/);
  assert.ok(conf.layout.length > 0);
});

test('un tema de home.json sobrescribe solo las claves que pone', () => {
  const conf = { ...defaultHome(), theme: 'neon', themes: { neon: { frame: 'heavy' } } };
  const th = T.effective(conf);
  assert.equal(th.frame, 'heavy');
  assert.equal(th.colors.key, T.PRESETS.neon.colors.key);
});

test('tema desconocido: cae a default', () => {
  assert.equal(T.effective({ theme: 'no-existe' }).name, 'default');
});

test('colors.accent no acepta un color propio: el acento lo cambia solo /accent', () => {
  const H = lib('home.js');
  const r = H.homeCmd ? null : null;
  const T = lib('themes.js');
  const th = T.effective({ style: { colors: { accent: '#ff0000' } } });
  assert.equal(T.paint(th).accent('x'), lib('ui.js').acc('x'));
});
