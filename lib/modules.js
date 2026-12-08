'use strict';
const { safeCwd } = require('./cwd');
// Módulos del panel de inicio (y comandos). Cada módulo es un dato del equipo o de Runit: se muestra en el panel
// (home.json: {module}) y también es un comando (/cpu, /mem, /git…). Puedes añadir módulos propios en home.json
// con un comando de shell: { "clima": { "label": "Clima", "exec": "curl -s wttr.in?format=3", "ttl": 600 } }.
const os = require('os'), fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const { cfg, ready, P } = require('./config');
const VERSION = require('../package.json').version;

const human = b => b >= 1e9 ? (b / 1e9).toFixed(1) + ' GB' : (b / 1e6).toFixed(0) + ' MB';
const hms = s => { const d = Math.floor(s / 86400), h = Math.floor(s % 86400 / 3600), m = Math.floor(s % 3600 / 60); return (d ? d + 'd ' : '') + (h ? h + 'h ' : '') + m + 'm'; };

function gitBranch(dir) {
  let d = dir;
  for (let i = 0; i < 25; i++) {
    try { const t = fs.readFileSync(path.join(d, '.git', 'HEAD'), 'utf8').trim(); return t.startsWith('ref: refs/heads/') ? t.slice(16) : t.slice(0, 7); } catch {}
    const up = path.dirname(d); if (up === d) break; d = up;
  }
  return null;
}
function osName() {
  try { const m = fs.readFileSync('/etc/os-release', 'utf8').match(/^PRETTY_NAME="?([^"\n]+)/m); if (m) return m[1]; } catch {}
  return `${os.type()} ${os.release()}`;
}
function diskUse() {
  try { const s = fs.statfsSync(safeCwd()); const t = s.blocks * s.bsize, f = s.bavail * s.bsize; return `${human(t - f)} / ${human(t)}`; } catch { return null; }
}
const queueCount = () => { try { return require('./queue').pendingCount(); } catch { return 0; } };
const short = p => p.replace(os.homedir(), '~');

// Módulos integrados: id → { label, get() }. get() devuelve texto o null (sin dato).
const BUILTIN = {
  user:     { label: 'Usuario',   get: () => os.userInfo().username },
  host:     { label: 'Equipo',    get: () => os.hostname() },
  os:       { label: 'Sistema',   get: osName },
  uptime:   { label: 'Encendido', get: () => hms(os.uptime()) },
  cpu:      { label: 'CPU',       get: () => { const c = os.cpus(); return c.length ? `${c[0].model.replace(/\s+/g, ' ').trim()} (${c.length})` : null; } },
  mem:      { label: 'Memoria',   get: () => `${human(os.totalmem() - os.freemem())} / ${human(os.totalmem())}` },
  disk:     { label: 'Disco',     get: diskUse },
  shell:    { label: 'Shell',     get: () => path.basename(process.env.SHELL || '') || null },
  cwd:      { label: 'Carpeta',   get: () => short(safeCwd()) },
  git:      { label: 'Rama',      get: () => gitBranch(safeCwd()) },
  gitb:     { label: '⎇',         hidden: true, get: () => { const b = gitBranch(safeCwd()); return b ? '⎇ ' + b : null; } },   // para el prompt
  time:     { label: 'Hora',      get: () => new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) },
  date:     { label: 'Fecha',     get: () => new Date().toLocaleDateString() },
  model:    { label: 'Modelo',    get: () => cfg.model },
  provider: { label: 'Proveedor', get: () => cfg.provider },
  mode:     { label: 'Modo',      get: () => cfg.mode },
  readonly: { label: 'Solo lectura', get: () => (cfg.readOnly ? 'sí' : 'no') },
  api:      { label: 'API',       get: () => (ready() ? 'configurada' : 'sin clave') },
  queue:    { label: 'Cola',      get: () => `${queueCount()} ${queueCount() === 1 ? 'tarea pendiente' : 'tareas pendientes'}` },
  prefix:   { label: 'Prefijo',   get: () => cfg.prefix || '/' },
  version:  { label: 'Runit',     get: () => VERSION },
};

// Módulos propios (home.json → "modules"): exec (comando de shell, con caché ttl) o text (texto fijo).
function customModules(conf) {
  const out = {};
  for (const [id, m] of Object.entries(conf?.modules || {})) {
    if (!m || typeof m !== 'object' || BUILTIN[id]) continue;
    out[id] = { label: String(m.label || id), get: () => customValue(id, m) };
  }
  return out;
}
function customValue(id, m) {
  if (m.text != null) return String(m.text);
  if (!m.exec) return null;
  const cf = path.join(P.dir, 'cache', `mod-${id}.txt`), ttl = (Number(m.ttl) || 0) * 1000;
  try { if (ttl && Date.now() - fs.statSync(cf).mtimeMs < ttl) return fs.readFileSync(cf, 'utf8').trim() || null; } catch {}
  try {
    const v = execSync(String(m.exec), { encoding: 'utf8', timeout: 2500, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')[0] || null;
    if (ttl && v) { fs.mkdirSync(path.dirname(cf), { recursive: true }); fs.writeFileSync(cf, v); }
    return v;
  } catch { return null; }
}

function allModules(conf) { return { ...BUILTIN, ...customModules(conf) }; }
function value(mods, id) { const m = mods[id]; if (!m) return null; try { return m.get(); } catch { return null; } }

// Comandos: /<módulo> imprime su valor. Solo si el nombre no está ya ocupado por otro comando.
function registerModuleCommands(register, registry, conf) {
  for (const [id, m] of Object.entries(allModules(conf))) {
    if (registry.has(id) || m.hidden) continue;
    register(id, `${m.label}`, () => {
      const v = value(allModules(conf), id);
      require('./ui').out(`  ${require('./ui').dim(m.label + ':')} ${v ?? require('./ui').dim('—')}\n`);
    }, { module: true });
  }
}

module.exports = { BUILTIN, allModules, value, registerModuleCommands };
