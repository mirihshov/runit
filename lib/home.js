'use strict';
// Panel de inicio de Runit («rit» sin argumentos y «rit -h»). Se edita en ~/.rit/home.json, como Fastfetch:
//  - layout: árbol de bloques (columns, info, text, section, logo, sep, blank, warnings, commands)
//  - en los textos, {módulo} se sustituye por su valor (ver lib/modules.js) y {name} por el nombre del comando
//  - logo: full | text | icon | none | custom (~/.rit/mascot.txt)
// Sin home.json se usa el diseño por defecto. «rit --home init» escribe ese diseño para editarlo.
const fs = require('fs'), path = require('path');
const { __t } = require('./i18n');
const { cfg, ready, P } = require('./config');
const { out, bold, dim, cols, clip, wrapText, acc, accb, shade, box, rule, padA, edge, vlen } = require('./ui');
const T = require('./themes');
const { allModules, value } = require('./modules');
const L = require('./logo');
const VERSION = require('../package.json').version;
const NAME = require('./names').NAME;
const HOME_FILE = path.join(P.dir, 'home.json');

const sec = (t, items) => ({ type: 'section', title: t, items });
// Items de sección: [antes, comando, descripción, descripción corta]. {name} = nombre del comando.
function defaultHome() {
  return {
    _help: __t(`Edita este archivo: layout = bloques (columns, info, text, section, logo, sep, blank, warnings, commands). En textos, {modulo} = valor del módulo (${NAME} --home modules). logo: full | text | icon | none | custom.`),
    title: 'Runit v{version}',
    width: 100,
    theme: 'default',                 // tema: default, square, double, heavy, neon, autumn, minimal, ascii, mono o uno propio (~/.rit/themes)
    style: {},                        // ajustes sueltos del tema (frame, shadow, sectionStyle, separator, bullet, colors.*)
    themes: T.PRESETS,                // temas incluidos: edítalos o añade los tuyos aquí (sobrescriben solo las claves que pongas)
    logo: 'full',
    prompt: { mode: 'runit', template: '\\A\\F\\- \\R\\T \\A\\- \\c\\s \\?\\R \\A\\- \\R\\H \\A\\- \\R\\w\\n\\A\\L\\-\\y\\R ', ps1: '\\A\\u@\\h\\R:\\w\\$ ', mark: '▓▒░' },   // prompt: runit (diseño de Runit, por defecto) · ps1 (plantilla bash) · starship
    fetch: { show: 'off', source: 'runit', command: '' },   // resumen al abrir la sesión: show start|off · source runit|fastfetch|custom · command (custom)
    layout: [
      { type: 'columns', split: 0.34, left: [
          { type: 'logo' }, { type: 'blank' },
          { type: 'text', text: '¡Hola, {user}!', align: 'center', style: 'accent' },
          { type: 'text', text: __t('tu asistente en la terminal'), align: 'center', style: 'dim' },
          { type: 'blank' },
          { type: 'text', text: '{model} · {mode}', align: 'center', style: 'dim' },
          { type: 'text', text: '{cwd}', align: 'center', style: 'dim' },
        ], right: [
          sec(__t('PREGUNTAR'), [
            ['{name} ', '"…"', __t('pregunta o comando, en lenguaje natural'), __t('pregunta o comando')],
            ['{name} ', '-c "…"', __t('fuerza comando · -a fuerza pregunta'), __t('comando · -a pregunta')],
            ['{name} ', '-n "…"', __t('empieza sin contexto previo'), __t('sin contexto previo')],
            ['cat log | {name} ', '"…"', __t('analiza lo que le pasas'), __t('analiza lo que le pasas')],
          ]),
          { type: 'blank' },
          sec(__t('INVESTIGAR'), [
            ['{name} ', '-x "…"', __t('agente: investiga con comandos de solo lectura'), __t('investiga (solo lectura)')],
            ['{name} ', '-t "…"', __t('incluye lo que hay en la terminal'), __t('incluye la terminal')],
            ['{name} ', '--fix', __t('lee la terminal y arregla el último error'), __t('arregla el último error')],
          ]),
          { type: 'blank' },
          sec(__t('ACCIONES'), [
            ['{name} ', '-y "…"', __t('aceptar todo (no salta los peligrosos)'), __t('aceptar todo (no peligrosos)')],
            ['{name} ', '--open <url>', __t('abre navegador o archivo · --copy <texto>'), __t('navegador/archivo · --copy')],
            ['{name} ', '--undo', __t('revierte la última acción · --redo'), __t('revierte lo último')],
            ['{name} ', '-q "…"', __t('deja la tarea en la cola · --queue run'), __t('cola de tareas')],
          ]),
          { type: 'blank' },
          sec(__t('SESIÓN'), [
            ['{name} ', '--shell', __t('terminal propia · --ia sesión de IA'), __t('terminal · --ia sesión IA')],
            ['{name} ', '--rec', __t('terminal grabada (si no usas tmux/kitty)'), __t('terminal grabada')],
          ]),
          { type: 'blank' },
          sec(__t('AJUSTES'), [
            ['{name} ', '--models', __t('elegir modelo'), __t('elegir modelo')],
            ['{name} ', __t('--api key <clave>'), __t('configurar la API'), __t('configurar la API')],
            ['{name} ', '--prompt edit', __t('editar el prompt · --config ajustes'), __t('editar el prompt')],
            ['{name} ', '--note "…"', __t('preferencia permanente'), __t('preferencia permanente')],
            ['{name} ', '--ctx', __t('qué recibe la IA · --docs fuentes'), __t('qué recibe la IA')],
          ]),
        ] },
      { type: 'warnings' },
    ],
    modules: {},
  };
}

