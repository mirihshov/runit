'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const MD = lib('markdown.js');
const { vlen } = lib('ui.js');

const strip = s => s.replace(/\x1b\]8;;[^\x07]*\x07/g, '').replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '');

// Renderiza un texto de una vez, o en trozos de `size` caracteres (simula el streaming).
function render(text, size = 0, prefix = '') {
  let out = '';
  const md = new MD.Md({ prefix, emit: t => { out += t; } });
  if (!size) md.push(text);
  else for (let i = 0; i < text.length; i += size) md.push(text.slice(i, i + size));
  md.end();
  return out;
}

test('negrita, cursiva y código en línea se quitan al medir', () => {
  assert.equal(MD.plainInline('**negrita** *cursiva* `código` [enlace](https://x.y)'), 'negrita cursiva código enlace');
});

test('el código en línea no interpreta sus asteriscos', () => {
  assert.equal(strip(MD.inline('usa `a*b*c` aquí')), 'usa a*b*c aquí');
});

test('los enlaces se muestran con su texto', () => {
  assert.equal(strip(MD.inline('mira [la guía](https://ejemplo.com)')), 'mira la guía');
});

test('ajusta el texto al ancho sin cortar palabras', () => {
  const lines = MD.wrap('uno dos tres cuatro cinco seis siete ocho', 12);
  assert.ok(lines.every(l => l.length <= 12), JSON.stringify(lines));
  assert.equal(lines.join(' '), 'uno dos tres cuatro cinco seis siete ocho');
});

test('listas con viñeta y numeradas', () => {
  const out = strip(render('- uno\n- dos\n1. primero\n'));
  assert.match(out, /• uno/);
  assert.match(out, /• dos/);
  assert.match(out, /1\. primero/);
});

test('una tabla tiene todas sus filas con la misma anchura', () => {
  const out = strip(render('| a | bb |\n| --- | --- |\n| 1 | 22 |\n| longo | x |\n'));
  const rows = out.split('\n').filter(Boolean);
  const widths = new Set(rows.map(vlen));
  assert.equal(widths.size, 1, rows.join('\n'));
  assert.ok(rows[0].startsWith('┌') && rows[rows.length - 1].startsWith('└'));
});

test('una tabla demasiado ancha se recorta sin romper el marco', () => {
  const big = '| ' + Array.from({ length: 12 }, (_, i) => 'columna' + i).join(' | ') + ' |\n| ' + Array.from({ length: 12 }, () => 'valor muy largo aquí').join(' | ') + ' |\n';
  const sep = '| ' + Array.from({ length: 12 }, () => '---').join(' | ') + ' |\n';
  const lines = strip(render(big.split('\n')[0] + '\n' + sep + big.split('\n')[1] + '\n')).split('\n').filter(Boolean);
  assert.ok(lines.every(l => vlen(l) <= (require('../lib/ui').W())), 'ninguna línea se desborda');
});

test('un bloque de código se pinta con su marco', () => {
  const out = strip(render('```sh\nls -la\n```\n'));
  assert.match(out, /╭─ sh/);
  assert.match(out, /│ ls -la/);
  assert.match(out, /╰/);
});

test('un bloque de código sin cerrar se cierra al terminar', () => {
  const out = strip(render('```js\nconst a = 1;\n'));
  assert.match(out, /╰/);
});

test('el resultado no depende de cómo llegan los trozos (streaming)', () => {
  const text = '## Título\n\nTexto con **negrita** y `código`.\n\n- a\n- b\n\n| x | y |\n| - | - |\n| 1 | 2 |\n\n```sh\necho hola\n```\n\n> cita\n';
  const whole = render(text);
  for (const size of [1, 3, 7, 50]) assert.equal(render(text, size), whole, 'trozos de ' + size);
});

test('la primera línea no lleva barra (la pinta quien llama) y las demás sí', () => {
  const out = render('primera\nsegunda\n', 0, '  │ ').split('\n');
  assert.equal(out[0], 'primera');
  assert.equal(out[1], '  │ segunda');
});

test('un encabezado va en negrita', () => {
  assert.match(render('# Título\n'), /\x1b\[1m/);
});

test('mdStream expone push y end', () => {
  const s = MD.mdStream('  ');
  assert.equal(typeof s.push, 'function');
  assert.equal(typeof s.end, 'function');
});
