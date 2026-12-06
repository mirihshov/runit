'use strict';
const { __t } = require('./i18n');
// Estilo de Runit: texto neutro + un único acento verde (#b2bf83). Utilidades de terminal.
const os = require('os');
const E = '\x1b[';
const out = s => process.stdout.write(s);
const bold = s => `${E}1m${s}${E}0m`;
const dim = s => `${E}2m${s}${E}0m`;
const inv = s => `${E}7m${s}${E}0m`;
// Acento: turquesa #10baba. Color verdadero si la terminal lo soporta; si no, el color más cercano de 256 colores (37);
// y cian básico (36) en terminales de 8 colores. NO_COLOR (https://no-color.org) lo desactiva: el acento pasa a ser negrita.
// ── nivel de color ──  0 sin color · 1 16 colores · 2 256 colores · 3 color verdadero
// Auto: COLORTERM, terminales conocidos (Windows Terminal, kitty, VS Code, iTerm, WezTerm, GNOME/VTE…) y getColorDepth().
// Si tu terminal sí lo soporta pero no lo anuncia (ssh, sudo, tmux…): /set colors truecolor  ·  rit --colors lo comprueba.
let LEVEL = null;
function detect() {
  const e = process.env; let want = String(e.RIT_COLORS || '').toLowerCase();
  if (!want) { try { want = String(require('./config').cfg.colors || 'auto').toLowerCase(); } catch { want = 'auto'; } }
  if (e.NO_COLOR || /^(off|none|0)$/.test(want)) return 0;
  if (/^(true|truecolor|24bit|24)$/.test(want)) return 3;
  if (want === '256') return 2;
  if (/^(16|8|basic)$/.test(want)) return 1;
  if (/truecolor|24bit/i.test(e.COLORTERM || '')) return 3;
  if (e.WT_SESSION || e.KONSOLE_VERSION || e.WEZTERM_EXECUTABLE || e.KITTY_WINDOW_ID || e.ALACRITTY_SOCKET || Number(e.VTE_VERSION) >= 3600 ||
      /^(iTerm\.app|vscode|WezTerm|ghostty|Hyper|rio|WarpTerminal)$/i.test(e.TERM_PROGRAM || '') || /kitty|alacritty|wezterm|ghostty|direct|foot/i.test(e.TERM || '')) return 3;
  const d = process.stdout.getColorDepth ? process.stdout.getColorDepth() : 0;
  if (d >= 24) return 3;
  return /256color/.test(e.TERM || '') || d >= 8 ? 2 : 1;
}
const level = () => LEVEL === null ? (LEVEL = detect()) : LEVEL;
const resetColors = () => { LEVEL = null; };
const noColor = () => level() === 0;
const RST = () => noColor() ? '' : `${E}0m`;
const ACCENT = [16, 186, 186];
const LV = [0, 95, 135, 175, 215, 255];
function to256(r, g, b) {                                           // color RGB → el índice más cercano de la paleta xterm de 256
  const q = v => LV.reduce((bi, l, i) => Math.abs(l - v) < Math.abs(LV[bi] - v) ? i : bi, 0), ci = [q(r), q(g), q(b)], cr = ci.map(i => LV[i]);
  const dc = (r - cr[0]) ** 2 + (g - cr[1]) ** 2 + (b - cr[2]) ** 2;
  const gi = Math.max(0, Math.min(23, Math.round(((r + g + b) / 3 - 8) / 10))), gv = 8 + 10 * gi, dg = (r - gv) ** 2 + (g - gv) ** 2 + (b - gv) ** 2;
  return dg < dc ? 232 + gi : 16 + 36 * ci[0] + 6 * ci[1] + ci[2];
}
// 16 colores: el brillo decide el tono (cian tenue → cian → cian brillante → blanco) para que el degradado y el sombreado se sigan viendo.
// 16 colores: el TONO (rojo, amarillo, verde, cian, azul, magenta) y el brillo eligen el color ANSI, para que cualquier acento y su degradado se sigan viendo.
function ansi16(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = (r + g + b) / 3, sat = mx ? (mx - mn) / mx : 0;
  if (v >= 235 && sat < 0.25) return '97';
  if (sat < 0.18) return v >= 150 ? '37' : v >= 90 ? '90' : '2;37';
  const d = mx - mn;
  let h = mx === r ? 60 * (((g - b) / d) % 6) : mx === g ? 60 * ((b - r) / d + 2) : 60 * ((r - g) / d + 4);
  if (h < 0) h += 360;
  const n = h < 20 || h >= 340 ? 1 : h < 70 ? 3 : h < 170 ? 2 : h < 200 ? 6 : h < 260 ? 4 : 5;
  return v >= 120 ? String(90 + n) : v >= 70 ? String(30 + n) : '2;' + (30 + n);
}
const fgRGB = (r, g, b) => {
  const L = level();
  return L === 0 ? '' : L === 3 ? `${E}38;2;${r};${g};${b}m` : L === 2 ? `${E}38;5;${to256(r, g, b)}m` : `${E}${ansi16(r, g, b)}m`;
};
const fgc = () => fgRGB(...ACCENT);
const acc = s => noColor() ? bold(s) : `${fgc()}${s}${E}0m`;
const accb = s => noColor() ? bold(s) : `${E}1m${fgc()}${s}${E}0m`;

