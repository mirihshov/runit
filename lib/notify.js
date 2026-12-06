'use strict';
const { __t } = require('./i18n');
// Notificaciones ricas: título, mensaje, BARRA DE PROGRESO, LOG (últimas líneas), urgencia y BOTONES de acción.
//   notify Título | mensaje | progress=60 | urgency=critical | log=última línea | button=Ver registro:log | button=Copiar:copy
// Botones (solo estas acciones, nunca comandos): log = abre ~/.rit/exec.log · copy[=texto] = copia el texto (por defecto el mensaje) · open=https://… = abre un enlace.
// Linux: notify-send (barra con -h int:value, se actualiza en el sitio, botones con --action) · macOS: terminal-notifier (botones) u osascript · sin escritorio: tarjeta en la terminal con menú de botones.
// Los botones se esperan en un proceso aparte (--helper), así siguen funcionando aunque `rit` ya haya terminado.
const fs = require('fs'), path = require('path');
const { spawn, spawnSync } = require('child_process');

const clip = (s, n) => { const a = [...String(s)]; return a.length > n ? a.slice(0, n - 1).join('') + '…' : String(s); };
const hasBin = c => spawnSync('sh', ['-c', 'command -v "$1" >/dev/null 2>&1', 'sh', c]).status === 0;
const isWSL = () => { try { return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch { return false; } };
const gui = () => process.platform === 'darwin' || !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY || process.env.DBUS_SESSION_BUS_ADDRESS);
const ICON = path.join(__dirname, '..', 'assets', 'runit_Icono.png');
const bar = (p, n = 10) => { const f = Math.round(Math.max(0, Math.min(100, p)) / 100 * n); return '▰'.repeat(f) + '▱'.repeat(n - f); };

// "Título | mensaje | progress=40 | button=Etiqueta:acción" → especificación validada
function parse(arg) {
  const parts = String(arg).split('|').map(s => s.trim());
  const spec = { title: clip(parts.shift() || 'Runit', 80), msg: '', buttons: [], urgency: 'normal' };
  for (const p of parts) {
    let m;
    if ((m = p.match(/^progress\s*=\s*(\d{1,3})\s*%?$/i))) spec.progress = Math.min(100, +m[1]);
    else if ((m = p.match(/^urgency\s*=\s*(low|normal|critical)$/i))) spec.urgency = m[1].toLowerCase();
    else if ((m = p.match(/^log\s*=\s*([\s\S]+)$/i))) spec.log = m[1].split(/\\n|\n/).slice(-4).map(l => clip(l, 90)).join('\n');
    else if ((m = p.match(/^button\s*=\s*([^:]{1,24}):(log|copy|open)(?:=([\s\S]*))?$/i))) {
      if (spec.buttons.length < 3) spec.buttons.push({ label: m[1].trim(), kind: m[2].toLowerCase(), arg: (m[3] || '').trim() });
    } else spec.msg = spec.msg ? spec.msg + ' ' + p : p;
  }
  spec.msg = clip(spec.msg || spec.title, 200);
  return spec;
}
function check(spec) {                                   // los botones de "open" solo admiten http/https
  spec.buttons = (spec.buttons || []).filter(b => b.kind !== 'open' || /^https?:\/\/[^\s]+$/i.test(b.arg)).slice(0, 3);
  spec.buttons.forEach(b => { if (b.kind === 'copy') b.arg = clip(b.arg || spec.msg, 2000); });
  return spec;
}
const body = s => [s.progress != null ? `${bar(s.progress)} ${s.progress}%` : '', s.msg !== s.title ? s.msg : '', s.log || ''].filter(Boolean).join('\n');

let CAPS; const caps = () => CAPS ||= (() => {
  if (!hasBin('notify-send')) return {};
  const h = (spawnSync('notify-send', ['--help'], { encoding: 'utf8' }).stdout || '');
  return { action: /--action/.test(h), id: /--print-id/.test(h) };
})();

// Ejecuta el botón elegido.
async function doButton(b) {
  const A = require('./actions');
  if (b.kind === 'log') return A.runAction({ type: 'open', target: require('./config').P.xlog });
  if (b.kind === 'copy') return A.runAction({ type: 'copy', text: b.arg });
  if (b.kind === 'open') return A.runAction({ type: 'open', target: b.arg, url: true });
}

