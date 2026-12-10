'use strict';
// Configuración persistente en ~/.rit/config.json
const fs = require('fs'), os = require('os'), path = require('path');

const DIR = path.join(os.homedir(), '.rit');
// Migración desde las identidades anteriores: ~/.way (Way) o ~/.minia (MINIA) → ~/.rit, una sola vez.
// Se conservan configuración, clave, notas, documentos y plugins; las notas pasan de WAY.md / MINIA.md a RIT.md.
(() => {
  try {
    if (fs.existsSync(DIR)) return;
    const old = ['.way', '.minia'].map(d => path.join(os.homedir(), d)).find(d => fs.existsSync(d));
    if (!old) return;
    fs.renameSync(old, DIR);
    const notes = path.join(DIR, 'RIT.md');
    for (const n of ['WAY.md', 'MINIA.md']) { const f = path.join(DIR, n); if (fs.existsSync(f) && !fs.existsSync(notes)) fs.renameSync(f, notes); }
  } catch {}
})();
const P = {
  dir: DIR,
  cfg: path.join(DIR, 'config.json'),
  hist: path.join(DIR, 'history'),
  xlog: path.join(DIR, 'exec.log'),
  plugins: path.join(DIR, 'plugins'),
  docs: path.join(DIR, 'docs'),            // tus documentos (.md/.txt): se consultan solos cuando vienen al caso
  notes: path.join(DIR, 'RIT.md'),       // notas permanentes: preferencias que la IA siempre sigue
  term: path.join(DIR, 'term.log'),        // grabación temporal (rit --rec)
  last: path.join(DIR, 'last.json'),       // contexto corto entre llamadas sueltas
  policy: path.join(DIR, 'policy.json'),   // listas blanca/negra de comandos (/policy)
  mascot: path.join(DIR, 'mascot.txt'),    // dibujo ASCII propio para la pantalla de inicio
  undo: path.join(DIR, 'undo'),            // diario de cambios (/undo): index.json + copias de archivos en blobs/
  queue: path.join(DIR, 'queue.json'),     // tareas pendientes (/queue)
};

const DEFAULTS = {
  provider: 'openai',               // openai (cualquier API compatible) | anthropic
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',                       // o RIT_API_KEY / OPENAI_API_KEY / ANTHROPIC_API_KEY
  model: 'gpt-4o-mini',
  temperature: 0.4,
  maxTokens: 2048,
  extraBody: {},                    // campos extra para la API (JSON), p. ej. apagar el razonamiento: /api body {"chat_template_kwargs":{"enable_thinking":false}}
  stream: true,
  mode: 'auto',                     // auto | chat | cmd | agent (sesión interactiva)
  callMode: 'auto',                 // modo de las llamadas sueltas: rit "..." (flags: -a charla · -c comando · -x agente)
  startShell: true,                 // true = arranca como terminal: comando → se ejecuta · lenguaje natural → IA
  splash: true,                     // pantalla de carga del gatito
  colors: 'auto',                   // color de la terminal: auto | truecolor | 256 | 16 | off  (si el degradado no se ve: /set colors truecolor · rit --colors lo comprueba)
  shadow: true,                     // sombra ░ (estilo TheDraw) en marcos y menús
  logoShadow: true,                 // sombra ░ del logo ASCII (se ve aunque la terminal no tenga color)
  menus: true,                      // menús con flechas (↑↓ · enter · número · esc); false = se teclea la letra
  smartRun: true,                   // si lo que pides es una pregunta, no se previsualiza ni ejecuta ningún comando de la respuesta (false = como antes)
  lang: 'es',                       // idioma de la interfaz: es | en | eo · /lang · rit --lang eo · RIT_LANG=eo
  system: '',                       // sistema operativo elegido en el setup (arch | debian | ubuntu | void | windows | macos): /guia muestra su guía de instalación
  accent: '#10baba',                // color de acento en HEX (logo, marcos, etiquetas…) · /accent · /set accent #ff8800
  sandbox: 'auto',                  // aislamiento real con bubblewrap en modo solo lectura: auto (si está instalado) | strict (sin bwrap no se ejecuta nada) | off
  readOnly: false,                  // modo solo lectura: solo se ejecutan comandos de una lista cerrada de lectura (nada de rm, dd, mkfs…) · /readonly on|off · rit -r "…"
  notify: true,                     // avisa con una notificación (con botones) cuando un comando tarda más de notifyAfter segundos
  notifyAfter: 15,                  // segundos
  logoGradient: true,               // logo sombreado (degradado de turquesa a blanco; a turquesa oscuro con fondo claro) · false: un solo color
  splashSecs: 5,                    // duración mínima del splash (cualquier tecla lo salta)
  size: '72x26',                  // tamaño de ventana que Runit pide al abrir (columnasxfilas; 72 columnas bastan para el logo completo) · 'off' = no tocar
  shellRc: true,                    // modo shell: carga tu ~/.bashrc/.zshrc en cada comando (alias, funciones)
  confirmExec: true,                // false = ejecuta sin preguntar (los PELIGROSOS siempre piden "si")
  autoSafe: false,                  // true = los comandos de solo lectura se ejecutan sin preguntar (con vista previa)
  readTerm: 'auto',                 // leer la terminal: auto (si lo pides: "arregla esto", "el error"...) | on | off
  termLines: 80,                    // líneas de la terminal que se leen
  docs: true,                       // recuperar documentación relevante (de Runit, tuya y del proyecto) y enviarla con cada petición
  docsBudget: 4000,                 // caracteres máximos de documentación por petición (~4 chars = 1 token)
  context: true,                    // envía a la IA el listado de la carpeta y el estado de git
  agentSteps: 5,                    // turnos máximos del modo agente
  recall: true,                     // llamadas sueltas (rit "..."): recuerda la conversación un rato
  recallMins: 15,                   // minutos que se recuerda (rit -n empieza de cero)
  undo: true,                       // guarda los cambios de archivos que hacen los comandos para poder revertirlos con /undo (copias en ~/.rit/undo)
  undoMaxMB: 100,                   // tamaño máximo (MB) de lo que se copia por comando; si algo es más grande, ese comando no se podrá deshacer
  undoKeep: 30,                     // cuántas acciones (peticiones) se conservan en el diario de /undo
  hud: true,
  maxHistory: 20,
  retries: 2,                       // reintentos ante fallos temporales de la API (red, timeout, 429, 5xx) · 0 = ninguno
  timeoutSecs: 60,                  // segundos sin recibir nada antes de dar por caído el intento
  fallback: null,                   // respaldo si la API falla: { provider, baseUrl, model } p. ej. un modelo local con Ollama
  prefix: '/',                      // símbolo de los comandos internos (/set, /help…); un solo símbolo, p. ej. : o ,
  tokenBudget: 0,                   // límite de tokens de la sesión para avisar al 80 % (0 = sin límite)
  autoRepair: true,                 // si un comando sale con error de sintaxis, pedir a la IA una versión corregida (una vez)
  catalog: true,                    // la IA conoce todos los comandos de Runit en cada petición (/set catalog off para ahorrar tokens)
  banner: true,                     // el recuadro de bienvenida al abrir la sesión (/set banner off lo quita)
  markdown: true,                   // respuestas con Markdown renderizado: tablas, listas, citas, código con marco · false = texto tal cual
  hints: true,                      // sugerencias en vivo bajo el prompt mientras escribes /comando (vista previa y ajustes)
  llmIntent: true,                  // clasificar la intención con el modelo cuando la regex no basta (false = solo regex)
  prompts: require('./prompts'),
};

