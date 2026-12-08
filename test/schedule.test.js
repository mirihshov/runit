'use strict';
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('fs'), path = require('path');
const { isolateHome, lib } = require('./helpers');
const home = isolateHome();
const { cfg, P } = lib('config.js');
const SC = lib('schedule.js');

test('horario diario se convierte a OnCalendar', () => {
  assert.equal(SC.toCalendar('0 9 * * *'), '*-*-* 09:00:00');
});

test('días de la semana con rango y minutos con cero delante', () => {
  assert.equal(SC.toCalendar('5 8 * * 1-5'), 'Mon,Tue,Wed,Thu,Fri *-*-* 08:05:00');
});

test('hora * significa cada hora a esos minutos', () => {
  assert.equal(SC.toCalendar('15 * * * *'), '*-*-* *:15:00');
});

test('domingo es 0 y también 7', () => {
  assert.deepEqual(SC.parseDays('0,6'), ['Sun', 'Sat']);
  assert.deepEqual(SC.parseDays('7'), ['Sun']);
});

test('rechaza programaciones inválidas con un motivo claro', () => {
  assert.throws(() => SC.toCalendar('0 9 * *'), /5 campos/);
  assert.throws(() => SC.toCalendar('0 9 1 * *'), /día del mes/);
  assert.throws(() => SC.toCalendar('61 9 * * *'), /minuto/);
  assert.throws(() => SC.toCalendar('0 24 * * *'), /hora/);
  assert.throws(() => SC.parseDays('5-1'), /al revés/);
  assert.throws(() => SC.parseDays('lunes'), /día de la semana/);
});

test('tokeniza respetando comillas dobles y simples', () => {
  assert.deepEqual(SC.tokenize('add "0 9 * * *" \'tarea con espacios\' otra'), ['add', '0 9 * * *', 'tarea con espacios', 'otra']);
});

test('la unidad de systemd tiene Persistent=true y NO contiene la tarea (solo el id)', () => {
  const { svc, tmr } = SC.unitText({ id: 'abc123', calendar: '*-*-* 09:00:00', task: 'borra todo /home' });
  assert.match(tmr, /Persistent=true/);
  assert.match(tmr, /OnCalendar=\*-\*-\* 09:00:00/);
  assert.match(svc, /--run-scheduled abc123/);
  assert.ok(!svc.includes('borra todo'), 'la tarea no va en el servicio');
  assert.ok(!tmr.includes('borra todo'));
});

// Ejecución desatendida contra un modelo falso.
let server;
before(async () => {
  server = http.createServer((q, res) => {
    let b = ''; q.on('data', c => b += c); q.on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ choices: [{ message: { content: 'Ayer hubo 3 errores de red.' }, finish_reason: 'stop' }], usage: { total_tokens: 4 } }));
    });
  });
  await new Promise(r => server.listen(18460, r));
});
after(() => server.close());

test('una tarea se ejecuta sin interacción y deja su registro', async () => {
  cfg.provider = 'openai'; cfg.model = 'x'; cfg.stream = false; cfg.fallback = null; cfg.retries = 0;
  cfg.baseUrl = 'http://localhost:18460/v1'; cfg.apiKey = 'sk-test-clave-larga-1234567890';
  fs.mkdirSync(P.dir, { recursive: true });
  fs.writeFileSync(path.join(P.dir, 'schedules.json'), JSON.stringify([{ id: 'tst001', expr: '0 9 * * *', calendar: '*-*-* 09:00:00', task: 'resume errores de ayer', maxSteps: 3 }]));
  const r = await SC.runScheduled('tst001');
  assert.equal(r.error, '');
  assert.match(r.answer, /errores/);
  const log = fs.readFileSync(r.file, 'utf8');
  assert.match(log, /resume errores de ayer/);
  assert.match(log, /Ayer hubo 3 errores/);
});

test('ejecutar una tarea inexistente falla sin tocar nada', async () => {
  const r = await SC.runScheduled('no-existe');
  assert.equal(r, null);
  process.exitCode = 0;
});

test('el modo de la sesión se restaura después de una tarea', async () => {
  const S = lib('state.js');
  S.mode = 'auto'; S.roCall = false;
  fs.writeFileSync(path.join(P.dir, 'schedules.json'), JSON.stringify([{ id: 'tst002', expr: '0 9 * * *', calendar: '*-*-* 09:00:00', task: 'hola', maxSteps: 2 }]));
  await SC.runScheduled('tst002');
  assert.equal(S.mode, 'auto');
  assert.equal(S.roCall, false);
});

test('un fallo de la tarea notifica con urgencia crítica y el registro', () => {
  const { parse } = lib('notify.js');
  const e = { id: 'abc999', task: 'resume | errores' };
  const spec = parse(SC.noticeSpec(e, 'HTTP 500: caído', '', '/x/abc999-2026.log'));
  assert.equal(spec.urgency, 'critical');
  assert.match(spec.title, /fallida/);
  assert.match(spec.title + spec.msg, /abc999/);
  assert.ok(spec.msg.includes('HTTP 500'), spec.msg);
});

test('una ejecución correcta notifica con urgencia normal', () => {
  const { parse } = lib('notify.js');
  const spec = parse(SC.noticeSpec({ id: 'abc1', task: 'hola' }, '', 'Todo bien', '/x/abc1.log'));
  assert.equal(spec.urgency, 'normal');
});
