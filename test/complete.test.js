'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { isolateHome, lib } = require('./helpers');
isolateHome();
const { cfg } = lib('config.js');
const S = lib('state.js');
const api = lib('api.js');

test('razonar sin responder: un reintento sin razonamiento, mismo presupuesto, sin multiplicar', async () => {
  const seen = [];
  const srv = http.createServer((q, res) => { let b = ''; q.on('data', c => b += c); q.on('end', () => {
    const body = JSON.parse(b), nothink = body.chat_template_kwargs?.enable_thinking === false;
    seen.push({ max: body.max_tokens, nothink });
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify(nothink
      ? { choices: [{ message: { content: 'hola' }, finish_reason: 'stop' }], usage: { completion_tokens: 4 } }
      : { choices: [{ message: { content: '' }, finish_reason: 'length' }], usage: { completion_tokens: 2000 } }));
  }); });
  await new Promise(r => srv.listen(18510, r));
  cfg.provider = 'openai'; cfg.model = 'x'; cfg.stream = false; cfg.maxTokens = 2000;
  cfg.baseUrl = 'http://localhost:18510/v1'; cfg.apiKey = 'k';
  S.onRetry = null;
  try {
    const r = await api.complete('hola', () => {});
    assert.equal(r.text, 'hola');
    assert.equal(seen.length, 2);
    assert.deepEqual(seen.map(x => x.max), [2000, 2000]);
    assert.equal(seen[1].nothink, true);
  } finally { srv.close(); }
});

test('complete devuelve entrada y salida por separado (para /tokens y la barra)', async () => {
  const srv = http.createServer((q, res) => { let b = ''; q.on('data', c => b += c); q.on('end', () => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: 'hola' }, finish_reason: 'stop' }], usage: { prompt_tokens: 120, completion_tokens: 7, total_tokens: 127 } }));
  }); });
  await new Promise(r => srv.listen(18521, r));
  cfg.provider = 'openai'; cfg.model = 'x'; cfg.stream = false; cfg.maxTokens = 2000;
  cfg.baseUrl = 'http://localhost:18521/v1'; cfg.apiKey = 'k';
  try {
    const r = await api.complete('hola', () => {});
    assert.equal(r.tin, 120);
    assert.equal(r.tout, 7);
    assert.equal(r.tokens, 127);
  } finally { srv.close(); }
});
