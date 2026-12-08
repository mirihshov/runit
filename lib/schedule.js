'use strict';
const { __t } = require('./i18n');
// Tareas programadas con timers de systemd de usuario (Linux). Sobreviven a reinicios y, con Persistent=true,
// se ejecutan al despertar si el equipo estaba apagado a la hora prevista.
//   /schedule add "0 9 * * 1-5" "resume el log de errores de ayer"
//   /schedule list · /schedule run <id> · /schedule log <id> · /schedule rm <id>
//
// Reglas de seguridad de una tarea desatendida:
//   - Solo puede ejecutar comandos de SOLO LECTURA (modo solo lectura de Runit, con bubblewrap si está).
//   - Cualquier comando que pida confirmación se rechaza automáticamente y queda en el registro.
//   - Pasos del agente limitados (maxSteps, por defecto 3). Nunca se guarda ninguna clave en la tarea.
//   - Cada ejecución deja un registro en ~/.rit/logs/ y, si hay escritorio, una notificación.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { execFileSync } = require('child_process');
const { cfg, ready, P } = require('./config');
const S = require('./state');
const { out, bold, dim, acc, W, clip } = require('./ui');

const FILE = path.join(P.dir, 'schedules.json');
const LOGS = path.join(P.dir, 'logs');
const UNITS = path.join(os.homedir(), '.config', 'systemd', 'user');
const RIT = path.resolve(__dirname, '..', 'rit.js');
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MAX_STEPS = 3;

const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const load = () => { try { return JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { return []; } };
const saveAll = list => { fs.mkdirSync(P.dir, { recursive: true }); fs.writeFileSync(FILE, JSON.stringify(list, null, 2), { mode: 0o600 }); };

// ── programación: cron de 5 campos → OnCalendar de systemd ─────────────────────
// Admitido: minuto (0-59), hora (0-23 o *), día del mes y mes en *, día de la semana (0-6, rangos, listas).
function parseDays(s) {
  const set = new Set();
  for (const part of s.split(',')) {
    const m = part.match(/^([0-7])(?:-([0-7]))?$/);
    if (!m) throw new Error(__t('día de la semana: 0-6 (0 = domingo), rangos como 1-5 o listas como 1,3'));
    const a = +m[1], b = m[2] !== undefined ? +m[2] : a;
    if (a > b) throw new Error(__t('rango de días al revés: ') + part);
    for (let d = a; d <= b; d++) set.add(d % 7);
  }
  return [...set].sort((x, y) => x - y).map(d => DAYS[d]);
}
function toCalendar(expr) {
  const f = String(expr || '').trim().split(/\s+/);
  if (f.length !== 5) throw new Error(__t('la programación lleva 5 campos: minuto hora día mes día-semana'));
  const [min, hour, dom, mon, dow] = f;
  if (dom !== '*' || mon !== '*') throw new Error(__t('de momento solo se admiten días de la semana (día del mes y mes deben ser *)'));
  if (!/^\d{1,2}$/.test(min) || +min > 59) throw new Error(__t('minuto: un número 0-59'));
  if (hour !== '*' && !(/^\d{1,2}$/.test(hour) && +hour <= 23)) throw new Error(__t('hora: un número 0-23 o *'));
  const mm = String(+min).padStart(2, '0');
  const time = hour === '*' ? `*:${mm}:00` : `${String(+hour).padStart(2, '0')}:${mm}:00`;
  const days = dow === '*' ? [] : parseDays(dow);
  return (days.length ? days.join(',') + ' ' : '') + `*-*-* ${time}`;
}

// ── unidades de systemd ───────────────────────────────────────────────────────
const unitName = id => `rit-${id}`;
const q = s => `"${String(s).replace(/(["\\$`])/g, '\\$1')}"`;   // rutas entre comillas (espacios)
function unitText(e) {
  const svc = `[Unit]\nDescription=Runit: tarea ${e.id}\n\n[Service]\nType=oneshot\nExecStart=${q(process.execPath)} ${q(RIT)} --run-scheduled ${e.id}\n`;
  const tmr = `[Unit]\nDescription=Runit: programación ${e.id}\n\n[Timer]\nOnCalendar=${e.calendar}\nPersistent=true\n\n[Install]\nWantedBy=timers.target\n`;
  return { svc, tmr };
}
const systemctl = (...a) => execFileSync('systemctl', ['--user', ...a], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 10000 });
function systemdOk() { try { systemctl('show-environment'); return true; } catch { return false; } }
function isActive(e) { try { return systemctl('is-active', unitName(e.id) + '.timer').trim() === 'active'; } catch { return false; } }

