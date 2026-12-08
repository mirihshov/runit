'use strict';
const { safeCwd } = require('./cwd');
const { __t } = require('./i18n');
// Cola de tareas (/queue): deja varias peticiones pendientes y ejecútalas luego, una tras otra.
//   rit -q "haz un backup de ~/docs"     deja la tarea en la cola (no pregunta nada a la IA todavía) · /queue add …
//   rit --queue                           lista · rit --queue run  ejecuta las pendientes en orden · rit --queue run 3 una sola
// Se guarda en ~/.rit/queue.json: sobrevive entre llamadas y sesiones. Cada tarea recuerda la carpeta donde la dejaste y se ejecuta allí,
// con contexto limpio (como rit -n) y por el camino de siempre: la IA responde, hay vista previa y pides permiso. La cola NUNCA salta
// confirmaciones (con -y solo se aceptan sin preguntar las que no son peligrosas, igual que "aceptar todo"). Cada tarea es una acción de /undo.
const fs = require('fs'), path = require('path');
const { cfg, ready, P } = require('./config');
const S = require('./state');
const UI = require('./ui');
const { out, bold, dim, acc, accb, clip, W } = UI;

const MAX = 200, MODES = ['auto', 'chat', 'cmd', 'agent'];
const alive = pid => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const validTask = t => t && Number.isInteger(t.id) && typeof t.text === 'string' && t.text && typeof t.cwd === 'string' && ['pending', 'running', 'done', 'failed', 'skipped'].includes(t.status);

function load() {
  let j; try { j = JSON.parse(fs.readFileSync(P.queue, 'utf8')); } catch {}
  if (!j || !Array.isArray(j.tasks)) j = { seq: 0, tasks: [] };
  j.tasks = j.tasks.filter(validTask);
  j.seq = Math.max(Number(j.seq) || 0, ...j.tasks.map(t => t.id));
  for (const t of j.tasks) if (t.status === 'running' && !(t.pid && alive(t.pid))) t.status = 'pending';       // una ejecución que murió a medias: vuelve a pendiente
  return j;
}
function save(j) {
  fs.mkdirSync(P.dir, { recursive: true });
  const tmp = P.queue + '.' + process.pid; fs.writeFileSync(tmp, JSON.stringify({ v: 1, seq: j.seq, tasks: j.tasks }, null, 1), { mode: 0o600 }); fs.renameSync(tmp, P.queue);
}
const pendingCount = () => { try { return load().tasks.filter(t => t.status === 'pending').length; } catch { return 0; } };
function mark(id, patch) {                                                              // relee y guarda: si otro rit tocó la cola, no se pisa
  const j = load(), t = j.tasks.find(x => x.id === id); if (!t) return;
  Object.assign(t, patch); for (const k of Object.keys(t)) if (t[k] === undefined) delete t[k];
  save(j);
}

function add(text, o = {}) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  if (!text) throw new Error(__t('falta el texto de la tarea'));
  if (text.length > 2000) throw new Error(__t('máximo 2000 caracteres por tarea'));
  const j = load();
  if (j.tasks.filter(t => t.status === 'pending').length >= MAX) throw new Error(__t('la cola está llena (200 tareas pendientes)'));
  const t = { id: j.seq + 1, text, mode: MODES.includes(o.mode) ? o.mode : null, cwd: o.cwd || safeCwd(), t: Date.now(), status: 'pending' };
  j.seq = t.id; j.tasks.push(t); save(j);
  return t;
}
// "-c borra los logs" → { mode: 'cmd', text: 'borra los logs' }   (-c comando · -a pregunta · -x agente, como en rit)
const FLAGS = { '-c': 'cmd', '--cmd': 'cmd', '-a': 'chat', '--ask': 'chat', '-x': 'agent', '--agent': 'agent' };
function split(raw) {
  let s = String(raw || '').trim(), mode = null, m;
  while ((m = s.match(/^(-c|--cmd|-a|--ask|-x|--agent)\s+/))) { mode = FLAGS[m[1]]; s = s.slice(m[0].length); }
  return { mode, text: s };
}

const MARK = { pending: s => acc('○'), running: () => accb('●'), done: () => bold('✔'), failed: () => bold('✖'), skipped: () => dim('↷') };
const boxW = () => Math.min(UI.cols() - 3 - (cfg.shadow !== false ? 1 : 0), 100);
const indent = ls => ls.map(l => l ? '  ' + l : '').join('\n') + '\n';

