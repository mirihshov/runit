'use strict';
// Logo de Runit en ASCII (el oficial de la marca): glifo + palabra "RUNIT", siempre con su sombreado (░▒▓ y un degradado por filas).
// Fondo oscuro: del turquesa al blanco. Fondo claro (COLORFGBG): del turquesa a un verde azulado oscuro, para que no se pierda.
// Solo con /set logoGradient false se usa un único color (el acento #10baba).
const { cfg } = require('./config');
const { fgRGB, E, noColor, ACCENT, DEFAULT_ACCENT, setAccent, toHex, mix, SHADES, shadeAt } = require('./ui');

const ICON = [
    ['#00aaaa', "        ▄▓▓▄    "],
    ['#0db7b7', "      ▄▓▓▓▓▓▓▄    "],
    ['#1ac4c4', "    ▄██████████▄   "],
    ['#27d1d1', "  ▄█████▀  ▀█████▄"],
    ['#34dede', "  ░░░░░      ░░░░░  "],
    ['#41ebeb', "   ░░░░░    ░░░░░   "],
    ['#4ef8f8', "    ▒▒▒▒▒  ▒▒▒▒▒    "],
    ['#62ffff', "     ▒▒▒▒▒▒▒▒▒▒     "],
    ['#7cffff', "     ▄▓▓▓▓▓▓▓▓▄     "],
    ['#96ffff', "   ▄▓▓▓▓▓▓▓▓▓▓▓▓▄   "],
    ['#b1ffff', " ▄██████▀  ▀██████▄"],
    ['#cbffff', "███████▀    ▀███████"],
    ['#e5ffff', "▀░░░░░        ░░░░░▀ "],
    ['#ffffff', "  ▀░░          ░░▀   "],
  ];
const TEXT = [
    ['#00aaaa', "▓▓▓▓▓▄   ▓▓▓  ▓▓  ▓▓▓▓▓▄   ▓▓▓  ▓▓▓▓▓▓▓▓"],
    ['#21cbcb', "███ ▀██  ███  ██  ███ ▀██  ███    ███   "],
    ['#41ebeb', "░░░▌ ░░▌ ░░░▌ ░░▌ ░░░▌ ░░▌ ░░░▌   ░░░▌  "],
    ['#71ffff', "▀▀▀ ▄▒▒▌ ▒▒▒▌ ▒▒▌ ▒▒▒▌ ▒▒▌ ▒▒▒▌   ▒▒▒▌  "],
    ['#b8ffff', "███████  ███▌ ██▌ ███▌ ██▌ ███▌   ███▌  "],
    ['#ffffff', "███▌ ██▌ ▀█████▀  ███▌ ██▌ ███▌   ███▌  "],
  ];

const widths = rows => Math.max(...rows.map(r => [...r[1]].length));
const IW = widths(ICON), TW = widths(TEXT), GAP = 3, OFF = Math.floor((ICON.length - TEXT.length) / 2);
const hex = c => [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16));
const lightBg = () => { const b = String(process.env.COLORFGBG || '').split(';').pop(); return b === '7' || b === '15'; };
const solid = () => !cfg.logoGradient;
const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
// Color de una fila. Con el turquesa de la marca se usa la paleta oficial. Con otro acento (HEX) se deriva el mismo recorrido:
// del acento oscurecido al acento a máximo brillo y de ahí al blanco (en fondo claro, hacia una versión oscura del acento).
const bright = c => { const m = Math.max(...c, 1); return c.map(v => Math.round(v * 255 / m)); };
const ramp = t => { const br = bright(ACCENT); return t < 0.4 ? lerp(mix(ACCENT, 0.9), br, t / 0.4) : lerp(br, [255, 255, 255], (t - 0.4) / 0.6); };
const tone = c => { const rgb = hex(c), t = rgb[0] / 255; return solid() ? ACCENT : lightBg() ? lerp(ACCENT, mix(ACCENT, 0.33), t) : ramp(t); };   // siempre desde el acento de /accent

