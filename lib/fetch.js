'use strict';
const { __t } = require('./i18n');
// Resumen del sistema para la sesión de Runit (como fastfetch). Tres fuentes, elegidas en home.json → "fetch":
//   runit     : los módulos de Runit (usuario, equipo, CPU, memoria, carpeta, rama, modelo…) con el logo
//   fastfetch : ejecuta tu fastfetch y muestra lo que imprime
//   custom    : cualquier comando de shell (fetch.command), sus primeras 30 líneas
const { execFileSync, execSync } = require('child_process');
const { loadHome } = require('./home');
const { allModules, value } = require('./modules');
const L = require('./logo');
const { acc, accb, dim, padA, vlen, cols } = require('./ui');


// Compone la salida como lo haría un terminal de «cols» columnas: sigue los movimientos de cursor (subir, bajar,
// avanzar, retorno, posición absoluta) y los colores. Así el texto final queda bien colocado, sin líneas pisadas.
function screenize(text, cols = 100) {
  const chars = Array.from(String(text));
  const grid = [[]];
  let r = 0, c = 0, sgr = '';
  const row = () => { while (grid.length <= r) grid.push([]); return grid[r]; };
  const put = ch => {
    if (c >= cols) { r++; c = 0; }
    const rw = row();
    while (rw.length < c) rw.push({ ch: ' ', s: '' });
    rw[c] = { ch, s: sgr }; c++;
  };
  for (let i = 0; i < chars.length;) {
    const ch = chars[i];
    if (ch === '\x1b') {
      const rest = chars.slice(i, i + 40).join('');
      const osc = /^\x1b\][^\x07\x1b]*(\x07|\x1b\\)/.exec(rest);
      if (osc) { i += [...osc[0]].length; continue; }
      const m = /^\x1b\[([0-9;?]*)([@-~])/.exec(rest);
      if (m) {
        const p = m[1], f = m[2], nums = p.split(';').map(x => parseInt(x, 10));
        const n = Math.max(1, nums[0] || 1);
        if (f === 'm') sgr = (p === '' || p === '0') ? '' : sgr + `\x1b[${p}m`;
        else if (f === 'A') r = Math.max(0, r - n);
        else if (f === 'B') { r += n; row(); }
        else if (f === 'C') c = Math.min(cols - 1, c + n);
        else if (f === 'D') c = Math.max(0, c - n);
        else if (f === 'E') { r += n; c = 0; row(); }
        else if (f === 'F') { r = Math.max(0, r - n); c = 0; }
        else if (f === 'G') c = Math.min(cols - 1, Math.max(0, n - 1));
        else if (f === 'H' || f === 'f') { r = Math.max(0, (nums[0] || 1) - 1); c = Math.min(cols - 1, Math.max(0, (nums[1] || 1) - 1)); row(); }
        else if (f === 'K') { const rw = row(); rw.length = Math.min(rw.length, c); }
        i += [...m[0]].length; continue;
      }
      i++; continue;
    }
    if (ch === '\r') c = 0;
    else if (ch === '\n') { r++; c = 0; row(); }
    else if (ch === '\b') c = Math.max(0, c - 1);
    else if (ch >= ' ' || ch > '\x7f') put(ch);
    i++;
  }
  return grid.map(rw => {
    let end = rw.length; while (end > 0 && rw[end - 1].ch === ' ' && !rw[end - 1].s) end--;
    let out = '', cur = '';
    for (const cell of rw.slice(0, end)) {
      if (cell.s !== cur) { out += '\x1b[0m' + cell.s; cur = cell.s; }
      out += cell.ch;
    }
    return cur ? out + '\x1b[0m' : out;
  }).reduce((acc, l, idx, all) => (l || idx < all.length - 1 ? acc.concat([l]) : acc), []);
}

const RUNIT_KEYS = ['user', 'host', 'os', 'cpu', 'mem', 'uptime', 'cwd', 'gitb', 'model', 'api'];

function runitLines() {
  const { conf } = loadHome();
  const mods = allModules(conf);
  const logo = L.fits('icon', 30) ? L.render('icon') : [];
  const info = RUNIT_KEYS.filter(k => mods[k]).map(k => {
    const v = value(mods, k);
    return v == null ? null : dim(padA(mods[k].label, 12)) + '  ' + v;
  }).filter(Boolean);
  const lw = Math.max(0, ...logo.map(vlen)) + 3;
  const n = Math.max(logo.length, info.length);
  const out = [];
  for (let i = 0; i < n; i++) out.push(padA(logo[i] || '', lw) + (info[i] || ''));
  return out;
}

// fastfetch quita el color cuando su salida no es una terminal. Con «script» le damos una pseudo-terminal.
function haveScript() { try { execFileSync('sh', ['-c', 'command -v script'], { stdio: 'ignore' }); return true; } catch { return false; } }
// Solo se dejan los colores (SGR): se quitan los movimientos de cursor y las secuencias de imagen, que tapan el prompt.
// Se conservan los colores (m) y los movimientos de cursor que fastfetch usa para componer logo y datos (A B C D E F G d K).
// Se quitan lo que borra la pantalla o cambia el modo del terminal (J H f s u h l n c S T r) y las secuencias OSC (imágenes…).
const sanitize = t => t.replace(/\x1b\][^\x07\x1b]*(\x07|\x1b\\)/g, '')
  .replace(/\x1b\[[0-9;?]*[ -\/]*([@-~])/g, (m, f) => ('mABCDEFGdK'.includes(f) ? m : ''))
  .replace(/\r/g, '');
const fitRows = lines => lines.slice(0, 80);                       // sin recorte por altura: la terminal hace scroll

function fastfetchLines() {
  let t = '';
  try {
    t = haveScript()
      ? execSync(`script -qc 'stty cols ${cols()} rows ${Math.max(20, (process.stdout.rows || 40))} 2>/dev/null; COLUMNS=${cols()} fastfetch' /dev/null`, { encoding: 'utf8', timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] })
      : execFileSync('fastfetch', [], { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch (e) {
    if (e.code === 'ENOENT') return [dim(__t('fastfetch no está instalado') + ' (sudo apt install fastfetch)')];
    return [dim(__t('fastfetch no devolvió nada'))];
  }
  return screenize(t, cols());
}

function customLines(cmd) {
  if (!cmd) return [dim('no hay comando: rit --home set fetch.command "tu-comando"')];
  try {
    const t = execSync(cmd, { encoding: 'utf8', timeout: 4000, stdio: ['ignore', 'pipe', 'ignore'] });
    return screenize(t, cols()).slice(0, 30);
  } catch { return [dim(__t('el comando de fetch falló'))]; }
}

// Líneas del resumen según fetch.source. Nunca lanza: si algo falla, lo dice en una línea.
function render() {
  const { conf } = loadHome();
  const f = conf.fetch || {};
  const src = f.source || 'runit';
  const body = src === 'fastfetch' ? fastfetchLines() : src === 'custom' ? customLines(f.command) : runitLines();
  return ['', ...body, ''];
}

module.exports = { render, sanitize, screenize };