// Lee home.json. Si falta, usa el diseño por defecto; si tiene errores, lo dice y usa el por defecto.
function loadHome() {
  try {
    const j = JSON.parse(fs.readFileSync(HOME_FILE, 'utf8'));
    return { conf: { ...defaultHome(), ...j }, error: null };
  } catch (e) {
    const error = e.code === 'ENOENT' ? null : e instanceof SyntaxError ? __t('JSON no válido: ') + e.message.split('\n')[0] : e.message;
    return { conf: defaultHome(), error };
  }
}

const fill = (s, mods, name) => String(s ?? '').replace(/\{(\w+)\}/g, (_, k) => k === 'name' ? name : (value(mods, k) ?? '—'));
const center = (l, w) => ' '.repeat(Math.max(0, Math.floor((w - vlen(l)) / 2))) + l;

// Logo: el que pide el diseño, si cabe en el ancho; si no, uno más pequeño o ninguno.
function mascot() {
  try {
    const l = fs.readFileSync(P.mascot, 'utf8').replace(/\s+$/, '').split('\n').slice(0, 14);
    if (l.length && l[0]) return l.map(x => x.includes('\x1b') ? x + '\x1b[0m' : x);
  } catch {}
  return null;
}
function logoFor(mode, w) {
  if (mode === 'none') return null;
  if (mode === 'custom') { const c = mascot(); return c && Math.max(...c.map(vlen)) <= w ? c : null; }
  const order = mode === 'text' ? ['text', 'icon'] : mode === 'icon' ? ['icon'] : ['full', 'text', 'icon'];
  const k = order.find(x => L.fits(x, w));
  return k ? L.render(k) : null;
}

function warnings(name) {
  const w = [];
  if (!ready()) w.push('  ' + bold(__t('⚠ sin API key')) + dim(` → ${name} ${__t('--api key <clave>')}`));
  const pend = require('./queue').pendingCount();
  if (pend) w.push('  ' + acc(`${pend} ${pend === 1 ? __t('tarea pendiente') : __t('tareas pendientes')}`) + dim(` → ${name} --queue`));
  return w;
}

// Una sección como líneas de ancho ≤ w (con descripción larga o corta según quepa). El tema decide la cabecera y los bullets.
function section(title, items, w, env) {
  const { paint, th } = env;
  const bullet = th.bullet ? paint.dim(th.bullet) + ' ' : '', bw = th.bullet ? vlen(th.bullet) + 1 : 0;
  const cw = Math.min(24, Math.max(0, ...items.map(([a, b]) => vlen(a + b)))) + 2;
  const head = th.sectionStyle === 'shade' ? shade() + ' ' + paint.title(title)
    : th.sectionStyle === 'rule' ? paint.dim('── ') + paint.title(title) + paint.dim(' ──')
    : th.sectionStyle === 'bold' ? bold(paint.title(title))
    : title;
  const lines = [head];
  for (const [pre, cmd, long, short] of items) {
    if (w < 44) {                                              // terminal estrecha: la descripción va debajo
      lines.push('  ' + bullet + paint.dim(pre) + paint.key(cmd));
      wrapText(short || long, Math.max(10, w - 4 - bw)).forEach(l => lines.push('    ' + paint.dim(l)));
    } else {
      const avail = Math.max(12, w - cw - 3 - bw), d = long.length <= avail ? long : (short || long);
      wrapText(d, avail).forEach((l, i) =>
        lines.push('  ' + (i ? ' '.repeat(bw + cw) : bullet + paint.dim(pre) + paint.key(cmd) + ' '.repeat(Math.max(0, cw - vlen(pre + cmd)))) + ' ' + paint.dim(l)));
    }
  }
  return lines;
}

