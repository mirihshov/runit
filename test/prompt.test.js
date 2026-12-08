'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs'), path = require('path');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
require(path.join(__dirname, '..', 'lib', 'commands.js'));
const strip = s => s.replace(/\x1b\[[0-9;]*m/g, '');
const writeHome = c => fs.writeFileSync(path.join(home, '.rit', 'home.json'), JSON.stringify(c));

test('modo por defecto ps1: dos líneas con las esquinas del tema activo', () => {
  writeHome({});
  const P = lib('prompt.js');
  const b = P.build(true);
  assert.match(strip(b.pre), /^[┌╭]─ \d\d:\d\d:\d\d ─ [✔✖] \d+ ─ /);
  assert.match(strip(b.line), /^[└╰]─▓▒░ $/);
});

test('escapes \\T (hora) y \\? (código del último comando)', () => {
  const P = lib('prompt.js');
  assert.match(P.ps1('\\T'), /^\d\d:\d\d:\d\d$/);
  const S = lib('state.js'); S.lastCode = 7;
  assert.equal(P.ps1('\\?'), '7');
});

test('modo ps1: \\u \\h \\w \\W \\$ se sustituyen y \\[ \\] se ignoran', () => {
  const P = lib('prompt.js');
  assert.match(P.ps1('\\u@\\h'), /^[^@]+@[^@]+$/);
  assert.equal(P.ps1('\\[x\\]'), 'x');
  assert.match(P.ps1('\\$'), /^[$#]$/);
  assert.equal(P.ps1('\\e[1mA'), '\x1b[1mA');
});

test('modo runit (por defecto): marco del tema con marcador ▓▒░', () => {
  writeHome({});
  const b = lib('prompt.js').build(true);
  assert.match(strip(b.pre), /^[╭┌]─ /);
  assert.match(strip(b.line), /^[╰└]─▓▒░ $/);
});

test('modo starship sin starship instalado: cae al PS1 sin fallar', () => {
  writeHome({ prompt: { mode: 'starship' } });
  const saved = process.env.PATH; process.env.PATH = '/nonexistent-zz';
  try { assert.match(strip(lib('prompt.js').build(true).line), /^[└╰]─▓▒░ $/); }
  finally { process.env.PATH = saved; }
});

test('plantilla PS1 propia desde home.json', () => {
  writeHome({ prompt: { mode: 'ps1', ps1: 'PRUEBA \\W > ' } });
  assert.match(strip(lib('prompt.js').build(true).line), /^PRUEBA .+ > $/);
});

test('módulo gitb (oculto) no aparece como comando', () => {
  const { registry } = lib('commands.js');
  assert.equal(registry.has('gitb'), false);
});

test('el prompt por defecto usa el color de acento del tema', () => {
  writeHome({});
  const b = lib('prompt.js').build(true);
  assert.match(b.pre, /\x1b\[[0-9;]*m╭─/);                // la esquina va en acento
  assert.match(strip(b.line), /^[└╰]─▓▒░ $/);
});

test('marcador por carpeta: prompt.marks elige el icono según los archivos de la carpeta', () => {
  const fsx = require('fs'), os2 = require('os');
  const dir = fsx.mkdtempSync(path.join(os2.tmpdir(), 'mk-'));
  fsx.writeFileSync(path.join(dir, 'package.json'), '{}');
  const prev = process.cwd();
  process.chdir(dir);
  try {
    const P = lib('prompt.js');
    const marks = { node: 'NODE', git: 'GIT', default: '▓▒░' };
    assert.equal(P.markFor({ marks, mark: 'X' }), 'NODE');
    assert.equal(P.markFor({ marks: { git: 'GIT', default: 'D' }, mark: 'X' }), 'D');
    assert.equal(P.markFor({ mark: 'X' }), 'X');
  } finally { process.chdir(prev); }
});

test('ps1 por defecto usa el acento del tema, no colores fijos', () => {
  const { defaultHome } = lib('home.js');
  const ps1 = defaultHome().prompt.ps1;
  assert.ok(ps1.includes('\\A'));
  assert.ok(!ps1.includes('1;32m'));
});

test('el prompt base permite el Markdown renderizado (tablas, listas, citas)', () => {
  const P = lib('prompts.js');
  assert.ok(!/NO uses markdown/.test(P.base), 'no prohíbe el Markdown');
  assert.ok(!/Nada de .*tablas/.test(P.base), 'no prohíbe tablas');
  assert.match(P.base, /tablas/);
});
