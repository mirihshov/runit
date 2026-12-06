'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const { cfg } = lib('config.js');
const K = lib('know.js');

test('la IA encuentra la documentación de Runit en el idioma de la interfaz', () => {
  cfg.lang = 'es';
  const es = K.search('cómo instalo runit con npm', 4).map(r => r.c.src);
  assert.ok(es.some(s => s.startsWith('docs/')) || es.includes('Runit'));
  cfg.lang = 'en';
  const en = K.search('how do I install runit with npm', 4).map(r => r.c.src);
  assert.ok(en.length > 0);
  cfg.lang = 'es';
});