function render(blocks, w, env) { return (blocks || []).flatMap(b => block(b, w, env)); }

function block(b, w, env) {
  switch (b?.type) {
    case 'blank': return [''];
    case 'sep': return [env.paint.border(env.fr.h.repeat(w))];
    case 'logo': {
      const art = logoFor(env.logoMode, w);
      if (!art) return [];
      // Un solo margen para todo el logo (centrar línea a línea lo descuadra: cada fila tiene distinto ancho).
      const m = ' '.repeat(Math.max(0, Math.floor((w - Math.max(0, ...art.map(vlen))) / 2)));
      return art.map(l => m + l);
    }
    case 'text': {
      const style = b.style === 'accent' ? env.paint.title : b.style === 'bold' ? env.paint.bold : env.paint.dim;
      return wrapText(fill(b.text, env.mods, env.name), w).map(l => {
        const s = style(l);
        return b.align === 'center' ? center(s, w) : s;
      });
    }
    case 'info': {
      const ids = b.modules || [];
      const labs = ids.map(id => env.mods[id]?.label || id), lw = Math.max(0, ...labs.map(vlen)) + 1;
      const sep = env.th.separator, sw = vlen(sep);
      return ids.flatMap((id, i) => {
        const v = value(env.mods, id) ?? '—';
        const key = b.keyStyle === 'dim' ? env.paint.dim(labs[i]) : env.paint.key(labs[i]);
        return wrapText(String(v), Math.max(10, w - lw - sw - 1)).map((l, j) => (j ? ' '.repeat(lw + sw) : padA(key, lw) + sep) + env.paint.value(l));
      });
    }
    case 'section': {
      const items = (b.items || []).map(([p, c, d, s]) => [fill(p, env.mods, env.name), fill(c, env.mods, env.name), fill(d, env.mods, env.name), fill(s || d, env.mods, env.name)]);
      return section(fill(b.title, env.mods, env.name), items, w, env);
    }
    case 'warnings': return env.warn;
    case 'commands': return env.commands(w);
    case 'columns': {
      const split = Math.min(0.8, Math.max(0.2, Number(b.split) || 0.36));
      if (w < 64) return [...render(b.left, w, env), '', ...render(b.right, w, env)];   // terminal estrecha: se apilan
      const lw = Math.floor(w * split), rw = w - lw - 3;
      const Lc = render(b.left, lw, env), Rc = render(b.right, rw, env);
      const n = Math.max(Lc.length, Rc.length), top = b.valign === 'top' ? 0 : Math.floor((n - Lc.length) / 2);
      const div = env.paint.border(env.fr.v || '│');
      return Array.from({ length: n }, (_, i) => padA(Lc[i - top] ?? '', lw) + ' ' + div + ' ' + (Rc[i] ?? ''));
    }
    default: return [];
  }
}

// Ids de módulos y tipos de bloque que usa un diseño (para «rit --home check»).
function scan(blocks, out = { mods: new Set(), types: new Set() }) {
  for (const b of blocks || []) {
    if (!b || typeof b !== 'object') continue;
    out.types.add(b.type);
    (b.modules || []).forEach(m => out.mods.add(m));
    for (const t of [b.text, ...(b.items || []).flat()].filter(x => typeof x === 'string'))
      for (const m of t.matchAll(/\{(\w+)\}/g)) if (m[1] !== 'name') out.mods.add(m[1]);
    scan(b.left, out); scan(b.right, out);
  }
  return out;
}

