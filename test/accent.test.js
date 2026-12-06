'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const U = lib('ui.js');
const L = lib('logo.js');
const { cfg } = lib('config.js');

const rgbOf = code => { const m = /38;2;(\d+);(\d+);(\d+)/.exec(code || ''); return m ? [+m[1], +m[2], +m[3]] : null; };
const near = (a, b, tol) => a.every((v, i) => Math.abs(v - b[i]) <= tol);

test('bordes: usan el acento exacto', () => {
  const code = U.fgRGB(...U.ACCENT);
  if (code) assert.ok(U.edge('x').includes(code));
});

test('logo en modo sólido: usa el acento exacto', () => {
  const prev = cfg.logoGradient;
  cfg.logoGradient = false;
  try {
    const code = U.fgRGB(...U.ACCENT);
    if (code) assert.ok(L.render('text').join('\n').includes(code));
  } finally { cfg.logoGradient = prev; }
});

test('logo en modo degradado: sus tonos quedan cerca del acento', () => {
  const prev = cfg.logoGradient;
  cfg.logoGradient = true;
  try {
    const acc = U.ACCENT;
    const shades = [...new Set(L.render('text').join('\n').match(/\x1b\[[0-9;]*m/g) || [])].map(rgbOf).filter(Boolean);
    if (shades.length) assert.ok(shades.some(c => near(c, acc, 60)), 'ningún tono cercano al acento');
  } finally { cfg.logoGradient = prev; }
});