function showList() {
  const { say } = require('./commands'), U = require('./undo');
  const j = load();
  if (!j.tasks.length) return say(`${__t("la cola está vacía · ")}${S.name} -q "…" ${__t("o")} /queue add …`, '  ', dim);
  const np = j.tasks.filter(t => t.status === 'pending').length, w = boxW();
  const rows = j.tasks.map(t => {
    const off = t.status !== 'pending' && t.status !== 'running', tag = [t.mode && t.mode !== 'auto' ? t.mode : '', UI.short(t.cwd), U.ago(t.t)].filter(Boolean).join(' · ');
    const room = Math.max(10, w - 12 - UI.vlen(tag) - 4);
    return `${MARK[t.status]()} ${(off ? dim : bold)(String(t.id).padStart(2))} ${off ? dim(clip(t.text, room)) : clip(t.text, room)}  ${dim(tag)}${t.note && off ? '\n      ' + dim(clip('↳ ' + t.note, w - 12)) : ''}`;
  }).flatMap(r => r.split('\n'));
  out('\n' + indent(UI.box(rows, { title: accb(__t('Cola de tareas')) + dim(` · ${np} ${np === 1 ? __t('pendiente') : __t('pendientes')}`), w, shadow: cfg.shadow !== false, foot: dim(`/queue run · add · rm <nº> · move <nº> <pos> · clear`) })) + '\n');
}

// Una tarea: carpeta propia, contexto limpio, mismo camino que una llamada suelta (IA → vista previa → permiso). Devuelve { status, note? }.
async function runTask(t, ctx) {
  const E = require('./exec');
  try { process.chdir(t.cwd); } catch { return { status: 'failed', note: `${__t("la carpeta ya no existe: ")}${t.cwd}` }; }
  const mode = t.mode || cfg.callMode || 'auto';
  S.history = []; S.execNote = ''; S.mode = mode; S.taskLabel = t.text; S.lastRun = { ran: 0, failed: 0, denied: false, blocked: false };
  if (mode === 'agent') { if (await require('./agent').agent(t.text, ctx.q, S.boxed !== false) === null) return { status: 'failed', note: __t('la IA no respondió') }; }
  else {
    const text = await ctx.ask(t.text, ...(S.boxed ? [mode] : []));
    if (text === null) return { status: 'failed', note: __t('la IA no respondió') };
    if (mode !== 'chat' && await E.gate(t.text, text, mode)) await ctx.run(text);
  }
  const lr = S.lastRun || {};
  if (lr.failed) return { status: 'failed', note: `${lr.failed} ${__t("comando(s) con error")}` };
  if (lr.blocked && !lr.ran) return { status: 'failed', note: __t('bloqueado por la política') };
  if (lr.denied) return { status: 'skipped', note: __t('no se ejecutó (lo rechazaste)') };
  return { status: 'done' };
}

