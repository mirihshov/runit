'use strict';
const { NAME } = require('./names');
const { __t } = require('./i18n');
// Leer la terminal del usuario. Fuentes (en orden): sesión grabada (rit --rec) · tmux · kitty · wezterm.
// Lo leído pasa por redact() antes de salir hacia la IA.
const fs = require('fs');
const { spawnSync } = require('child_process');
const { cfg, key, P } = require('./config');
const S = require('./state');

// ── limpieza de secuencias de escape, \r y backspaces ──
const OSC = /\x1b\][^\x07\x1b]*(?:\x07|\x1b\\)/g, CSI = /\x1b\[[0-9;?<>=!]*[ -\/]*[@-~]/g, ESC2 = /\x1b[()#][A-Za-z0-9]|\x1b[=>78MDEHNOZc]/g;
function clean(raw) {
  return raw.replace(OSC, '').replace(CSI, '').replace(ESC2, '').split('\n').map(l => {
    l = l.replace(/\r+$/, ''); const i = l.lastIndexOf('\r'); if (i >= 0) l = l.slice(i + 1);
    while (/[^\x08]\x08/.test(l)) l = l.replace(/[^\x08]\x08/, '');
    return l.replace(/[\x00-\x08\x0b-\x1f\x7f]/g, '').trimEnd();
  });
}

// ── oculta claves y contraseñas evidentes ──
const SECRET = /\b(?:sk-[A-Za-z0-9_-]{16,}|nvapi-[A-Za-z0-9_-]{16,}|gh[pousr]_[A-Za-z0-9]{20,}|glpat-[A-Za-z0-9_-]{16,}|xox[abprs]-[A-Za-z0-9-]{10,}|AKIA[0-9A-Z]{16})\b/g;
function redact(t) {
  let s = String(t).replace(SECRET, '[oculto]')
    .replace(/(Bearer\s+)[A-Za-z0-9._~+\/=-]{16,}/gi, '$1[oculto]')
    .replace(/((?:password|passwd|pwd|secret|token|api[_-]?key)\s*[=:]\s*)\S+/gi, '$1[oculto]');
  const k = key(); if (k && k.length > 8) s = s.split(k).join('[oculto]');
  return s;
}

const sh = (c, a) => { const r = spawnSync(c, a, { encoding: 'utf8', timeout: 3000, maxBuffer: 8e6 }); return !r.error && r.status === 0 ? r.stdout : null; };
function tail(file, bytes = 262144) {
  try { const st = fs.statSync(file), len = Math.min(st.size, bytes), b = Buffer.alloc(len), fd = fs.openSync(file, 'r'); fs.readSync(fd, b, 0, len, st.size - len); fs.closeSync(fd); return b.toString('utf8'); } catch { return null; }
}
function sources() {
  const n = (cfg.termLines || 80) * 4, e = process.env, L = [];
  if (e.RIT_REC) L.push([__t('grabación'), () => tail(P.term)]);
  if (e.TMUX && e.TMUX_PANE) L.push(['tmux', () => sh('tmux', ['capture-pane', '-p', '-J', '-t', e.TMUX_PANE, '-S', String(-n)])]);
  if (e.KITTY_WINDOW_ID) L.push(['kitty', () => sh('kitten', ['@', 'get-text', '--extent=all']) ?? sh('kitty', ['@', 'get-text', '--extent=all'])]);
  if (e.WEZTERM_PANE) L.push(['wezterm', () => sh('wezterm', ['cli', 'get-text', '--pane-id', e.WEZTERM_PANE, '--start-line', String(-n)])]);
  return L;
}

function read() {
  for (const [src, f] of sources()) {
    const raw = f(); if (raw == null) continue;
    let lines = clean(raw); while (lines.length && !lines[lines.length - 1]) lines.pop();
    let text = redact(lines.slice(-(cfg.termLines || 80)).join('\n'));
    if (text.length > 6000) text = text.slice(-6000);
    if (text.trim()) return { text, src, lines: text.split('\n').length };
  }
  return null;
}
const help = () => __t(`No puedo leer esta terminal. Usa tmux (o kitty con allow_remote_control, o wezterm), o abre una terminal grabada con: ${NAME} --rec`);

// ¿la petición habla de lo que hay en pantalla?
const HINT = new RegExp('(?<![\\p{L}])(?:errors?|errores|fall[óo]|falla|fallo|fallando|excepci[óo]n|traceback|stack ?trace|arriba|anterior|[úu]ltim[oa] (?:comando|error|salida)|pantalla|terminal|salida|output|qu[ée] pas[óo]|acab[oa]|arregla|soluciona|no funciona|por qu[ée] (?:falla|no)|fix (?:this|it)|what happened|(?:the |this )?(?:last|previous) (?:command|error|output)|(?:does ?n.?t|does not|not) work(?:ing)?|(?:why )?(?:is|did) (?:it|this) fail(?:ing|ed)?|failed|failing|exception|above|screen)(?![\\p{L}])', 'iu');
const wantTerm = t => HINT.test(t) || (/(?<![\p{L}])(?:esto|eso)(?![\p{L}])/iu.test(t) && t.trim().split(/\s+/).length <= 8);

// Prepara S.term para la petición; devuelve { note } para mostrar qué se leyó (o null si no aplica).
function attach(text) {
  S.term = '';
  const m = S.termForce || cfg.readTerm || 'auto';
  if (m === 'off' || (m === 'auto' && !wantTerm(text))) return null;
  const r = read();
  if (!r) return { note: __t(`◧ sin acceso a la terminal (usa tmux o ${NAME} --rec)`) };
  S.term = r.text;
  return { note: `${__t("◧ leyó ")}${r.lines}${__t(" líneas de la terminal · ")}${r.src}` };
}

module.exports = { read, attach, redact, clean, wantTerm, help };