// Si los prompts guardados siguen idénticos a los antiguos por defecto, nunca se editaron.
const LEGACY = new Set(['15c3e171b3e903a214d62deb0d88ce1a3570bfe0', '5cca554ac1704d9519f9a168173715cfc46f6606', 'ff9ea0fcd800e4427b0f255a1f786261c52d7a62', '37a4298f6889b85bc06fddd02aa1dd96e3916fdc']);  // el último: base que prohibía el Markdown (beta.12)
const sha = t => require('crypto').createHash('sha1').update(String(t)).digest('hex');
const KEEP = new Set(['provider', 'baseUrl', 'model', 'apiKey']);      // elecciones tuyas: se guardan siempre

const load = () => {
  try {
    const c = JSON.parse(fs.readFileSync(P.cfg, 'utf8'));
    if (!c.v) {                                                         // configuración antigua: guardaba también los prompts y límites por defecto
      if (c.maxTokens === 1024) delete c.maxTokens;
    }
    for (const k of Object.keys(c.prompts || {})) if (LEGACY.has(sha(c.prompts[k]))) delete c.prompts[k];   // prompts antiguos guardados sin cambios: se usa el nuevo por defecto
    delete c.v;
    return { ...structuredClone(DEFAULTS), ...c, prompts: { ...DEFAULTS.prompts, ...(c.prompts || {}) } };
  } catch { return structuredClone(DEFAULTS); }
};

const cfg = load();                 // objeto estable: se muta, nunca se reasigna
// Un valor con el tipo equivocado (config de una versión anterior o editada a mano) vuelve al valor por defecto en vez de romper la interfaz.
for (const [k, d] of Object.entries(DEFAULTS)) if (d !== null && typeof d !== 'object' && typeof cfg[k] !== typeof d) cfg[k] = d;
{ let a = String(cfg.accent).trim().toLowerCase().replace(/^#/, ''); if (/^[0-9a-f]{3}$/.test(a)) a = [...a].map(c => c + c).join(''); cfg.accent = /^[0-9a-f]{6}$/.test(a) ? '#' + a : DEFAULTS.accent; }
// Solo se guarda lo que cambiaste: así las mejoras de los valores por defecto (prompts, límites) te llegan al actualizar.
const save = () => {
  const o = { v: 2 };
  for (const [k, v] of Object.entries(cfg)) if (k !== 'prompts' && (KEEP.has(k) || JSON.stringify(v) !== JSON.stringify(DEFAULTS[k]))) o[k] = v;
  const p = Object.fromEntries(Object.entries(cfg.prompts).filter(([k, v]) => v !== DEFAULTS.prompts[k]));
  if (Object.keys(p).length) o.prompts = p;
  fs.mkdirSync(DIR, { recursive: true }); fs.writeFileSync(P.cfg, JSON.stringify(o, null, 2), { mode: 0o600 });
};
const LOCAL = ['ollama', 'llamacpp', 'vllm'];                       // modelos locales: no necesitan clave
const ready = () => !!key() || LOCAL.includes(cfg.provider);
const key = () => cfg.apiKey || process.env.RIT_API_KEY ||
  (cfg.provider === 'anthropic' ? process.env.ANTHROPIC_API_KEY : process.env.OPENAI_API_KEY) || '';

module.exports = { cfg, save, key, ready, LOCAL, DEFAULTS, P };
