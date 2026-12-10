'use strict';
const { safeCwd } = require('./cwd');
const { FenceGate, parse: parseFence } = require('./fence');
const { syntaxError } = require('./verify');
// Suma el consumo de una petición: total, entrada y salida, y la última petición (para /tokens y la barra).
// Entrada/salida acumuladas; con tokenBudget, avisa al pasar el 80 %.
function tokTag() {
  const b = cfg.tokenBudget || 0, base = `↑${fmt(S.tin || 0)} ↓${fmt(S.tout || 0)}`;
  if (b > 0 && S.tok >= b * 0.8) return ` ${base} ⚠ ${Math.round(S.tok / b * 100)}%`;
  return base;
}
function addUse(r) {
  S.tok += r.tokens || 0; S.tin = (S.tin || 0) + (r.tin || 0); S.tout = (S.tout || 0) + (r.tout || 0);
  S.last = { in: r.tin || 0, out: r.tout || 0 }; S.reqs = (S.reqs || 0) + 1;
}
const { __t } = require('./i18n');
// Preguntar a la IA (con streaming) y la línea de estado (HUD).
const { cfg, ready } = require('./config');
const Pol = require('./policy');
const S = require('./state');
const { complete } = require('./api');
const { attach } = require('./termread');
const { out, bold, dim, W, cols, vlen, clip, fmt, short, wrapText, spinner, streamer, acc, accb, shade, meter } = require('./ui');
const { mdStream } = require('./markdown');
// Salida en streaming: Markdown renderizado (tablas, listas, código) salvo /set markdown off.
const streamOut = prefix => cfg.markdown === false ? require('./ui').streamer(prefix) : mdStream(prefix);

async function ask(userText) {
  if (S.execNote) { userText = S.execNote + '\n' + userText; S.execNote = ''; }
  const th = attach(userText); if (th) out(dim('  ' + th.note) + '\n');
  let stop = spinner(() => S.think ? __t('razonando') : (S.mode || cfg.mode) === 'cmd' ? __t('generando comando') : __t('pensando'));
  S.onRetry = m => { stop(); out(dim('  ↻ ' + m) + '\n'); stop = spinner(() => S.think ? __t('razonando') : __t('pensando')); };
  let first = true; const sw = streamOut('  '); const t0 = Date.now();
  const gate = new FenceGate(t => sw.push(t));                   // igual que el modo con caja: bloques verificados antes de mostrarse
  S.busy = true;
  try {
    const r = await complete(userText, p => {
      if (first) { stop(); first = false; out(bold('● ')); }
      gate.push(p);
    });
    gate.end();
    if (first) stop(); else sw.end();
    S.ms = Date.now() - t0; addUse(r);
    out('\n');
    if (r.cut) out(dim(__t('  ⚠ respuesta cortada · /set maxTokens 8192\n')));
    return await repairBlocks(r.text, gate.bad, '  ');
  } catch (e) {
    if (first) stop();
    out(e.name === 'AbortError' ? dim(__t('\n  ⏹ cancelado\n')) : bold(`\n  ✖ ${e.message}\n`));
    return null;
  } finally { S.busy = false; S.abort = null; S.onRetry = null; }
}

// Respuesta "de llamada suelta" (rit "..."): una tarjeta con barra lateral, sin sesión ni prompt.
//   ┌─ Runit · modo · modelo
//   │ respuesta con márgenes
//   └─ tokens · tiempo · ↺ contexto · carpeta
// Un comando con error de sintaxis se pide corregido a la IA (una vez). La versión corregida también se verifica:
// si no pasa, queda el aviso y no se propone nada.
async function repairBlocks(text, bad, bar) {
  if (!bad.length || cfg.autoRepair === false) return text;
  for (const b of bad) {
    out(bar + dim(__t('↻ corrigiendo el comando · ') + clip(b.why, 70)) + '\n');
    let fixed = null;
    try {
      const fix = await complete(`[sistema: este comando no pasó la comprobación de sintaxis (${b.why}). Devuelve solo el comando corregido en un bloque \`\`\`sh, sin explicación.]\n\`\`\`sh\n${b.code}\n\`\`\``, () => {});
      addUse(fix);
      const m = fix.text.match(/```(?:sh|bash|zsh)?\n([\s\S]*?)\n```/);
      if (m && m[1].trim() && !syntaxError(m[1])) fixed = m[1];
    } catch {}
    if (fixed) {
      text = text.replace(b.raw, '```sh\n' + fixed + '\n```');
      out(bar + acc(__t('✔ corregido: ')) + fixed.split('\n')[0] + '\n');
    } else out(bar + dim(__t('✖ no se pudo corregir; no se propone')) + '\n');
  }
  return text;
}