function home(name = NAME, { full = false } = {}) {
  const { conf, error } = loadHome();
  const th = T.effective(conf), paint = T.paint(th);
  const C = cols(), sh = th.shadow, sw = sh ? 1 : 0;
  const w = Math.min(C - 3 - sw, Number(conf.width) || 100), inner = w - 4;
  const mods = allModules(conf);
  const env = {
    mods, name, th, paint, fr: T.FRAMES[th.frame] || T.FRAMES.round, logoMode: conf.logo || 'full', warn: warnings(name),
    commands: x => require('./commands').helpLines(x),
  };
  const title = paint.title(fill(conf.title || 'Runit v{version}', mods, name));
  const body = render(conf.layout, inner, env);
  const lines = ['', ...box(body, { title, w, shadow: sh, frame: T.FRAMES[th.frame], edgeFn: paint.border })];
  if (error) lines.splice(1, 0, '  ' + dim('⚠ home.json: ' + error + ' → ' + __t('usando el diseño por defecto')));
  if (full) {
    const cmds = box([paint.title(__t('dentro de la sesión')) + paint.dim(__t('  /comando  ·  fuera: ') + name + __t(' --comando')), '', ...require('./commands').helpLines(inner)], { title: paint.title(__t('Comandos')), w, shadow: sh, frame: T.FRAMES[th.frame], edgeFn: paint.border });
    lines.push('', ...cmds);
  }
  lines.push('  ' + paint.dim(clip(` ${name}${__t(' -h  detalle de cada opción · /help dentro de la sesión')}`, C - 8)), '');
  out(lines.map(l => l ? '  ' + l : '').join('\n') + '\n');
}

// Ruta de los ajustes que «rit --home set» acepta, con su validación.
function setValue(path, raw, conf) {
  const v = String(raw ?? '').replace(/\s+$/, '');
  if (path === 'theme') return T.known(v, conf) ? { ok: true, top: 'theme', value: v } : { err: __t('tema desconocido: ') + v + __t(` · ${NAME} --home themes`) };
  if (path === 'frame') return T.FRAMES[v] ? { ok: true, key: 'frame', value: v } : { err: __t('marco: ') + Object.keys(T.FRAMES).join(' · ') };
  if (path === 'sectionStyle') return T.SECTION_STYLES.includes(v) ? { ok: true, key: path, value: v } : { err: __t('estilo: ') + T.SECTION_STYLES.join(' · ') };
  if (path === 'shadow') return /^(true|on|sí|si|1)$/i.test(v) ? { ok: true, key: path, value: true } : /^(false|off|no|0)$/i.test(v) ? { ok: true, key: path, value: false } : { err: __t('usa on u off') };
  if (path === 'separator' || path === 'bullet') return { ok: true, key: path, value: v };
  if (path === 'fetch.show') return ['start', 'off'].includes(v) ? { ok: true, fetch: 'show', value: v } : { err: __t('fetch.show: start · off') };
  if (path === 'fetch.source') return ['runit', 'fastfetch', 'custom'].includes(v) ? { ok: true, fetch: 'source', value: v } : { err: __t('fetch.source: runit · fastfetch · custom') };
  if (path === 'fetch.command') return { ok: true, fetch: 'command', value: String(raw ?? '').trim() };
  if (path === 'prompt.mode') return ['runit', 'ps1', 'starship'].includes(v) ? { ok: true, prompt: 'mode', value: v } : { err: __t('prompt.mode: runit · ps1 · starship') };
  if (path === 'prompt.template') return { ok: true, prompt: 'template', value: String(raw ?? '') };
  if (path === 'prompt.ps1') return { ok: true, prompt: 'ps1', value: String(raw ?? '') };
  if (path === 'prompt.mark') return { ok: true, prompt: 'mark', value: String(raw ?? '').trim() || '▓▒░' };
  if (path === 'logo') return ['full', 'text', 'icon', 'none', 'custom'].includes(v) ? { ok: true, top: 'logo', value: v } : { err: __t('logo: full · text · icon · none · custom') };
  const m = path.match(/^colors\.(\w+)$/);
  if (m && T.ROLES.includes(m[1])) {
    if (m[1] === 'accent' && normHex(v)) return { err: __t('el acento se cambia con /accent (en todo Runit); aquí solo none o reset') };
    if (v === 'reset') return { ok: true, colorRole: m[1], value: undefined };
    if (v === 'none' || normHex(v)) return { ok: true, colorRole: m[1], value: v === 'none' ? 'none' : normHex(v) };
    return { err: __t('color: #rrggbb, none o reset') };
  }
  return { err: __t('ajuste desconocido: ') + path + __t(' · frame, shadow, sectionStyle, separator, bullet, colors.<rol>, logo, theme') };
}
const normHex = h => require('./ui').normHex(h);

function readRaw() { try { return JSON.parse(fs.readFileSync(HOME_FILE, 'utf8')); } catch { return {}; } }
function writeRaw(raw) { fs.mkdirSync(P.dir, { recursive: true }); fs.writeFileSync(HOME_FILE, JSON.stringify(raw, null, 2) + '\n'); }

