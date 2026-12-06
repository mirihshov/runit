'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const { cfg } = lib('config.js');
const S = lib('state.js');
const api = lib('api.js');

const reply = (res, text) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ choices: [{ message: { content: text }, finish_reason: 'stop' }], usage: { total_tokens: 5 } })); };
let servers = [], count503 = 0, hits400 = 0;

before(async () => {
  const ok = http.createServer((q, res) => { let b = ''; q.on('data', c => b += c); q.on('end', () => {
    if (count503 > 0) { count503--; res.writeHead(503); return res.end('busy'); }
    reply(res, 'listo');
  }); });
  const bad = http.createServer((q, res) => { hits400++; res.writeHead(400); res.end('mal'); });
  const hang = http.createServer(() => {});
  await Promise.all([ok, bad, hang].map((s, i) => new Promise(r => s.listen(18400 + i, r))));
  servers = [ok, bad, hang];
});
after(() => servers.forEach(s => s.close()));

const base = () => { cfg.provider = 'openai'; cfg.model = 'x'; cfg.stream = false; cfg.fallback = null; cfg.baseUrl = 'http://localhost:18400/v1'; S.onRetry = null; };

test('reintenta ante 503 y responde al segundo intento', async () => {
  base(); count503 = 2;
  const r = await api.raw({ system: 's', messages: [{ role: 'user', content: 'hola' }], stream: false, retries: 2 });
  assert.equal(r.text, 'listo');
});

test('sin reintentos, un 503 es error', async () => {
  base(); count503 = 1;
  await assert.rejects(api.raw({ system: 's', messages: [{ role: 'user', content: 'x' }], stream: false, retries: 0 }), /HTTP 503/);
});

test('un 400 no se reintenta', async () => {
  base(); hits400 = 0; cfg.baseUrl = 'http://localhost:18401/v1';
  await assert.rejects(api.raw({ system: 's', messages: [{ role: 'user', content: 'x' }], stream: false, retries: 3 }), /HTTP 400/);
  assert.equal(hits400, 1);
});

test('timeout sin respuesta: error de tiempo agotado', async () => {
  base(); cfg.baseUrl = 'http://localhost:18402/v1';
  await assert.rejects(api.raw({ system: 's', messages: [{ role: 'user', content: 'x' }], stream: false, retries: 0, timeoutMs: 300, fallback: false }), /tiempo de espera agotado/);
});

test('cancelación del usuario no reintenta', async () => {
  base(); cfg.baseUrl = 'http://localhost:18402/v1';
  const ac = new AbortController(); setTimeout(() => ac.abort(), 100);
  let avisos = 0; S.onRetry = () => avisos++;
  await assert.rejects(api.raw({ system: 's', messages: [{ role: 'user', content: 'x' }], stream: false, retries: 3, timeoutMs: 5000, signal: ac.signal }), { name: 'AbortError' });
  assert.equal(avisos, 0);
});