async function askBoxed(userText, head = '', opts = {}) {
  if (S.execNote) { userText = S.execNote + '\n' + userText; S.execNote = ''; }
  const mode = S.mode || cfg.mode, carried = Math.floor(S.history.length / 2), bar = acc('  │ ');
  out('\n' + acc('  ╭─ ') + accb('Runit') + dim(clip(` · ${head || mode} · ${cfg.model}${Pol.readOnly() ? __t(' · solo lectura') : ''}${S.acceptAll ? __t(' · aceptar todo') : ''}`, Math.max(8, cols() - 14))) + '\n');
  const th = opts.term === false ? null : attach(userText); if (th) out(bar + dim(th.note) + '\n');
  const lbl = () => S.think ? __t('razonando') : mode === 'cmd' ? __t('generando comando') : mode === 'agent' ? __t('investigando') : __t('pensando');
  let stop = spinner(lbl, bar);
  S.onRetry = m => { stop(); out(bar + dim('↻ ' + m) + '\n'); stop = spinner(lbl, bar); };
  let first = true, tail = ''; const sw = streamOut(bar); const t0 = Date.now();
  const gate = new FenceGate(t => sw.push(t));                   // los bloques de código se verifican antes de mostrarse
  S.busy = true;
  try {
    const r = await complete(userText, p => { if (first) { stop(); first = false; out(bar); } gate.push(p); tail = (tail + p).slice(-8); });
    gate.end();
    if (first) { stop(); out(bar + dim(__t('(respuesta vacía)'))); tail = ''; } else sw.end();
    S.ms = Date.now() - t0; addUse(r);
    if (cfg.markdown === false && !/\n\s*$/.test(tail)) out('\n');   // el renderizador Markdown ya cierra la última línea; en texto plano hay que cerrarla aquí
    const foot = `${fmt(r.tokens)} tok · ${(S.ms / 1000).toFixed(1)}s${carried ? ' · ↺' + carried : ''}${r.cut ? __t(' · ⚠ cortada (/set maxTokens 8192)') : ''} · ${short(safeCwd())}`;
    out(acc('  ╰─ ') + dim(clip(foot, cols() - 6)) + '\n');
    return await repairBlocks(r.text, gate.bad, bar);
  } catch (e) {
    if (first) stop(); else { sw.end(); out('\n'); }
    const msg = e.name === 'AbortError' ? dim(__t('⏹ cancelado')) : null;
    out(msg ? bar + msg + '\n' : wrapText('✖ ' + e.message, W() - 6).map(l => bar + bold(l) + '\n').join(''));
    out(acc('  ╰─') + '\n');
    return null;
  } finally { S.busy = false; S.abort = null; S.onRetry = null; }
}

// ── ── modo · modelo · contexto · tokens · ms · carpeta ──
function hud() {
  if (!cfg.hud) return;
  const cap = cfg.maxHistory * 2, n = Math.round(Math.min(S.history.length, cap) / cap * 6);
  const bar = meter(n, 6);
  const mode = (S.shell ? 'shell' : S.mode || cfg.mode) + (ready() ? '' : ' ⚠') + (Pol.readOnly() ? __t(' solo lectura') : '') + (S.acceptAll ? __t(' todo') : '');
  const pq = require('./queue').pendingCount();
  const sets = [
    [accb(mode), ...(pq ? [acc(`${__t('cola')} ${pq}`)] : []), dim(cfg.model), bar, tokTag(), dim(S.ms ? S.ms + 'ms' : '—'), dim(short(safeCwd()))],
    [accb(mode), ...(pq ? [acc(`${__t('cola')} ${pq}`)] : []), dim(cfg.model), bar, tokTag()],
    [accb(mode), dim(cfg.model)],
    [accb(mode)],
  ];
  let s;
  for (const p of sets) { s = p.join(dim(' · ')); if (vlen(s) <= cols() - 6) break; }
  out(shade() + ' ' + s + ' ' + dim('─'.repeat(Math.max(2, W() - vlen(s) - 6))) + '\n');
}

module.exports = { ask, askBoxed, hud };