// Filas de cada disposición: lista de tramos [color, texto].
//   full = glifo + palabra, lado a lado (el glifo, centrado verticalmente con la palabra) · stack = glifo encima de la palabra (para ventanas estrechas)
function rows(kind) {
  const pad = (t, w) => t + ' '.repeat(Math.max(0, w - [...t].length));
  if (kind === 'stack') {
    const SW = Math.max(IW, TW), li = ' '.repeat(Math.floor((SW - IW) / 2)), lt = ' '.repeat(Math.floor((SW - TW) / 2));
    return [...ICON.map(([c, t]) => [[null, li], [c, pad(t, IW)]]), [[null, '']], ...TEXT.map(([c, t]) => [[null, lt], [c, pad(t, TW)]])];
  }
  if (kind === 'icon') return ICON.map(([c, t]) => [[c, pad(t, IW)]]);
  if (kind === 'text') return TEXT.map(([c, t]) => [[c, pad(t, TW)]]);
  return ICON.map(([c, t], i) => { const x = TEXT[i - OFF]; return x ? [[c, pad(t, IW)], [null, ' '.repeat(GAP)], [x[0], pad(x[1], TW)]] : [[c, pad(t, IW)]]; });
}
// Sombra tipo TheDraw: un ░ oscuro una fila más abajo y una columna a la derecha de cada bloque (solo en celdas vacías).
// Se ve aunque la terminal no tenga color (es un carácter, no solo un tono). Se quita con /set logoShadow false.
const shadowOn = () => cfg.logoShadow !== false;
const size = kind => {
  const s = kind === 'stack' ? { w: Math.max(IW, TW), h: ICON.length + 1 + TEXT.length }
    : ({ w: kind === 'icon' ? IW : kind === 'text' ? TW : IW + GAP + TW, h: kind === 'text' ? TEXT.length : ICON.length });
  return shadowOn() ? { w: s.w + 1, h: s.h + 1 } : s;
};
const fits = (kind, maxCols, maxRows = Infinity) => size(kind).w <= maxCols && size(kind).h <= maxRows;

// Dibuja la disposición. upto = nº de columnas visibles (para animar con un barrido de izquierda a derecha).
function render(kind, upto = Infinity) {
  const g = rows(kind).map(segs => { const cells = []; for (const [c, t] of segs) for (const ch of t) cells.push([c, ch]); return cells; });
  const w = Math.max(...g.map(r => r.length)), sh = shadowOn(), H = g.length + (sh ? 1 : 0), Wd = w + (sh ? 1 : 0);
  const solid = (r, c) => !!(g[r] && g[r][c] && g[r][c][1] !== ' ');
  const sc = noColor() ? '' : fgRGB(...SHADES[2]);
  const lines = [];
  for (let r = 0; r < H; r++) {
    let line = '', cur = null;
    const put = (col, ch) => { if (col !== cur) { line += (cur ? RESET() : '') + col; cur = col; } line += ch; };
    for (let c = 0; c < Wd; c++) {
      if (c >= upto) { put('', ' '); continue; }
      if (solid(r, c)) { const [col, ch] = g[r][c]; put(col ? (noColor() ? '' : fgRGB(...tone(col))) : '', ch); }
      else if (sh && r > 0 && c > 0 && solid(r - 1, c - 1)) put(sc, '░');
      else put('', ' ');
    }
    if (cur) line += RESET();
    lines.push(line.replace(/(\s|\x1b\[[0-9;]*m)+$/, m => /\S/.test(m.replace(/\x1b\[[0-9;]*m/g, '')) ? m : m.replace(/\s+/g, '').replace(/^$/, '')));
  }
  return lines;
}
const RESET = () => noColor() ? '' : `${E}0m`;

// La mayor disposición que quepa: 'full' solo si se permite; 'stack' (glifo sobre la palabra) solo si se pide; si no, la palabra; el glifo solo si se pide.
function pick(maxCols, { full = false, stack = false, rows: maxRows = Infinity, icon = false } = {}) {
  const f = k => fits(k, maxCols, maxRows);
  return (full && f('full') && 'full') || (stack && f('stack') && 'stack') || (f('text') && 'text') || (icon && f('icon') && 'icon') || null;
}

module.exports = { render, size, fits, pick, ICON, TEXT };