// ── sombreado (el lenguaje del logo): bloques ▓▒░ que se apagan del acento hacia el fondo ──
const mix = (c, k) => c.map(v => Math.round(v * k));
const SHADES = [ACCENT, mix(ACCENT, 0.74), mix(ACCENT, 0.5)];
// Color de acento (HEX): lo usan el logo, los marcos, las etiquetas ▓▒░ y todo lo que lleva color. Las listas se modifican EN SITIO para que todos los módulos lo vean.
const DEFAULT_ACCENT = '#10baba';
function normHex(h) {
  let t = String(h || '').trim().toLowerCase().replace(/^0x/, '').replace(/^#?/, '#');
  if (/^#[0-9a-f]{3}$/.test(t)) t = '#' + [...t.slice(1)].map(c => c + c).join('');
  return /^#[0-9a-f]{6}$/.test(t) ? t : null;
}
function setAccent(h) {
  const n = normHex(h); if (!n) return null;
  ACCENT.splice(0, 3, ...[1, 3, 5].map(i => parseInt(n.slice(i, i + 2), 16)));
  SHADES[1].splice(0, 3, ...mix(ACCENT, 0.74)); SHADES[2].splice(0, 3, ...mix(ACCENT, 0.5));
  return n;
}
const toHex = c => '#' + c.map(v => v.toString(16).padStart(2, '0')).join('');
const shadeAt = (i, g) => noColor() ? g : `${fgRGB(...SHADES[i])}${g}${E}0m`;
const shade = () => shadeAt(0, '▓') + shadeAt(1, '▒') + shadeAt(2, '░');              // etiqueta de sección: ▓▒░
const meter = (n, total) => acc('▓'.repeat(n)) + dim('░'.repeat(Math.max(0, total - n)));   // medidor: ▓▓▓░░░
// Barra de progreso con el frente difuminado: ████▓▒░     (para la pantalla de carga)
const progress = (n, total) => {
  let o = acc('█'.repeat(Math.min(n, total)));
  [[0, '▓'], [1, '▒'], [2, '░']].forEach(([k, g]) => { if (n + k < total) o += shadeAt(k, g); });
  return o + ' '.repeat(Math.max(0, total - n - 3));
};
const readline = require('readline');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const cols = () => process.stdout.columns || 80;
const W = () => Math.max(24, Math.min(cols() - 4, 90));
const ANSI = /\x1b\[[0-9;?]*[A-Za-z]/g;
const vlen = t => [...String(t).replace(ANSI, '')].length;
const clip = (s, n) => { const a = [...s]; return a.length > n ? a.slice(0, Math.max(1, n - 1)).join('') + '…' : s; };
const chunks = (s, n) => { const a = [...s], r = []; for (let i = 0; i < a.length; i += n) r.push(a.slice(i, i + n).join('')); return r.length ? r : ['']; };
const wrapText = (s, n) => {                       // parte un texto en líneas de ≤ n columnas
  const ls = []; let cur = '';
  for (const w of String(s).split(/\s+/).filter(Boolean)) {
    if (cur && [...cur].length + 1 + [...w].length > n) { ls.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w;
  }
  if (cur) ls.push(cur);
  return ls.length ? ls : [''];
};
const fmt = n => n >= 1000 ? (n / 1000).toFixed(1) + 'k' : String(n);
const expand = p => p.replace(/^~(?=\/|$)/, os.homedir());
const short = p => p.replace(os.homedir(), '~');

// Ejecuta fn con la terminal en modo normal (para hijos interactivos: vim, ssh...).
const cooked = fn => {
  const t = process.stdin.isTTY && process.stdin.setRawMode, was = process.stdin.isRaw;
  if (t) process.stdin.setRawMode(false);
  try { return fn(); } finally { if (t) process.stdin.setRawMode(!!was); }
};

function spinner(label, pre = '') {
  const f = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'; let i = 0; const t0 = Date.now();
  const id = setInterval(() => out(`\r${E}2K${pre}${acc(f[i++ % f.length])} ${dim((typeof label === 'function' ? label() : label) + ' ' + ((Date.now() - t0) / 1000).toFixed(1) + 's')}`), 80);
  return () => { clearInterval(id); out(`\r${E}2K`); };
}

// ── markdown mínimo en streaming: ``` → negrita, **x** → negrita ──
function stylize(chunk, st) {
  let o = '';
  if (!st.fence && st.bol !== false && /^#{1,6}$/.test(chunk)) { st.bol = false; st.head = true; if (!st.bold) { st.bold = true; return E + '1m'; } return ''; }   // # encabezado → solo negrita
  st.bol = chunk.endsWith('\n');
  for (let i = 0; i < chunk.length; i++) {
    if (chunk[i] === '\n' && st.head) { st.head = false; st.bold = false; o += E + '22m'; }
    if (chunk.startsWith('```', i)) {
      st.fence = !st.fence;
      o += st.fence ? dim('```') + E + '1m' : E + '22m' + dim('```');
      i += 2; continue;
    }
    if (chunk[i] === '\n' && st.prefix) { o += '\n' + st.prefix + (st.fence || st.bold ? E + '1m' : ''); continue; }
    if (!st.fence && chunk.startsWith('**', i)) { st.bold = !st.bold; o += E + (st.bold ? '1m' : '22m'); i += 1; continue; }
    // Si el modelo se cuela con otro markdown, la terminal solo admite negrita: se quitan los restos más típicos (`código` en línea).
    if (!st.fence && chunk[i] === '`' && chunk[i - 1] !== '`' && chunk[i + 1] !== '`') continue;
    o += chunk[i];
  }
  return o;
}

// ── ajuste de línea con márgenes (streaming) ──
function makeWrap(width, emit) {
  let col = 0, word = '', sp = false, fence = false;
  const vis = t => [...t.replace(/\*\*/g, '')].length;
  const flush = () => {
    if (!word) return;
    const w = word; word = '';
    if (w.startsWith('```')) { if (sp && col) { emit(' '); col++; } sp = false; emit(w); col += vis(w); fence = !fence; return; }
    if (fence) { emit(w); col += vis(w); return; }
    const n = vis(w);
    if (col > 0 && sp && col + 1 + n > width) { emit('\n'); col = 0; sp = false; }
    if (sp && col > 0) { emit(' '); col++; }
    sp = false; emit(w); col += n;
  };
  return {
    push(t) {
      for (const c of t) {
        if (c === '\n') { flush(); emit('\n'); col = 0; sp = false; }
        else if (c === ' ' || c === '\t') { flush(); if (fence || col === 0) { emit(c); col++; } else sp = true; }
        else word += c;
      }
    },
    end() { flush(); },
  };
}
function streamer(prefix = '  ') {
  const st = { fence: false, bold: false, prefix };
  return makeWrap(Math.max(30, W() - vlen(prefix)), t => out(stylize(t, st)));
}

// ── texto con ANSI: recorte por columnas visibles ──
function clipA(s, n) {
  if (vlen(s) <= n) return s;
  let o = '', v = 0, i = 0;
  while (i < s.length && v < n - 1) {
    const m = /^\x1b\[[0-9;?]*[A-Za-z]/.exec(s.slice(i, i + 40));
    if (m) { o += m[0]; i += m[0].length; continue; }
    const c = String.fromCodePoint(s.codePointAt(i)); o += c; i += c.length; v++;
  }
  return o + '…' + RST();
}
const plain = s => String(s).replace(ANSI, '');
const padA = (s, n) => s + ' '.repeat(Math.max(0, n - vlen(s)));

// ── marco redondeado al estilo Claude Code ──
//   ╭─ título ────────────╮
//   │  contenido          │░      (sombra ░ opcional, como en TheDraw)
//   ╰─ pie ───────────────╯░
//    ░░░░░░░░░░░░░░░░░░░░░░░
const edge = s => noColor() ? s : `${fgRGB(...ACCENT)}${s}${E}0m`;   // el marco usa el acento exacto de /accent
const FRAME_ROUND = { tl: '╭', tr: '╮', bl: '╰', br: '╯', h: '─', v: '│' };
function box(lines, { title = '', w = W(), pad = 1, shadow = false, foot = '', frame = FRAME_ROUND, edgeFn = edge } = {}) {
  w = Math.max(12, w);
  if (frame.none) {                                             // sin marco: solo el contenido, con su título arriba
    const head = title ? [title] : [];
    return [...head, ...lines.map(l => ' '.repeat(pad + 1) + l)];
  }
  const e = edgeFn;
  const inner = w - 2 - pad * 2, sp = ' '.repeat(pad), tl = title ? vlen(title) + 2 : 0;
  const top = e(frame.tl + frame.h) + (title ? ' ' + title + ' ' : '') + e(frame.h.repeat(Math.max(0, w - 3 - tl)) + frame.tr);
  const body = lines.map(l => { const t = clipA(l, inner); return e(frame.v) + sp + padA(t, inner) + sp + e(frame.v); });
  const bot = foot ? e(frame.bl + frame.h) + ' ' + foot + ' ' + e(frame.h.repeat(Math.max(0, w - 5 - vlen(foot))) + frame.br) : e(frame.bl + frame.h.repeat(w - 2) + frame.br);
  const all = [top, ...body, bot];
  if (!shadow) return all;
  const g = shadeAt(2, '░');
  return [...all.map((l, i) => i ? l + g : l), ' ' + shadeAt(2, '░'.repeat(w))];
}
// Color propio para un tema: hex (#rrggbb) → función que pinta un texto; null si no hay color (o NO_COLOR).
const colorFn = (hex, bold = false) => {
  const h = normHex(hex);
  if (!h || noColor() || level() === 0) return null;
  const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
  return s => `${bold ? E + '1m' : ''}${fgRGB(r, g, b)}${s}${E}0m`;
};
// Línea divisoria dentro de un marco / entre secciones.
const rule = (n, ch = '─') => edge(ch.repeat(Math.max(0, n)));

// ── menú interactivo (↑↓ · enter · números · atajos · esc) ──
// items: [{ label, desc?, key?, value?, mark? }] → devuelve el elemento elegido, null si se cancela, undefined si no hay terminal interactiva.
// o: { title (línea/s ya estilizadas), filter (escribe para filtrar), max, start, hint, echo:false }
function select(items, o = {}) {
  const stdin = process.stdin;
  if (!stdin.isTTY || !process.stdout.isTTY || !stdin.setRawMode || process.env.RIT_NOMENU) return Promise.resolve(undefined);
  return new Promise(resolve => {
    readline.emitKeypressEvents(stdin);
    const all = items.filter(Boolean), numbered = !o.filter;
    let q = o.initial || '', sel = Math.max(0, Math.min(o.start || 0, all.length - 1)), top = 0, drawn = 0;
    const max = Math.max(3, Math.min(o.max || 10, (process.stdout.rows || 24) - 7));
    const view = () => q ? all.filter(it => plain(o.byLabel ? it.label : it.label + ' ' + (it.desc || '')).toLowerCase().includes(q.toLowerCase())) : all;
    const erase = () => { if (drawn) out(`${E}${drawn}A\r${E}J`); drawn = 0; };
    const draw = () => {
      const list = view(), w = cols() - 1;
      if (sel >= list.length) sel = Math.max(0, list.length - 1);
      if (sel < top) top = sel;
      if (sel >= top + max) top = sel - max + 1;
      const L = [];
      if (o.title) L.push(...[].concat(o.title));
      if (o.filter) L.push('  ' + dim(__t('buscar › ')) + q + acc('▏') + (list.length < all.length ? dim(`   ${list.length}/${all.length}`) : ''));
      if (top > 0) L.push(dim(`    ↑ ${top}${__t(" más")}`));
      const lw = Math.max(0, ...list.map(it => vlen(it.label) + (it.mark ? 2 : 0)));
      list.slice(top, top + max).forEach((it, k) => {
        const i = top + k, on = i === sel, num = numbered ? `${all.indexOf(it) + 1}. ` : '';
        const lab = (on ? accb(plain(it.label)) : it.label) + (it.mark ? ' ' + acc(it.mark) : '');
        const desc = it.desc ? '  ' + (/\x1b\[/.test(it.desc) ? it.desc : dim(it.desc)) : '';
        L.push((on ? acc('  ❯ ') : '    ') + (on ? accb(num) : dim(num)) + padA(lab, lw) + desc);
      });
      if (!list.length) L.push(dim(__t('    sin coincidencias')));
      if (top + max < list.length) L.push(dim(`    ↓ ${list.length - top - max}${__t(" más")}`));
      L.push(dim('  ' + (o.hint || `${__t("↑↓ mover · enter elegir")}${numbered ? __t(' · número o atajo') : __t(' · escribe para filtrar')}${__t(" · esc cancela")}`)));
      erase(); out(L.map(l => clipA(l, w)).join('\n') + '\n'); drawn = L.length;
    };
    const saved = stdin.listeners('keypress'), wasRaw = stdin.isRaw, wasFlowing = stdin.readableFlowing === true;
    saved.forEach(l => stdin.removeListener('keypress', l));
    const finish = it => {
      stdin.removeListener('keypress', onKey); saved.forEach(l => stdin.on('keypress', l));
      if (!wasRaw) stdin.setRawMode(false); if (!wasFlowing) stdin.pause();
      erase(); out(`${E}?25h`);
      if (it && o.echo !== false) out(acc('  ❯ ') + plain(it.label) + '\n');
      resolve(it);
    };
    const onKey = (str, k = {}) => {
      const list = view(), n = list.length, name = k.name;
      if (k.ctrl && (name === 'c' || name === 'd')) return finish(null);
      if (name === 'escape') { if (q) { q = ''; sel = top = 0; return draw(); } return finish(null); }
      if (name === 'return' || name === 'enter') return n ? finish(list[sel]) : undefined;
      if (name === 'tab' && o.filter) {                                       // Tab: pone en la búsqueda el comando resaltado
        const it = list[sel];
        if (it) { q = String(it.complete ?? plain(it.label).replace(/^[\/-]+/, '')); sel = top = 0; draw(); }
        return;
      }
      if (name === 'up' || (!o.filter && name === 'k')) sel = n ? (sel - 1 + n) % n : 0;
      else if (name === 'down' || (!o.filter && name === 'j')) sel = n ? (sel + 1) % n : 0;
      else if (name === 'pageup') sel = Math.max(0, sel - max);
      else if (name === 'pagedown') sel = Math.min(n - 1, sel + max);
      else if (name === 'home') sel = 0;
      else if (name === 'end') sel = Math.max(0, n - 1);
      else if (o.filter) {
        if (name === 'backspace') q = q.slice(0, -1);
        else if (str && [...str].length === 1 && !k.ctrl && !k.meta && str >= ' ') q += str; else return;
        sel = top = 0;
      } else {
        const ch = String(str || '').toLowerCase();
        if (/^[1-9]$/.test(ch) && all[+ch - 1]) return finish(all[+ch - 1]);
        const hk = ch && all.find(it => it.key && it.key.toLowerCase().includes(ch));
        if (hk) return finish(hk);
        return;
      }
      draw();
    };
    stdin.setRawMode(true); stdin.resume(); out(`${E}?25l`);
    stdin.on('keypress', onKey); draw();
  });
}

try { setAccent(process.env.RIT_ACCENT || require('./config').cfg.accent); } catch {}

module.exports = { E, FRAME_ROUND, colorFn, out, bold, dim, inv, acc, accb, shade, shadeAt, meter, progress, fgc, fgRGB, ACCENT, DEFAULT_ACCENT, normHex, setAccent, toHex, mix, level, resetColors, noColor, clipA, plain, padA, box, rule, edge, select, SHADES, sleep, cols, W, vlen, clip, chunks, wrapText, fmt, expand, short, cooked, spinner, streamer, stylize, makeWrap };