// Espera la respuesta del usuario a una notificación con botones (en un proceso aparte).
function waitButtons(spec) {
  const key = 'rit-' + (spec.key || 'n');
  let pick = '';
  if (process.platform === 'darwin' && hasBin('terminal-notifier')) {
    const r = spawnSync('terminal-notifier', ['-title', spec.title, '-message', body(spec), '-group', key, '-actions', spec.buttons.map(b => b.label).join(','), '-timeout', '30'], { encoding: 'utf8', timeout: 40000 });
    pick = (r.stdout || '').trim();
    const b = spec.buttons.find(x => x.label === pick); return b && doButton(b);
  }
  const args = ['-a', 'Runit', '-u', spec.urgency, '-t', '30000', '-h', `string:x-canonical-private-synchronous:${key}`, '-h', `string:x-dunst-stack-tag:${key}`];
  if (fs.existsSync(ICON)) args.push('-i', ICON);
  if (spec.progress != null) args.push('-h', `int:value:${spec.progress}`);
  spec.buttons.forEach((b, i) => args.push('-A', `${i}=${b.label}`));
  args.push('--', spec.title, body(spec));
  const r = spawnSync('notify-send', args, { encoding: 'utf8', timeout: 40000 });
  pick = (r.stdout || '').trim();
  const b = spec.buttons[Number(pick)]; return pick !== '' && b && doButton(b);
}

// Tarjeta en la terminal (sin escritorio): barra, log y botones como menú.
async function terminalCard(spec, quiet) {
  process.stdout.write('\x07');
  if (quiet) return { code: 0 };
  const UI = require('./ui'), w = Math.min(UI.cols() - 4, 80);
  const lines = [...(spec.progress != null ? [UI.acc(bar(spec.progress, 20)) + ' ' + spec.progress + '%'] : []), ...(spec.msg !== spec.title ? [spec.msg] : []), ...(spec.log ? spec.log.split('\n').map(l => UI.dim(l)) : [])];
  const mark = spec.urgency === 'critical' ? UI.inv(' ! ') + ' ' : '';
  process.stdout.write('\n' + UI.box(lines, { title: mark + UI.accb(spec.title), w, shadow: false }).map(l => '  ' + l).join('\n') + '\n');
  if (spec.buttons.length && process.stdin.isTTY) {
    const r = await UI.select([...spec.buttons.map(b => ({ label: b.label, value: b })), { label: __t('Cerrar'), value: null }], { title: [UI.dim(__t('  acciones'))], echo: false });
    if (r && r.value) await doButton(r.value);
  }
  return { code: 0, note: __t('sin notificaciones de escritorio: se muestra en la terminal') };
}

// API: send(spec | texto) → { code, note? }.  opts.quiet: sin tarjeta en la terminal si no hay escritorio (avisos automáticos).
async function send(input, opts = {}) {
  const spec = check(typeof input === 'string' ? parse(input) : { title: 'Runit', buttons: [], urgency: 'normal', ...input });
  spec.msg = clip(spec.msg || spec.title, 200);
  if (process.platform === 'darwin' && !hasBin('terminal-notifier') || process.platform === 'darwin' && !spec.buttons.length) {
    const q = s => s.replace(/[\\"]/g, '\\$&');
    const r = spawnSync('osascript', ['-e', `display notification "${q(body(spec))}" with title "${q(spec.title)}"`], { timeout: 4000 });
    return r.status === 0 ? { code: 0 } : { code: 1, err: __t('osascript falló') };
  }
  if (process.platform === 'darwin') { spawn(process.execPath, [__filename, '--helper', JSON.stringify(spec)], { detached: true, stdio: 'ignore' }).unref(); return { code: 0 }; }
  if (process.platform === 'linux' && !isWSL() && hasBin('notify-send') && gui()) {
    if (spec.buttons.length && caps().action) { spawn(process.execPath, [__filename, '--helper', JSON.stringify(spec)], { detached: true, stdio: 'ignore' }).unref(); return { code: 0 }; }
    const key = 'rit-' + (spec.key || 'n');
    const args = ['-a', 'Runit', '-u', spec.urgency, '-t', '8000', '-h', `string:x-canonical-private-synchronous:${key}`, '-h', `string:x-dunst-stack-tag:${key}`];
    if (fs.existsSync(ICON)) args.push('-i', ICON);
    if (spec.progress != null) args.push('-h', `int:value:${spec.progress}`);
    args.push('--', spec.title, body(spec));
    if (spawnSync('notify-send', args, { timeout: 4000 }).status === 0) return { code: 0, note: spec.buttons.length ? __t('tu notify-send no soporta botones (libnotify ≥ 0.7.10): se muestran sin ellos') : undefined };
  }
  return terminalCard(spec, opts.quiet);
}

if (require.main === module && process.argv[2] === '--helper') {
  (async () => { try { await waitButtons(JSON.parse(process.argv[3])); } catch {} process.exit(0); })();
}
module.exports = { send, parse, check, bar, body };