async function run(rest, ctx) {
  const { say, ok, warn } = require('./commands'), E = require('./exec');
  let yes = false, next = false; const only = [];
  for (const k of String(rest).split(/[\s,]+/).filter(Boolean)) {
    if (k === '-y' || k === '--yes') yes = true;
    else if (k === 'next' || k === 'siguiente') next = true;
    else if (k === 'all' || k === 'todo' || k === 'todas') continue;
    else if (/^\d+$/.test(k)) only.push(+k);
    else return warn(__t('uso: /queue run [nº …] [next] [-y]'));
  }
  const j = load();
  for (const id of only) { const t = j.tasks.find(x => x.id === id); if (!t) warn(`${__t("no existe la tarea ")}#${id}`); else if (t.status !== 'pending') warn(`#${id}${__t(" ya no está pendiente")}`); }
  let tasks = j.tasks.filter(t => t.status === 'pending' && (!only.length || only.includes(t.id)));
  if (next) tasks = tasks.slice(0, 1);
  if (!tasks.length) return say(__t('no hay tareas pendientes'), '  ', dim);
  if (!ready()) return warn(`${__t("falta la API key: ")}${S.name} --api key <clave> (${__t("o un modelo local: ")}${S.name} --local)`);

  const prev = { cwd: safeCwd(), mode: S.mode, yes: S.acceptAll, label: S.taskLabel, hist: S.history, note: S.execNote };
  if (yes) { S.acceptAll = true; say(__t('aceptar todo en esta cola: lo que no sea peligroso se ejecuta sin preguntar'), '  ', dim); }
  let stopped = false;
  const onInt = () => { if (S.abort) S.abort.abort(); else stopped = true; };
  const interactive = !!process.stdin.isTTY;
  if (!S.rl) process.on('SIGINT', onInt);                          // fuera de la sesión: Ctrl+C cancela la tarea en curso o detiene la cola
  const T0 = Date.now(), n = tasks.length, stat = { done: 0, failed: 0, skipped: 0 };
  try {
    for (let i = 0; i < n && !stopped; i++) {
      const t = tasks[i];
      out(`\n${acc('  ▸')} ${bold(`${i + 1}/${n}`)} ${dim(`#${t.id} · ${UI.short(t.cwd)}`)}\n    ${clip(t.text, W() - 6)}\n`);
      mark(t.id, { status: 'running', pid: process.pid });
      let res; try { res = await runTask(t, ctx); } catch (e) { res = { status: 'failed', note: e.message }; }
      mark(t.id, { status: res.status, done: Date.now(), note: res.note, pid: undefined });
      stat[res.status]++;
      if (res.status !== 'done' && i < n - 1 && !stopped) {
        if (!interactive) { out(dim(`${__t("  ■ cola detenida: la tarea no terminó bien")}\n`)); stopped = true; break; }
        const a = await E.pick([acc(`  ${res.status === 'failed' ? __t('La tarea falló.') : __t('La tarea se omitió.')} ${__t("¿Seguir con las siguientes?")}`)],
          [{ label: __t('Sí, seguir'), key: 'sy', value: 's' }, { label: __t('Detener la cola'), desc: __t('las demás siguen pendientes'), key: 'qn', value: 'q' }].map(o => ({ ...o })), ctx.q, `${acc('  ▸ ')}${__t("¿seguir con las siguientes?")} ${dim('[S/q] ')}`);
        if (a === 'q' || a === 'n' || a === 'no') stopped = true;
      }
    }
  } finally {
    process.removeListener('SIGINT', onInt);
    try { process.chdir(prev.cwd); } catch {}
    S.mode = prev.mode; S.acceptAll = prev.yes; S.taskLabel = prev.label; S.history = prev.hist; S.execNote = prev.note;
    for (const t of tasks) { const c = load().tasks.find(x => x.id === t.id); if (c && c.status === 'running' && c.pid === process.pid) mark(t.id, { status: 'pending', pid: undefined }); }   // cancelada a mitad: sigue pendiente
  }
  const left = tasks.length - stat.done - stat.failed - stat.skipped;
  const line = `${stat.done} ✔${stat.failed ? ` · ${stat.failed} ✖` : ''}${stat.skipped ? ` · ${stat.skipped} ↷` : ''}${left ? ` · ${left} ${__t("sin ejecutar")}` : ''}`;
  out(`\n${acc('  ╰─ ')}${bold(__t('cola terminada'))} ${dim('· ' + line)}\n`);
  if (stat.done) say(`${__t("Cada tarea es una acción: ")}/undo ${__t("la revierte")}`, '  ', dim);
  if (cfg.notify !== false && Date.now() - T0 >= (cfg.notifyAfter || 15) * 1000) {
    try { require('./notify').send({ key: 'queue', title: stat.failed ? __t('Cola terminada con errores') : __t('Cola terminada'), msg: line, urgency: stat.failed ? 'critical' : 'normal', progress: left ? undefined : 100, buttons: [{ label: __t('Ver registro'), kind: 'log' }] }, { quiet: true }); } catch {}
  }
}

async function command(arg, ctx = {}) {
  const { say, ok, warn } = require('./commands'), E = require('./exec');
  const m = String(arg || '').trim().match(/^(\S+)\s*([\s\S]*)$/), sub = m ? m[1].toLowerCase() : '', rest = m ? m[2].trim() : '';
  if (!sub || ['list', 'ls', 'lista', 'ver'].includes(sub)) return showList();
  if (['add', '+', 'agregar', 'añadir', 'anadir'].includes(sub)) return addCmd(rest);
  if (['run', 'go', 'ejecutar', 'correr', 'start'].includes(sub)) return run(rest, ctx);
  if (['next', 'siguiente'].includes(sub)) return run('next ' + rest, ctx);
  if (['rm', 'del', 'remove', 'quitar', 'borrar'].includes(sub)) {
    const ids = rest.split(/[\s,]+/).filter(x => /^\d+$/.test(x)).map(Number);
    if (!ids.length) return warn(__t('uso: /queue rm <nº> [nº …]'));
    const j = load(); let n = 0;
    for (const id of ids) { const i = j.tasks.findIndex(t => t.id === id); if (i < 0) warn(`${__t("no existe la tarea ")}#${id}`); else { j.tasks.splice(i, 1); n++; } }
    save(j); return n && ok(`${n} ${n === 1 ? __t('tarea quitada') : __t('tareas quitadas')}`);
  }
  if (['clear', 'limpiar'].includes(sub)) {
    const all = /^(all|todo|todas)$/i.test(rest), j = load(), pend = j.tasks.filter(t => t.status === 'pending').length;
    if (all && pend) {
      const a = await E.pick([acc(`  ${__t("¿Vaciar la cola entera?")}`), dim(`  ${pend} ${__t("pendiente(s) se perderán")}`)], [{ label: __t('Sí, vaciar'), key: 'sy', value: 's' }, { label: 'No', key: 'n', value: 'n' }].map(o => ({ ...o })), ctx.q, `${acc('  ▸ ')}${__t("¿vaciar la cola?")} ${dim('[s/N] ')}`);
      if (a !== 's' && a !== 'y' && a !== 'si') return;
    }
    const before = j.tasks.length; j.tasks = all ? [] : j.tasks.filter(t => t.status === 'pending' || t.status === 'running'); save(j);
    return ok(`${before - j.tasks.length} ${__t("quitadas")}${all ? '' : dim(' · ' + __t('las pendientes se conservan (/queue clear all las quita)'))}`);
  }
  if (['move', 'mv', 'mover'].includes(sub)) {
    const [a, b] = rest.split(/\s+/).map(Number), j = load(), i = j.tasks.findIndex(t => t.id === a);
    if (!Number.isInteger(a) || !Number.isInteger(b) || i < 0) return warn(__t('uso: /queue move <nº> <posición>  (1 = la primera en ejecutarse)'));
    const [t] = j.tasks.splice(i, 1); j.tasks.splice(Math.max(0, Math.min(j.tasks.length, b - 1)), 0, t); save(j);
    return ok(`#${a} → ${__t("posición")} ${j.tasks.findIndex(x => x.id === a) + 1}`);
  }
  if (['edit', 'editar'].includes(sub)) {
    const m2 = rest.match(/^(\d+)\s+([\s\S]+)$/), j = load(), t = m2 && j.tasks.find(x => x.id === +m2[1]);
    if (!m2) return warn(__t('uso: /queue edit <nº> <texto nuevo>'));
    if (!t) return warn(`${__t("no existe la tarea ")}#${m2[1]}`);
    if (t.status !== 'pending') return warn(`#${t.id}${__t(" ya no está pendiente")}`);
    const s = split(m2[2]); t.text = s.text.replace(/\s+/g, ' ').trim().slice(0, 2000); if (s.mode) t.mode = s.mode; save(j);
    return ok(`#${t.id} ${__t("actualizada")}`);
  }
  if (/\s/.test(String(arg).trim())) return addCmd(String(arg).trim());     // /queue haz esto y lo otro  → añade
  warn(__t('uso: /queue [add <texto> | run [nº] | rm <nº> | move <nº> <pos> | edit <nº> <texto> | clear [all]]'));
}
function addCmd(raw) {
  const { ok, warn, say } = require('./commands'), s = split(raw);
  try { const t = add(s.text, { mode: s.mode }); ok(`${__t("en la cola")} #${t.id}: ${clip(t.text, W() - 24)}`); say(`${S.name} --queue run  ${__t("las ejecuta en orden")} · ${pendingCount()} ${pendingCount() === 1 ? __t('pendiente') : __t('pendientes')}`, '  ', dim); }
  catch (e) { warn(e.message); }
}

module.exports = { add, load, pendingCount, command, split };
