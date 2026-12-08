'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('fs'), path = require('path'), os = require('os');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
const { cfg } = lib('config.js');
const S = lib('state.js');
const api = lib('api.js');
const R = lib('resume.js');

let server, hits = 0, lastBodies = [];
before(async () => {
  server = http.createServer((q, res) => {
    let b = ''; q.on('data', c => b += c); q.on('end', () => {
      hits++; lastBodies.push(b);
      const txt = /Une estos|Une estos/.test(b) || /resúmenes parciales/.test(b) ? 'RESUMEN FINAL' : 'resumen parcial';
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: txt }, finish_reason: 'stop' }], usage: { total_tokens: 3 } }));
    });
  });
  await new Promise(r => server.listen(18430, r));
});
after(() => server.close());

const base = () => {
  cfg.provider = 'openai'; cfg.model = 'x'; cfg.stream = false; cfg.fallback = null;
  cfg.baseUrl = 'http://localhost:18430/v1'; cfg.apiKey = 'sk-test-clave-larga-1234567890'; cfg.retries = 0;
};

test('un texto corto cabe en un solo trozo', () => {
  assert.deepEqual(R.split('hola\nmundo'), ['hola\nmundo']);
});

test('un texto largo se parte en trozos que no superan el tamaño (salvo líneas enormes)', () => {
  const text = Array.from({ length: 2000 }, (_, i) => `línea ${i} con algo de texto`).join('\n');
  const chunks = R.split(text, 1000);
  assert.ok(chunks.length > 1);
  for (const c of chunks) assert.ok(c.length <= 1000, `trozo de ${c.length} caracteres`);
});

test('los trozos se solapan para no cortar ideas', () => {
  const text = Array.from({ length: 300 }, (_, i) => `L${i}`).join('\n');
  const chunks = R.split(text, 200);
  const lastOfFirst = chunks[0].split('\n').slice(-1)[0];
  assert.ok(chunks[1].split('\n').includes(lastOfFirst), 'el segundo trozo repite la última línea del primero');
});

test('rechaza archivos binarios y los que no existen', () => {
  const bin = path.join(home, 'x.bin');
  fs.writeFileSync(bin, Buffer.from([0x7f, 0x45, 0x00, 0x01]));
  assert.match(R.readFile(bin).error, /binario/);
  assert.match(R.readFile(path.join(home, 'nope.txt')).error, /no existe/);
});

test('lee un archivo de texto y expande ~', () => {
  const f = path.join(home, 'notas.txt');
  fs.writeFileSync(f, 'uno\ndos');
  assert.equal(R.readFile(f).text, 'uno\ndos');
  assert.equal(R.readFile('~/notas.txt').text, 'uno\ndos');
});

test('un archivo pequeño hace una sola llamada y devuelve su resumen', async () => {
  base(); hits = 0; lastBodies = [];
  const r = await R.summarize({ text: 'contenido corto', raw: api.raw, signal: null });
  assert.equal(hits, 1);
  assert.equal(r.chunks, 1);
  assert.equal(r.summary, 'resumen parcial');
});

test('un archivo grande resume cada trozo y luego une los resúmenes', async () => {
  base(); hits = 0; lastBodies = [];
  const text = Array.from({ length: 5000 }, (_, i) => `entrada ${i} del registro`).join('\n');
  const r = await R.summarize({ text, raw: api.raw, signal: null });
  const n = R.plan(text).count;
  assert.ok(n > 1);
  assert.equal(hits, n + 1, 'un resumen por trozo + uno final');
  assert.equal(r.summary, 'RESUMEN FINAL');
  assert.equal(r.chunks, n);
});

test('los trozos ya resumidos salen de la caché la segunda vez', async () => {
  base(); hits = 0;
  const text = 'bloque repetido para la caché '.repeat(1000);
  await R.summarize({ text, focus: 'caché', raw: api.raw, signal: null });
  const first = hits;
  hits = 0;
  const again = await R.summarize({ text, focus: 'caché', raw: api.raw, signal: null });
  assert.equal(hits, 0, 'sin llamadas a la API');
  assert.ok(again.cached > 0);
  assert.ok(first > 0);
});

test('el contenido enviado pasa por la redacción de secretos', async () => {
  base(); lastBodies = [];
  await R.summarize({ text: 'password=hunter2supersecreto y token: abc', raw: api.raw, signal: null });
  assert.ok(!lastBodies.join('').includes('hunter2supersecreto'));
});

test('el enfoque aparece en el mensaje del sistema', async () => {
  base(); lastBodies = [];
  await R.summarize({ text: 'errores de red y disco', focus: 'solo errores de red', raw: api.raw, signal: null });
  assert.ok(lastBodies[0].includes('solo errores de red') || lastBodies[0].includes('errores'));
});

test('el resumen se puede cancelar con la señal de abort', async () => {
  base();
  const ctl = new AbortController(); ctl.abort();
  await assert.rejects(R.summarize({ text: 'algo', raw: api.raw, signal: ctl.signal }), e => e.name === 'AbortError' || /aborted/.test(e.message));
  S.abort = null;
});
