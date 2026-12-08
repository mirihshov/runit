'use strict';
const { safeCwd } = require('./cwd');
// Prompt de la sesión de Runit. Dos modos, en home.json → "prompt": { "mode": …}:
//   runit    : el diseño de Runit (por defecto): marco del tema con hora, estado, equipo y ruta; marcador ▓▒░.
//   ps1      : plantilla estilo PS1 de bash (con prompt.ps1).
//   starship : ejecuta «starship prompt» y usa su salida (si no está, vuelve a runit).
// Escapes de las plantillas: \\u \\h \\H \\w \\W \\p \\$ \\g \\n \\T \\? \\s \\c \\e[…m · \\A acento · \\R reset · \\F \\L \\- marco del tema · \\y marcador.
const os = require('os'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const { loadHome } = require('./home');
const T = require('./themes');
const { BUILTIN } = require('./modules');

const DEFAULT = {
  mode: 'runit',
  template: '\\A\\F\\- \\R\\T \\A\\- \\c\\s \\?\\R \\A\\- \\R\\H \\A\\- \\R\\w\\n\\A\\L\\-\\y\\R ',       // el diseño de Runit (modo runit)
  ps1: '\\A\\u@\\h\\R:\\w\\$ ',        // plantilla bash en el acento de /accent (\\A acento · \\R reset)
  mark: '▓▒░',                       // el marcador (\\y)
};

// Caracteres del marco del tema activo y el acento (los mismos que los menús de Runit).
function frameOf() {
  const { conf } = loadHome();
  const th = T.effective(conf);
  const f = T.FRAMES[th.frame] || T.FRAMES.round;
  const probe = T.paint(th).accent('X');
  const acc = probe.slice(0, probe.indexOf('X'));
  const base = f.none ? { tl: ' ', bl: ' ', h: ' ' } : { tl: f.tl, bl: f.bl, h: f.h };
  return { ...base, acc };
}

// Tipos de proyecto que detecta la carpeta actual (por sus archivos). Se usan en prompt.marks de home.json.
const MARK_RULES = {
  git: d => fs.existsSync(path.join(d, '.git')),
  node: d => fs.existsSync(path.join(d, 'package.json')),
  python: d => ['pyproject.toml', 'requirements.txt', 'setup.py'].some(f => fs.existsSync(path.join(d, f))),
  rust: d => fs.existsSync(path.join(d, 'Cargo.toml')),
  go: d => fs.existsSync(path.join(d, 'go.mod')),
  docker: d => ['Dockerfile', 'docker-compose.yml', 'compose.yaml'].some(f => fs.existsSync(path.join(d, f))),
};

// El marcador de esta carpeta: el primer tipo de prompt.marks que coincida (en el orden del archivo), o default, o prompt.mark.
function markFor(p, dir = safeCwd()) {
  const m = p.marks && typeof p.marks === 'object' ? p.marks : null;
  if (!m) return p.mark;
  for (const k of Object.keys(m)) {
    if (k !== 'default' && MARK_RULES[k] && MARK_RULES[k](dir)) return m[k];
  }
  return m.default ?? p.mark;
}

function setup() {
  const { conf } = loadHome();
  return { p: { ...DEFAULT, ...(conf.prompt || {}) } };
}

// Plantilla estilo PS1. \[ \] (marcas de bash) se ignoran; \e es ESC.
function ps1(t, mark = DEFAULT.mark, frame = { tl: '┌', bl: '└', h: '─', acc: '' }) {
  const home = os.homedir(), cwd = safeCwd();
  const w = cwd === home ? '~' : cwd.startsWith(home + path.sep) ? '~' + cwd.slice(home.length) : cwd;
  const g = BUILTIN.git.get();
  const map = {
    u: os.userInfo().username, h: os.hostname().split('.')[0], H: os.hostname(),
    w, W: cwd === home ? '~' : path.basename(cwd),
    $: process.getuid && process.getuid() === 0 ? '#' : '$',
    g: g ? ` (${g})` : '', n: '\n', e: '\x1b', '\\': '\\',
    c: (require('./state').lastCode ?? 0) === 0 ? '\x1b[32m' : '\x1b[31m',
    s: (require('./state').lastCode ?? 0) === 0 ? '✔' : '✖',
    y: mark, F: frame.tl, L: frame.bl, '-': frame.h, A: frame.acc || '', R: '\x1b[0m', T: new Date().toTimeString().slice(0, 8), '?': String(require('./state').lastCode ?? 0), p: cwd,
  };
  return String(t).replace(/\\\[|\\\]/g, '').replace(/\\(.)/g, (m, c) => (c in map ? map[c] : m));
}

// Starship: su salida es el prompt. Si trae varias líneas, las anteriores se imprimen aparte.
function starship() {
  try {
    const out = execFileSync('starship', ['prompt'], {
      encoding: 'utf8', timeout: 1000, cwd: safeCwd(), stdio: ['ignore', 'pipe', 'ignore'],
      env: { ...process.env, STARSHIP_SHELL: 'bash' },
    });
    const clean = out.replace(/\\\[|\\\]/g, '').replace(/\r?\n$/, '');
    const i = clean.lastIndexOf('\n');
    return i < 0 ? { pre: '', line: clean } : { pre: clean.slice(0, i), line: clean.slice(i + 1) };
  } catch { return null; }
}

// readline no calcula bien prompts de varias líneas: lo de arriba se imprime aparte y solo la última línea es el prompt.
function split(s) {
  const i = s.lastIndexOf('\n');
  return i < 0 ? { pre: '', line: s } : { pre: s.slice(0, i), line: s.slice(i + 1) };
}

// readline no calcula bien prompts de varias líneas: lo de arriba se imprime aparte y solo la última línea es el prompt.
function split(s) {
  const i = s.lastIndexOf('\n');
  return i < 0 ? { pre: '', line: s } : { pre: s.slice(0, i), line: s.slice(i + 1) };
}

// Lo que se dibuja antes de la línea de entrada (pre) y el prompt que pide readline (line).
function build(shell) {
  const { p } = setup();
  if (p.mode === 'ps1') return split(ps1(p.ps1, markFor(p), frameOf()));
  if (p.mode === 'starship') {
    const s = starship();
    if (s) return s;
  }
  return split(ps1(p.template, markFor(p), frameOf()));
}

module.exports = { ps1, build, markFor, DEFAULT };