function activate(e) {
  fs.mkdirSync(UNITS, { recursive: true });
  const { svc, tmr } = unitText(e);
  fs.writeFileSync(path.join(UNITS, unitName(e.id) + '.service'), svc, { mode: 0o644 });
  fs.writeFileSync(path.join(UNITS, unitName(e.id) + '.timer'), tmr, { mode: 0o644 });
  systemctl('daemon-reload');
  systemctl('enable', '--now', unitName(e.id) + '.timer');
}
function deactivate(e) {
  try { systemctl('disable', '--now', unitName(e.id) + '.timer'); } catch {}
  for (const ext of ['.service', '.timer']) { try { fs.unlinkSync(path.join(UNITS, unitName(e.id) + ext)); } catch {} }
  try { systemctl('daemon-reload'); } catch {}
}

// ── alta / baja / listado ─────────────────────────────────────────────────────
// Devuelve la tarea nueva. Lanza error si la programación o el sistema no sirven.
function add(expr, task) {
  const text = String(task || '').trim();
  if (!text) throw new Error(__t('falta la tarea: /schedule add "<programación>" "<tarea>"'));
  const calendar = toCalendar(expr);
  if (!systemdOk()) throw new Error(__t('hace falta systemd de usuario (Linux con systemctl --user). En otros sistemas, ejecuta a mano: rit --run-scheduled <id>'));
  const e = { id: crypto.randomBytes(3).toString('hex'), expr: String(expr).trim(), calendar, task: text, maxSteps: MAX_STEPS, created: new Date().toISOString() };
  activate(e);                                                       // si esto falla, no se guarda nada
  saveAll([...load(), e]);
  return e;
}
function remove(id) {
  const list = load(), e = list.find(x => x.id === id);
  if (!e) return null;
  deactivate(e);
  saveAll(list.filter(x => x.id !== id));
  return e;
}

// Texto de la notificación de una ejecución. Un fallo sale con urgencia crítica y la ruta de su registro.
// El separador | de las notificaciones se sustituye dentro del texto para no romper los campos.
const safe = t => String(t || '').replace(/\|/g, '/').replace(/\s+/g, ' ').trim();
function noticeSpec(e, error, answer, file) {
  const log = `log=${path.basename(file)}`;
  if (error) return `Runit · ${__t('tarea fallida')} ${e.id} | ${clip(safe(error), 140)} | urgency=critical | ${log}`;
  return `Runit · ${clip(safe(e.task), 50)} | ${clip(safe(answer), 120)} | ${log}`;
}

// ── ejecución desatendida (la llama systemd o /schedule run) ──────────────────
async function runScheduled(id) {
  const e = load().find(x => x.id === id);
  if (!e) { process.stderr.write(`no existe la tarea ${id}\n`); process.exitCode = 1; return null; }
  if (!ready()) { process.stderr.write('falta la API key de Runit\n'); process.exitCode = 1; return null; }
  fs.mkdirSync(LOGS, { recursive: true });
  const file = path.join(LOGS, `${e.id}-${stamp()}.log`);
  const { agent } = require('./agent');
  const denyAll = async () => 'n';                                    // ninguna confirmación: se rechaza todo lo que la pida
  const prev = { mode: S.mode, roCall: S.roCall, acceptAll: S.acceptAll, boxed: S.boxed, steps: cfg.agentSteps };
  Object.assign(S, { mode: 'agent', roCall: true, acceptAll: false, boxed: false, history: [], term: '', execNote: '' });
  cfg.agentSteps = Math.min(cfg.agentSteps || MAX_STEPS, e.maxSteps || MAX_STEPS);
  let answer = null, error = '';
  try {
    answer = await agent(e.task, denyAll, false);
    if (answer === null) error = __t('sin respuesta (revisa la conexión o la API)');
  } catch (err) { error = err.message; }
  finally { Object.assign(S, { mode: prev.mode, roCall: prev.roCall, acceptAll: prev.acceptAll, boxed: prev.boxed }); cfg.agentSteps = prev.steps; }

  const body = [`# ${__t('tarea')} ${e.id} · ${new Date().toISOString()}`, `${__t('petición')}: ${e.task}`, '',
    error ? `${__t('error')}: ${error}` : (answer || '').trim()].join('\n');
  fs.writeFileSync(file, body + '\n', { mode: 0o600 });
  try { require('./exec').xlog({ decision: 'programada', tarea: e.id, resultado: error ? 'error' : 'ok', registro: file }); } catch {}
  try {                                                               // notificación: best effort, nunca rompe la ejecución
    require('./notify').send(noticeSpec(e, error, answer, file));
  } catch {}
  return { file, error, answer };
}