// rit --home [show | init [force] | path | check | modules | theme [nombre] | themes | set <ajuste> <valor> | style]
function homeCmd(arg = '') {
  const parts = String(arg).trim().split(/\s+/);
  const sub = parts[0] || 'show', flag = parts[1];
  const say = (s) => out('  ' + s + '\n');
  if (sub === 'show' || sub === '') return home(NAME);
  if (sub === 'path') return say(HOME_FILE);
  if (sub === 'init') {
    if (fs.existsSync(HOME_FILE) && flag !== 'force') return say(dim(__t('ya existe: ')) + HOME_FILE + dim(__t(` · ${NAME} --home init force lo sobrescribe`)));
    writeRaw(defaultHome());
    return say(acc(__t('✔ escrito: ')) + HOME_FILE);
  }
  if (sub === 'themes') {
    const { conf } = loadHome();
    const cur = T.effective(conf).name;
    const all = T.allThemes(conf);
    for (const n of T.themeNames(conf)) say((n === cur ? accb('● ') : '  ') + acc(n.padEnd(10)) + dim(all[n].desc || __t('tema propio')));
    return;
  }
  if (sub === 'theme') {
    if (!flag) { const { conf } = loadHome(); return say(acc(__t('tema actual: ')) + T.effective(conf).name + dim(__t(` · ${NAME} --home themes para verlos`))); }
    const r = setValue('theme', flag, loadHome().conf);
    if (r.err) return say(bold(r.err));
    const raw = readRaw(); raw.theme = flag; delete raw.style; writeRaw(raw);   // cambiar de tema quita los ajustes sueltos
    return say(acc(__t('✔ tema: ')) + flag + dim(__t(' (ajustes sueltos borrados)')));
  }
  if (sub === 'set') {
    const path = parts[1], value = arg.trim().split(/\s+/).slice(2).join(' ');
    if (!path) return say(bold(__t(`uso: ${NAME} --home set <ajuste> <valor>  (ej.: frame double · colors.key #ff4fd8 · separator " ▸ ")`)));
    const r = setValue(path, value, loadHome().conf);
    if (r.err) return say(bold(r.err));
    const raw = readRaw();
    if (r.top) raw[r.top] = r.value;
    else if (r.fetch) { raw.fetch = raw.fetch || {}; raw.fetch[r.fetch] = r.value; }
    else if (r.prompt) { raw.prompt = raw.prompt || {}; raw.prompt[r.prompt] = r.value; }
    else if (r.colorRole) { raw.style = raw.style || {}; raw.style.colors = raw.style.colors || {}; if (r.value === undefined) delete raw.style.colors[r.colorRole]; else raw.style.colors[r.colorRole] = r.value; }
    else { raw.style = raw.style || {}; raw.style[r.key] = r.value; }
    writeRaw(raw);
    return say(acc(__t('✔ ')) + path + ' = ' + (r.value === undefined ? __t('(por defecto)') : String(r.value)));
  }
  if (sub === 'style') {
    const { conf } = loadHome(), th = T.effective(conf);
    say(acc(__t('tema: ')) + th.name + dim(` · frame ${th.frame} · shadow ${th.shadow ? 'on' : 'off'} · section ${th.sectionStyle}`));
    for (const role of T.ROLES) say(dim(role.padEnd(8)) + (th.colors[role] ?? dim(__t('(del tema)'))));
    return;
  }
  if (sub === 'check' || sub === 'modules') {
    const { conf, error } = loadHome();
    if (error) return say(bold('✖ ' + error));
    const mods = allModules(conf);
    if (sub === 'modules') {
      for (const [id, m] of Object.entries(mods)) say(acc(id.padEnd(12)) + dim(m.label.padEnd(14)) + (value(mods, id) ?? '—'));
      return;
    }
    const used = scan(conf.layout), unknown = [...used.mods].filter(m => !mods[m]);
    const badType = [...used.types].filter(t => t && !['columns', 'info', 'text', 'section', 'logo', 'sep', 'blank', 'warnings', 'commands'].includes(t));
    const badTheme = !T.known(conf.theme, conf) ? [conf.theme] : [];
    if (!unknown.length && !badType.length && !badTheme.length) return say(acc(__t('✔ home.json correcto')));
    if (unknown.length) say(bold(__t('módulos desconocidos: ')) + unknown.join(', '));
    if (badType.length) say(bold(__t('bloques desconocidos: ')) + badType.join(', '));
    if (badTheme.length) say(bold(__t('tema desconocido: ')) + badTheme.join(', '));
    return;
  }
  return say(bold(__t(`uso: ${NAME} --home [show | init [force] | path | check | modules | theme [nombre] | themes | set <ajuste> <valor> | style]`)));
}

module.exports = { home, homeCmd, loadHome, defaultHome, readRaw, writeRaw };