// ── comando /schedule ─────────────────────────────────────────────────────────
// Divide la línea en palabras respetando comillas dobles y simples.
function tokenize(s) {
  const re = /"((?:[^"\\]|\\.)*)"|'([^']*)'|(\S+)/g; const out = []; let m;
  while ((m = re.exec(String(s)))) out.push(m[1] !== undefined ? m[1].replace(/\\(.)/g, '$1') : m[2] !== undefined ? m[2] : m[3]);
  return out;
}

async function command(arg, ctx = {}) {
  const [sub = '', ...rest] = tokenize(arg || '');
  const ask = async p => ctx.q ? String((await ctx.q(p)) || '').trim() : '';
  const warn = t => out(`  ${bold('!')} ${t}\n`);
  const ok = t => out(`  ${acc('✔')} ${t}\n`);
  const list = load();

  if (sub === 'add') {
    const expr = rest[0], task = rest.slice(1).join(' ');
    if (!expr || !task) return warn(__t('uso: /schedule add "<programación>" "<tarea>"  ej.: "0 9 * * 1-5"'));
    let cal;
    try { cal = toCalendar(expr); } catch (e) { return warn(e.message); }
    out(`\n  ${bold(__t('Tarea programada'))}\n`);
    out(`  ${dim(__t('cuándo'))}   ${expr}  ${dim('→ ' + cal)}\n`);
    out(`  ${dim(__t('tarea'))}    ${task}\n`);
    out(`  ${dim(__t('límites'))}  ${__t('solo lectura, sin confirmaciones, máx.')} ${MAX_STEPS} ${__t('pasos')}\n\n`);
    if (!ctx.q) return warn(__t('necesito confirmación: ejecuta esto en la sesión de Runit'));
    if (!/^s/i.test(await ask(`  ${__t('¿activar?')} [s/N] `))) return out(dim(`  ${__t('no se activó nada')}\n`));
    try { const e = add(expr, task); ok(`${__t('activa')} · id ${e.id} · ${__t('próxima ejecución según systemd (systemctl --user list-timers)')}`); }
    catch (e) { warn(e.message); }
    return;
  }
  if (sub === 'list' || sub === '') {
    if (!list.length) return out(dim(`  ${__t('sin tareas programadas · /schedule add "0 9 * * *" "tarea"')}\n`));
    out('\n');
    for (const e of list) out(`  ${acc(e.id)}  ${e.expr.padEnd(14)} ${isActive(e) ? acc(__t('activa')) : dim(__t('inactiva'))}  ${clip(e.task, Math.max(10, W() - 40))}\n`);
    return out('\n');
  }
  if (sub === 'rm') {
    const e = list.find(x => x.id === rest[0]);
    if (!e) return warn(__t('no existe esa tarea (ver /schedule list)'));
    if (!/^s/i.test(await ask(`  ${__t('¿quitar la tarea')} ${e.id} "${clip(e.task, 40)}"? [s/N] `))) return;
    remove(e.id); return ok(`${__t('quitada')} ${e.id}`);
  }
  if (sub === 'run') {
    const e = list.find(x => x.id === rest[0]);
    if (!e) return warn(__t('no existe esa tarea (ver /schedule list)'));
    out(dim(`  ${__t('ejecutando ahora la tarea')} ${e.id}…\n`));
    const r = await runScheduled(e.id);
    if (r) out(`\n${(r.error ? '! ' + r.error : (r.answer || '').trim()).split('\n').map(l => '  ' + l).join('\n')}\n\n  ${dim(r.file)}\n`);
    return;
  }
  if (sub === 'log') {
    const id = rest[0];
    let files = []; try { files = fs.readdirSync(LOGS).filter(f => f.startsWith(id + '-')).sort(); } catch {}
    if (!files.length) return out(dim(`  ${__t('sin registros para esa tarea')}\n`));
    const f = path.join(LOGS, files[files.length - 1]);
    return out(fs.readFileSync(f, 'utf8').split('\n').map(l => '  ' + l).join('\n') + '\n');
  }
  warn(__t('uso: /schedule add|list|run|log|rm'));
}

module.exports = { command, add, remove, load, toCalendar, parseDays, runScheduled, tokenize, unitText, noticeSpec, MAX_STEPS };
