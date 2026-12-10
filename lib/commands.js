'use strict';
const { NAME } = require('./names');
const { __t } = require('./i18n');
// Registro de /comandos. Para añadir uno: register(nombre, descripción corta, run, { usage, args, long })
// o dejar un .js en runit/plugins/ o ~/.rit/plugins/ (ver plugins/explica.js).
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { cfg, save, key, DEFAULTS, P } = require('./config');
const S = require('./state');
const UI = require('./ui');
const { out, bold, dim, cooked, spinner, wrapText, W, acc } = UI;
const { PROVIDERS } = require('./api');
const { ask, askBoxed } = require('./chat');
const T = require('./termread');
const { maybeRun, canon } = require('./exec');
const A = require('./actions');

const registry = new Map();
const register = (name, desc, run, opts = {}) => registry.set(name, { name, desc, run, ...opts });
const mask = k => k ? k.slice(0, 4) + '…' + k.slice(-3) : __t('(vacía)');
const say = (text, ind = '  ', f = s => s) => out(wrapText(text, W() - ind.length).map(l => ind + f(l) + '\n').join(''));
const ok = s => say('✔ ' + s, '  ', acc);
const warn = s => say('! ' + s, '  ', bold);
const curMode = () => S.mode || cfg.mode;
const SETTINGS = Object.keys(DEFAULTS).filter(k => typeof DEFAULTS[k] !== 'object' && k !== 'apiKey').concat(['fallback']);   // la clave solo con /api key
const RANGE = { retries: [0, 5], timeoutSecs: [3, 600], tokenBudget: [0, 100000000] };                                      // límites de los valores numéricos
const shownVal = s => s === 'fallback' ? (cfg.fallback ? `${cfg.fallback.provider} · ${cfg.fallback.model} · ${cfg.fallback.baseUrl}` : __t('ninguno')) : String(cfg[s]);

// Comandos agrupados por tema, con el mismo estilo del menú de inicio (etiqueta ▓▒░ + comandos en el acento).
const GROUPS = [
  [__t('RESPONDER'), ['mode', 'prompt', 'ctx', 'docs', 'note', 'notes', 'term']],
  [__t('ACCIONES'), ['yes', 'undo', 'redo', 'queue', 'open', 'copy', 'rec', 'resume', 'schedule']],
  [__t('SESIÓN'), ['menu', 'shell', 'clear', 'log', 'splash', 'help', 'exit']],
  [__t('AJUSTES'), ['lang', 'api', 'local', 'models', 'readonly', 'policy', 'sandbox', 'set', 'accent', 'colors', 'config', 'plugins']],
];
function helpLines(width = W()) {
  const list = [...registry.values()].filter(c => !c.alias), used = new Set();
  const groups = GROUPS.map(([t, names]) => [t, names.map(n => registry.get(n)).filter(Boolean)]);
  groups.forEach(([, cs]) => cs.forEach(c => used.add(c.name)));
  const plug = list.filter(c => c.plugin), rest = list.filter(c => !c.plugin && !used.has(c.name));
  if (rest.length) groups.push([__t('OTROS'), rest]);
  if (plug.length) groups.push(['PLUGINS', plug]);
  const w = Math.max(...list.map(c => c.name.length)) + 4, n = Math.max(14, width - w - 6), L = [];
  groups.forEach(([t, cs], gi) => {
    if (gi) L.push('');
    L.push(UI.shade() + ' ' + UI.accb(t));
    for (const c of cs) wrapText(c.desc, n).forEach((l, i) => L.push('  ' + (i ? ' '.repeat(w) : acc((require('./names').prefix() + c.name).padEnd(w))) + dim(l)));
  });
  return L;
}

const boxW = () => Math.min(UI.cols() - 3 - (cfg.shadow !== false ? 1 : 0), 100);
const indent = ls => ls.map(l => l ? '  ' + l : '').join('\n') + '\n';
register('help', __t('ayuda · /help <comando> da detalle'), (arg) => {
  const one = registry.get((arg || '').replace(/^[^\w\s]/, ''));
  const w = boxW(), sh = cfg.shadow !== false;
  if (one) {
    const body = wrapText(one.long || one.desc, Math.max(20, w - 4)).map(l => dim(l));
    return out('\n' + indent(UI.box(body, { title: acc(require('./names').prefix() + one.name) + (one.usage ? ' ' + bold(one.usage) : ''), w, shadow: sh })) + '\n');
  }
  out('\n' + indent(UI.box(helpLines(w - 4), { title: UI.accb(__t('Comandos')), w, shadow: sh })));
  out('  ' + UI.shade() + dim(UI.clip(__t(' / abre el menú · !cmd ejecuta · ?texto pregunta a la IA · Tab completa (con IA si no hay coincidencias)'), UI.cols() - 10)) + '\n\n');
});

register('exit', __t('salir'), () => { out(dim(__t('hasta pronto\n'))); process.exit(0); });
register('quit', __t('salir'), () => { out(dim(__t('hasta pronto\n'))); process.exit(0); }, { alias: true });

register('clear', __t('limpia pantalla y contexto'), () => { S.history = []; S.tok = 0; S.tin = 0; S.tout = 0; S.reqs = 0; S.last = null; require('./recall').forget(); require('./term').clearAll(); });

const MODES = [['auto', __t('la IA decide: responde o propone comandos')], ['chat', __t('solo conversa, nunca propone ejecutar')], ['cmd', __t('siempre convierte la petición en comandos')], ['agent', __t('investiga con comandos de solo lectura')]];
register('mode', __t('auto · chat · cmd · agent (cómo responde la IA)'), async (arg) => {
  if (!arg) {
    const r = await UI.select(MODES.map(([v, d]) => ({ label: v, desc: d, value: v, mark: v === curMode() ? '●' : '' })), { title: [acc(__t('  Modo de respuesta'))], start: MODES.findIndex(m => m[0] === curMode()), echo: false });
    if (r === undefined) return warn(__t('uso: /mode auto|chat|cmd|agent · ahora: ') + curMode());
    if (!r) return;
    arg = r.value;
  }
  if (!MODES.some(m => m[0] === arg)) return warn(__t('uso: /mode auto|chat|cmd|agent'));
  cfg.mode = arg; S.history = []; save(); ok(`modo ${arg}`);
}, { usage: '[auto|chat|cmd|agent]', args: ['auto', 'chat', 'cmd', 'agent'],
  long: __t('Sin argumento abre un menú. auto: la IA decide si responde o propone comandos. chat: solo conversa. cmd: siempre propone un comando. agent: investiga ejecutando comandos de solo lectura y lee su salida antes de responder.') });

register('shell', __t('modo terminal on/off'), (arg) => {
  S.shell = arg === 'on' ? true : arg === 'off' ? false : !S.shell;
  ok(S.shell ? __t('terminal: comando → se ejecuta, lenguaje natural → IA') : __t('modo IA: todo va a la IA, !cmd ejecuta'));
}, { usage: '[on|off]', args: ['on', 'off'],
  long: __t('on: lo que escribes se ejecuta si es un comando; si es lenguaje natural va a la IA. off: todo va a la IA y !cmd ejecuta.') });

// El prompt que recibe la IA = identidad (FIJA) + base + modo (+ entorno). /prompt edit sin nombre edita la BASE (lo común a todos los modos).
register('prompt', __t('ver o editar el prompt de la IA (identidad fija + base + modo)'), (arg) => {
  const keys = Object.keys(DEFAULTS.prompts), ID = require('./identity');
  let [sub, ...t] = arg.split(' '), m = null;
  if (/^(identidad|identity|tu|tú|runit)$/i.test(sub)) { m = ID.label; [sub, ...t] = t; }       // /prompt identidad: solo se puede ver
  else if (keys.includes(sub)) { m = sub; [sub, ...t] = t; }                                    // /prompt base edit · /prompt agent show
  const mark = k => k !== ID.label && cfg.prompts[k] !== DEFAULTS.prompts[k] ? '✎ ' : '';
  if (!sub || sub === 'show') {
    const parts = m ? [m] : [ID.label, 'base', curMode()];
    out('\n' + dim(`  prompt = ${parts.join(' + ')}${__t(" + entorno · identidad = fija (no se edita) · ✎ = editado por ti: ")}${keys.filter(k => mark(k)).join(', ') || __t('ninguno')}`) + '\n');
    parts.forEach(k => {
      out('\n' + dim(`  ── ${mark(k)}${k}${k === ID.label ? __t(' (fija)') : ''} ──`) + '\n');
      (k === ID.label ? ID.text : cfg.prompts[k]).split('\n').forEach(l => say(l));
    });
    return out('\n');
  }
  if (m === ID.label) return warn(__t('la identidad de Runit es fija: se puede ver con /prompt identidad, pero no editar, cambiar ni restaurar'));
  m = m || 'base';
  if (sub === 'set') { if (!t.join(' ').trim()) return warn(__t('falta el texto')); cfg.prompts[m] = t.join(' '); save(); return ok(`prompt [${m}${__t("] actualizado")}`); }
  if (sub === 'reset') {
    const ks = arg.split(' ')[0] === sub ? keys : [m];                   // sin nombre: todos (la identidad no cuenta: nunca cambia)
    ks.forEach(k => { cfg.prompts[k] = DEFAULTS.prompts[k]; }); save();
    return ok(`${__t("prompt restaurado: ")}${ks.join(', ')}`);
  }
  if (sub === 'edit') {
    const f = path.join(os.tmpdir(), `rit-${m}.txt`), [ed, ...ea] = (process.env.VISUAL || process.env.EDITOR || 'nano').split(/\s+/);
    fs.writeFileSync(f, cfg.prompts[m], { mode: 0o600 });
    const r = cooked(() => spawnSync(ed, [...ea, f], { stdio: 'inherit' }));
    const nt = r.error ? null : fs.readFileSync(f, 'utf8').trim(); try { fs.unlinkSync(f); } catch {}
    if (r.error) return warn(`${__t("no pude abrir el editor \"")}${ed}${__t("\" · define EDITOR (export EDITOR=nano) o usa /prompt ")}${m}${__t(" set <texto>")}`);
    if (!nt) return warn(__t('texto vacío · no cambio nada'));
    if (nt === cfg.prompts[m]) return say(`${__t("sin cambios en [")}${m}]`, '  ', dim);
    cfg.prompts[m] = nt; save();
    return ok(`prompt [${m}${__t("] actualizado")}`);
  }
  warn(__t('uso: /prompt [identidad|base|auto|chat|cmd|agent] show|set <txt>|edit|reset'));
}, { usage: '[identidad|base|auto|chat|cmd|agent] [show|set|edit|reset]', args: ['identidad', 'base', 'auto', 'chat', 'cmd', 'agent', 'show', 'set', 'edit', 'reset'],
  long: __t('La IA recibe: identidad (fija) + base + prompt del modo actual + entorno. La identidad ("Tú eres Runit…") va siempre primera y NO se puede editar, cambiar ni restaurar; /prompt identidad la muestra. /prompt muestra lo que se envía y qué partes editaste (✎). /prompt edit (sin nombre) edita la BASE; /prompt auto edit edita solo ese modo. reset sin nombre restaura todos los editables.') });

register('api', __t('clave, url, proveedor y modelo'), (arg) => {
  const [k, ...v] = arg.split(' '), val = v.join(' ').trim();
  const map = { provider: 'provider', url: 'baseUrl', key: 'apiKey', model: 'model' };
  if (!k) { out('\n'); [[__t('proveedor'), cfg.provider], [__t('modelo'), cfg.model], [__t('clave'), mask(key())], ['url', cfg.baseUrl], [__t('body extra'), JSON.stringify(cfg.extraBody || {})]]
    .forEach(([a, b]) => say(`${dim(a.padEnd(9))}${bold(b)}`)); return out('\n'); }
  if (k === 'body') {                                                   // campos extra en cada petición (JSON) · off = quitar
    try { cfg.extraBody = val === 'off' || !val ? {} : JSON.parse(val); } catch { return warn(__t('JSON no válido · ej: /api body {"chat_template_kwargs":{"enable_thinking":false}}')); }
    save(); return ok(__t('body extra: ') + JSON.stringify(cfg.extraBody));
  }
  if (!map[k] || !val) return warn(__t('uso: /api provider|url|key|model|body <valor>'));
  if (k === 'provider') {
    if (!PROVIDERS[val]) return warn('provider: ' + Object.keys(PROVIDERS).join(' | '));
    cfg.baseUrl = PROVIDERS[val].base;
  }
  cfg[map[k]] = val; save(); ok(`${k}${__t(" actualizado")}`);
  if (k === 'provider' && ['ollama', 'llamacpp', 'vllm'].includes(val)) say(`${__t("Modelo local en ")}${cfg.baseUrl}${__t(": no necesita clave. /local busca el servidor y sus modelos · /models para elegir.")}`, '  ', dim);
}, { usage: __t('provider|url|key|model|body <valor>'), args: ['provider', 'url', 'key', 'model', 'body'],
  long: __t('body: JSON que se añade a cada petición (p. ej. apagar el razonamiento de modelos que piensan mucho). "/api body off" lo quita.') });

const ENUMS = { lang: ['es', 'en', 'eo'], sandbox: ['auto', 'strict', 'off'], colors: ['auto', 'truecolor', '256', '16', 'off'], mode: ['auto', 'chat', 'cmd', 'agent'], callMode: ['auto', 'chat', 'cmd', 'agent'], readTerm: ['auto', 'on', 'off'], provider: Object.keys(PROVIDERS) };
register('set', __t('cambiar ajustes (/help set)'), async (arg, ctx) => {
  const [k, v0] = arg.split(/\s+/);
  if (k === 'accent') return registry.get('accent').run(v0 || '', ctx || {});
  if (k === 'prefix' && !require('./names').PREFIX_OK.test(v0 || '')) return warn(__t('prefijo: un solo símbolo, sin letras, números ni espacios; no ! ? - ~ $ # ` " \' ( ) & | < > \\'));
  if (k === 'fallback') {                                                  // /set fallback <ollama|llamacpp|vllm> <modelo> [url] · /set fallback off
    const parts = (arg || '').trim().split(/\s+/).slice(1);
    if (!parts.length) return ok(`fallback = ${shownVal('fallback')}`);
    if (['off', 'no', 'none', 'ninguno'].includes(parts[0])) { cfg.fallback = null; save(); return ok('fallback = ' + __t('ninguno')); }
    const [prov, model, url] = parts;
    if (!require('./config').LOCAL.includes(prov) || !model) return warn(__t('uso: /set fallback <ollama|llamacpp|vllm> <modelo> [url] · /set fallback off'));
    cfg.fallback = { provider: prov, model, baseUrl: url || PROVIDERS[prov].base };
    save(); return ok(`fallback = ${shownVal('fallback')}`);
  }
  if (!k) {
    const w = boxW(), lw = Math.max(...SETTINGS.map(s => s.length)) + 2;
    const rows = SETTINGS.map(s => acc(s.padEnd(lw)) + (cfg[s] !== DEFAULTS[s] ? bold(shownVal(s)) + dim(' ✎') : dim(shownVal(s))));
    return out('\n' + indent(UI.box(rows, { title: UI.accb(__t('Ajustes')), w, shadow: cfg.shadow !== false, foot: dim(__t('/set <ajuste> [valor] · ✎ = cambiado')) })) + '\n');
  }
  if (!SETTINGS.includes(k)) return warn(__t('uso: /set <ajuste> <valor> · /set muestra la lista'));
  const t = typeof DEFAULTS[k];
  let v = v0;
  if (v === undefined) {                                                   // sin valor: boolean = alterna · lista cerrada = menú
    if (t === 'boolean') v = String(!cfg[k]);
    else if (ENUMS[k]) {
      const r = await UI.select(ENUMS[k].map(x => ({ label: x, value: x, mark: String(cfg[k]) === x ? '●' : '' })), { title: [acc(`  ${k}`)], start: Math.max(0, ENUMS[k].indexOf(String(cfg[k]))), echo: false });
      if (!r) return r === undefined ? warn(`${__t("uso: /set ")}${k} <${ENUMS[k].join('|')}>`) : undefined;
      v = r.value;
    } else return warn(`${__t("uso: /set ")}${k}${__t(" <valor> · ahora: ")}${cfg[k]}`);
  }
  if (t === 'number') {
    const n = Number(v), r = RANGE[k];
    if (!Number.isFinite(n) || (r && (n < r[0] || n > r[1]))) return warn(`${k}: ${r ? __t('entre ') + r[0] + ' y ' + r[1] : __t('un número')} · ${__t('ahora: ')}${cfg[k]}`);
  }
  cfg[k] = t === 'number' ? Number(v) : t === 'boolean' ? ['true', 'on', '1', 's'].includes(v) : v;
  save(); if (k === 'colors') UI.resetColors(); if (k === 'sandbox') require('./sandbox').reset();
  ok(`${k} = ${cfg[k]}`);
}, { usage: __t('[ajuste valor]'), args: SETTINGS, long: __t('Sin argumentos muestra los valores. Un booleano sin valor se alterna; los de lista cerrada (colors, mode, callMode, readTerm, provider) abren un menú. Ajustes: ') + SETTINGS.join(', ') + '.' });

register('models', __t('elegir modelo de tu API'), async (arg, { q }) => {
  const stop = spinner(__t('consultando modelos'));
  let ids;
  try {
    const r = await fetch(cfg.baseUrl.replace(/\/$/, '') + '/models', { headers: PROVIDERS[cfg.provider].headers(key()) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    ids = ((await r.json()).data || []).map(m => m.id);
  } catch (e) { stop(); return say('✖ ' + e.message, '  ', bold); }
  stop();
  const skip = /embed|safety|guard|clip|detector|retriev|topic-control|translate|calibration|gliner/i;
  if (arg !== 'all') ids = ids.filter(i => !skip.test(i));
  if (arg && arg !== 'all') ids = ids.filter(i => i.toLowerCase().includes(arg.toLowerCase()));
  if (!ids.length) return warn(__t('sin resultados'));
  const r = await UI.select(ids.map(id => ({ label: id, value: id, mark: id === cfg.model ? '●' : '' })),
    { title: [acc(__t('  Elegir modelo')) + dim(`  ${ids.length}${__t(" disponibles")}`)], filter: true, max: 12, start: Math.max(0, ids.indexOf(cfg.model)), echo: false });
  let pick;
  if (r === undefined) {                                                   // sin terminal interactiva: lista numerada
    out('\n'); ids.forEach((id, n) => out(`  ${dim(String(n + 1).padStart(2))} ${UI.clip(id, W() - 6) === id && id === cfg.model ? bold('● ' + id) : UI.clip(id, W() - 6)}\n`));
    pick = ids[Number((await q(dim(__t('\n  # (enter = cancelar) ')))).trim()) - 1];
  } else pick = r && r.value;
  if (pick) { cfg.model = pick; save(); ok(`${__t("modelo → ")}${pick}`); }
}, { usage: '[filtro|all]', long: __t('Lista los modelos de tu API en un menú: ↑↓ para moverte, escribe para filtrar, enter para elegir. Un texto como argumento filtra de entrada; "all" muestra todos (incluidos embeddings y similares).') });

const Pol = require('./policy'), SB0 = require('./sandbox');
register('readonly', __t('modo solo lectura: nada de rm, dd, mkfs… (on | off)'), (arg) => {
  const a = arg.trim().toLowerCase();
  cfg.readOnly = a === 'on' ? true : a === 'off' ? false : !cfg.readOnly;
  save();
  cfg.readOnly
    ? (ok(__t('modo solo lectura activado')), say(__t('Solo se ejecutan comandos de una lista cerrada de lectura (ls, cat, grep, git status…). Se bloquea todo lo demás, aunque lo pidas tú: rm, dd, mkfs, mv, redirecciones >, sudo, intérpretes… /readonly off lo desactiva; la IA no puede. ') + (SB0.probe().ok ? __t('Además corre aislado con bubblewrap.') : __t('Sin bubblewrap solo se aplica el filtro de Runit (/sandbox).')), '  ', dim))
    : ok(__t('modo solo lectura desactivado'));
}, { usage: '[on|off]', args: ['on', 'off'], long: __t(`Modo solo lectura GARANTIZADO dentro de Runit: lista cerrada (todo lo que no se sepa de lectura se bloquea, no se pregunta). Vale para lo que propone la IA, lo que editas y lo que escribes tú en modo shell o con "!". Sin argumentos alterna. Solo para esta llamada: ${NAME} -r "…". No es un sandbox del sistema operativo: para aislamiento real, ejecuta ${NAME} en un contenedor o con un usuario sin permisos de escritura.`) });

register('policy', __t('listas negra y blanca de comandos (/policy deny add rm)'), async (arg) => {
  const [a, b, ...rest] = arg.trim().split(/\s+/), val = rest.join(' ').trim(), pol = Pol.load();
  const show = () => {
    const w = boxW(), rows = [
      `${dim(__t('solo lectura  '))}${Pol.readOnly() ? UI.accb(__t('activado')) : dim(__t('desactivado'))}`,
      `${dim(__t('lista estricta'))}${pol.allowOnly ? UI.accb(__t('sí: lo que no esté en la blanca se bloquea')) : dim('no')}`,
      '', UI.shade() + ' ' + UI.accb(__t('NEGRA')) + dim(__t('  (siempre bloqueado)')), ...(pol.deny.length ? pol.deny.map((p, i) => `  ${dim(String(i + 1).padStart(2))} ${p}`) : [dim(__t('  (vacía)'))]),
      '', UI.shade() + ' ' + UI.accb(__t('BLANCA')) + dim(__t('  (aprobado de antemano)')), ...(pol.allow.length ? pol.allow.map((p, i) => `  ${dim(String(i + 1).padStart(2))} ${p}`) : [dim(__t('  (vacía)'))]),
    ];
    out('\n' + indent(UI.box(rows, { title: UI.accb(__t('Política')), w, shadow: cfg.shadow !== false, foot: dim(P.policy.replace(os.homedir(), '~')) })) + '\n');
  };
  if (!a) return show();
  if (a === 'test') { const c = [b, ...rest].join(' ').trim(); if (!c) return warn(__t('uso: /policy test <comando>')); const v = Pol.check(c); return v.ok ? ok(Pol.trusted(c) ? __t('permitido (y aprobado de antemano)') : __t('permitido')) : warn(__t('bloqueado · ') + v.why); }
  if (a === 'edit') {
    if (!fs.existsSync(P.policy)) Pol.save(pol);
    const [ed, ...ea] = (process.env.VISUAL || process.env.EDITOR || 'nano').split(/\s+/);
    const r = cooked(() => spawnSync(ed, [...ea, P.policy], { stdio: 'inherit' }));
    return r.error ? warn(`${__t("no pude abrir el editor \"")}${ed}" · define EDITOR`) : ok(__t('política guardada'));
  }
  if (a === 'allowonly') { pol.allowOnly = b === 'on' || (b !== 'off' && !pol.allowOnly); Pol.save(pol); return ok(__t('lista blanca estricta: ') + (pol.allowOnly ? __t('sí') : 'no')); }
  if ((a === 'deny' || a === 'allow') && (b === 'add' || b === 'rm') && val) {
    const L = pol[a];
    if (b === 'add') { if (!L.includes(val)) L.push(val); }
    else { const i = /^\d+$/.test(val) ? Number(val) - 1 : L.indexOf(val); if (i < 0 || !L[i]) return warn(__t('no está en la lista')); L.splice(i, 1); }
    Pol.save(pol); return ok(`${a === 'deny' ? __t('lista negra') : __t('lista blanca')}: ${b === 'add' ? __t('añadido') : __t('quitado')} · ${val}`);
  }
  warn(__t('uso: /policy [deny|allow add|rm <patrón>] · allowonly on|off · test <comando> · edit'));
}, { usage: __t('[deny|allow add|rm <patrón> | allowonly on|off | test <cmd> | edit]'), args: ['deny', 'allow', 'allowonly', 'test', 'edit'],
  long: __t('Sin argumentos muestra la política. Patrón: una palabra ("rm") bloquea/aprueba ese comando incluso tras sudo, env, xargs, find -exec o sh -c; con espacios o * es un glob sobre el comando ("git push*") o sobre la línea entera ("curl * | sh"). Lista negra: siempre bloqueado (gana a todo). Lista blanca: aprobado de antemano, se ejecuta sin preguntar (con vista previa; lo peligroso sigue pidiendo "si"). allowonly on: lo que no encaje en la blanca se bloquea. /policy test <cmd> dice qué pasaría. Se guarda en ~/.rit/policy.json; la IA no puede modificarlo.') });

// Modelos locales: Ollama, llama.cpp y vLLM, sin API externa ni clave.
const LOCALS = [['ollama', 'Ollama', PROVIDERS.ollama.base, 'ollama serve · ollama pull llama3.2'], ['llamacpp', 'llama.cpp', PROVIDERS.llamacpp.base, 'llama-server -m modelo.gguf --port 8080'], ['vllm', 'vLLM', PROVIDERS.vllm.base, 'vllm serve <modelo>']];
async function probe(base) {
  try { const r = await fetch(base.replace(/\/$/, '') + '/models', { signal: AbortSignal.timeout(1200) }); if (!r.ok) return null; return ((await r.json()).data || []).map(m => m.id); } catch { return null; }
}
register('local', __t('buscar y usar un modelo local (Ollama, llama.cpp, vLLM)'), async () => {
  const stop = spinner(__t('buscando servidores locales'));
  const found = (await Promise.all(LOCALS.map(async ([id, name, base, how]) => ({ id, name, base, how, models: await probe(base) })))).filter(x => x.models);
  stop();
  if (!found.length) {
    const w = boxW();
    return out('\n' + indent(UI.box([dim(__t('No encuentro ningún servidor local en los puertos habituales.')), '',
      ...LOCALS.map(([, n, b, how]) => `${UI.accb(n.padEnd(10))}${how}  ${dim(b.replace('/v1', ''))}`), '', dim(__t('Arráncalo y vuelve a ejecutar /local. Si usa otro puerto: /api provider ollama · /api url http://host:puerto/v1'))], { title: UI.accb(__t('Modelos locales')), w, shadow: cfg.shadow !== false })) + '\n');
  }
  const opts = found.flatMap(f => f.models.map(m => ({ label: m, desc: f.name, value: { f, m }, mark: cfg.provider === f.id && cfg.model === m ? '●' : '' })));
  const r = await UI.select(opts, { title: [acc(__t('  Modelo local')) + dim(`  ${found.map(f => f.name).join(' · ')}${__t(" · sin API externa")}`)], filter: true, max: 12, echo: false });
  if (r === undefined) return found.forEach(f => say(`${f.name}: ${f.models.join(', ')}`));
  if (!r) return;
  cfg.provider = r.value.f.id; cfg.baseUrl = r.value.f.base; cfg.model = r.value.m; save();
  ok(`${r.value.f.name} · ${r.value.m}`); say(__t('Todo queda en tu máquina: no hace falta clave ni conexión (salvo que uses /open).'), '  ', dim);
}, { long: __t('Busca servidores locales (Ollama :11434 — o OLLAMA_HOST —, llama.cpp :8080, vLLM :8000), lista sus modelos y deja elegir uno: configura proveedor, URL y modelo. No necesita API key. También: /api provider ollama|llamacpp|vllm, /api url … y /models para cambiar de modelo.') });

const SB = require('./sandbox');
register('sandbox', __t('aislamiento real con bubblewrap en solo lectura (auto | strict | off | test)'), async (arg) => {
  const a = arg.trim().toLowerCase(), p = SB.probe();
  if (['auto', 'strict', 'off'].includes(a)) { cfg.sandbox = a; save(); SB.reset(); return ok('sandbox ' + a); }
  if (a === 'test') {
    if (!p.ok) return warn(p.why + __t(' · instálalo: sudo apt install bubblewrap · sudo dnf install bubblewrap · sudo pacman -S bubblewrap'));
    const r = SB.selfTest(); return r.ok ? ok(__t('aislamiento verificado: dentro de bwrap NO se puede escribir ni en la carpeta actual ni en $HOME')) : warn(r.why);
  }
  const w = boxW();
  out('\n' + indent(UI.box([`${dim(__t('modo          '))}${UI.accb(SB.mode())}${dim(SB.mode() === 'auto' ? __t('  (usa bwrap en solo lectura si está)') : SB.mode() === 'strict' ? __t('  (sin bwrap, en solo lectura no se ejecuta nada)') : __t('  (nunca)'))}`,
    `${dim('bubblewrap    ')}${p.ok ? UI.accb(__t('disponible')) : dim(p.why)}`, `${dim(__t('solo lectura  '))}${Pol.readOnly() ? UI.accb(__t('activado')) : dim(__t('desactivado'))}`, '',
    dim(__t('En solo lectura, el comando corre con TODO el sistema de archivos en solo lectura (el kernel lo impide), además del filtro de Runit.')),
    dim(__t('/sandbox test lo comprueba de verdad · /sandbox auto|strict|off'))], { title: UI.accb('Sandbox'), w, shadow: cfg.shadow !== false })) + '\n');
}, { usage: '[auto|strict|off|test]', args: ['auto', 'strict', 'off', 'test'], long: __t('Aislamiento real con bubblewrap (bwrap) para el modo solo lectura. auto (por defecto): se usa si está instalado y funciona, si no solo el filtro de Runit. strict: en solo lectura exige bwrap y, si falta, no se ejecuta nada. off: nunca. /sandbox test intenta escribir dentro del aislamiento y debe fallar. Requiere bubblewrap (apt/dnf/pacman install bubblewrap) y espacios de nombres de usuario habilitados.') });

const ES_NAME = { turquesa: 0, verde: 1, azul: 2, violeta: 3, rosa: 4, naranja: 5, ambar: 6, rojo: 7, blanco: 8 };   // los nombres en español se aceptan siempre
const PRESETS = [[__t('turquesa'), '#10baba'], [__t('verde'), '#2ecc71'], [__t('azul'), '#3b82f6'], [__t('violeta'), '#8b5cf6'], [__t('rosa'), '#ec4899'], [__t('naranja'), '#f97316'], [__t('ámbar'), '#f59e0b'], [__t('rojo'), '#ef4444'], [__t('blanco'), '#e5e7eb']];
const curAccent = () => String(cfg.accent || '').toLowerCase();
const I18N = require('./i18n');
register('lang', __t('idioma de la interfaz: es | en | eo'), async (arg) => {
  let v = arg.trim().toLowerCase();
  const cur = I18N.lang();
  if (!v) {
    const r = await UI.select([{ label: 'Español', desc: 'es', value: 'es', mark: cur === 'es' ? '●' : '' }, { label: 'English', desc: 'en', value: 'en', mark: cur === 'en' ? '●' : '' }, { label: 'Esperanto', desc: 'eo', value: 'eo', mark: cur === 'eo' ? '●' : '' }],
      { title: [acc('  Idioma / Language')], start: ['es', 'en', 'eo'].indexOf(cur), echo: false });
    if (r === undefined) return warn(__t('uso: /lang es|en|eo · ahora: ') + cur);
    if (!r) return;
    v = r.value;
  }
  const L = /^(es|esp|spa|español|espanol|spanish)$/.test(v) ? 'es' : /^(en|eng|english|ingles|inglés)$/.test(v) ? 'en' : /^(eo|epo|esperanto)$/.test(v) ? 'eo' : null;
  if (!L) return warn(__t('uso: /lang es|en|eo · ahora: ') + cur);
  cfg.lang = L; save();
  say(L === 'en' ? 'Language: English' : L === 'eo' ? 'Lingvo: Esperanto' : 'Idioma: Español', '  ', UI.accb);
  if (S.restart) { say(L === 'en' ? 'Restarting the session to apply it everywhere…' : L === 'eo' ? 'La seanco rekomenciĝas por apliki ĝin ĉie…' : 'Reiniciando la sesión para aplicarlo en todas partes…', '  ', dim); S.restart(); }
  else say(L === 'en' ? 'Applied. Menus and help use it from the next run.' : L === 'eo' ? 'Aplikite. La menuoj kaj helpo uzos ĝin ekde la sekva rulado.' : 'Aplicado. Los menús y la ayuda lo usan desde la próxima ejecución.', '  ', dim);
}, { usage: '[es|en|eo]', args: ['es', 'en', 'eo'], long: __t(`Cambia el idioma de la interfaz: es (Español), en (English) o eo (Esperanto). Sin argumentos abre un menú. También: ${NAME} --lang eo, /set lang eo o la variable RIT_LANG=eo (solo para esa ejecución). En una sesión se reinicia sola para aplicarlo a todo. La IA responde en el idioma elegido; los comandos y el código no cambian.`) });

register('accent', __t('color de acento en HEX: logo, marcos y etiquetas (/accent #ff8800)'), async (arg, ctx = {}) => {
  let v = arg.trim().toLowerCase();
  const sw = h => UI.fgRGB(...[1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16))) + '██' + '\x1b[0m';
  if (!v) {
    const r = await UI.select([...PRESETS.map(([n, h]) => ({ label: n, desc: `${sw(h)} ${dim(h)}`, value: h, mark: h === curAccent() ? '●' : '' })), { label: __t('Personalizado…'), desc: __t('escribe un HEX'), value: '?' }],
      { title: [acc(__t('  Color de acento')) + dim(`${__t("  ahora ")}${cfg.accent}`), dim(__t("  (en la terminal, un # sin comillas es un comentario: rit --accent '#b2bf83' o rit --accent b2bf83)"))], start: Math.max(0, PRESETS.findIndex(p => p[1] === curAccent())), max: 12, echo: false });
    if (r === undefined) return warn(`${__t("uso: /accent #rrggbb · ahora: ")}${cfg.accent} · presets: ${PRESETS.map(p => p[0]).join(', ')}`);
    if (!r) return;
    v = r.value === '?' ? (ctx.q ? (await ctx.q(dim(__t('  HEX (ej. #ff8800) › ')))).trim().toLowerCase() : '') : r.value;
    if (!v) return;
  }
  if (v === 'reset' || v === 'default') v = UI.DEFAULT_ACCENT;
  const byName = PRESETS.find(p => p[0].normalize('NFD').replace(/[\u0300-\u036f]/g, '') === v.normalize('NFD').replace(/[\u0300-\u036f]/g, ''));
  const esI = ES_NAME[v.normalize('NFD').replace(/[\u0300-\u036f]/g, '')];
  const hx = UI.normHex(byName ? byName[1] : esI !== undefined ? PRESETS[esI][1] : v);
  if (!hx) return warn(`"${v}${__t("\" no es un color HEX · ejemplos: #ff8800, f80, ")}${PRESETS.map(p => p[0]).join(', ')}`);
  cfg.accent = hx; save(); UI.setAccent(hx);
  const lum = ([1, 3, 5].map(i => parseInt(hx.slice(i, i + 2), 16)).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0)) / 255;
  ok(`${__t("acento ")}${hx}`);
  out('\n' + require('./logo').render('text').map(l => '  ' + l).join('\n') + '\n\n');
  if (lum < 0.14) say(__t('Ese color es muy oscuro: puede verse poco en una terminal de fondo oscuro.'), '  ', dim);
  if (UI.level() === 1) say(__t('Tu terminal solo tiene 16 colores: se usa el más cercano. /colors lo comprueba.'), '  ', dim);
}, { usage: __t('[#rrggbb | nombre | reset]'), args: PRESETS.map(p => p[0]).concat(['reset']), long: __t(`Cambia el color de acento de Runit: el degradado del logo, los marcos, las etiquetas ▓▒░, los comandos y todo lo que lleva color. Admite HEX de 6 o 3 cifras (#ff8800, f80), un nombre (turquesa, verde, azul, violeta, rosa, naranja, ámbar, rojo, blanco) o reset (vuelve al #10baba de la marca). Sin argumentos abre un menú. También: /set accent #ff8800, la variable RIT_ACCENT o ${NAME} --accent <hex>. El degradado del logo se deriva del acento (del color oscurecido al color a máximo brillo y de ahí al blanco).`) });

register('menu', __t('menú de comandos: elige uno (↑↓, escribe para filtrar, enter)'), async (arg, { q }) => {
  const list = [...registry.values()].filter(c => !c.alias && c.name !== 'menu');
  const r = await UI.select(list.map(c => ({ label: require('./names').prefix() + c.name, desc: c.desc, value: c })), { title: [acc(__t('  Comandos')) + dim(__t(`  (también: ${NAME} --help)`))], filter: true, max: 12, echo: false });
  if (r === undefined) return registry.get('help').run('', {});
  if (!r) return;
  const c = r.value;
  let a = '';
  if (c.usage && /^</.test(c.usage)) a = (await q(dim(`  /${c.name} ${c.usage} › `))).trim();     // argumento obligatorio
  return slash(`${require('./names').prefix()}${c.name} ${a}`.trimEnd(), q);
}, { long: __t('Abre un menú con todos los comandos. Escribe para filtrar y pulsa enter. En la sesión también basta con escribir / solo.') });

register('colors', __t('comprobar los colores y el sombreado de tu terminal'), () => {
  const E = process.env, L = UI.level(), names = [__t('sin color'), __t('16 colores'), __t('256 colores'), __t('color verdadero (24 bits)')];
  const w = boxW(), g = n => Array.from({ length: n }, (_, i) => UI.fgRGB(...[0, 1, 2].map(k => Math.round(UI.ACCENT[k] + ([255, 255, 255][k] - UI.ACCENT[k]) * i / (n - 1)))) + '█' + '\x1b[0m').join('');
  const body = [
    `${dim(__t('detectado      '))}${UI.accb(names[L])}`,
    `${dim('COLORTERM      ')}${E.COLORTERM || dim(__t('(vacío)'))}   ${dim('TERM  ')}${E.TERM || dim(__t('(vacío)'))}   ${dim(__t('ajuste  '))}${cfg.colors}`,
    '',
    `${dim(__t('degradado      '))}${g(32)}`,
    `${dim(__t('sombreado      '))}${UI.shade()}  ${UI.shadeAt(0, '▓▓▓▓')}${UI.shadeAt(1, '▒▒▒▒')}${UI.shadeAt(2, '░░░░')}`,
    '',
    dim(__t('Si ves el degradado a bandas o todo del mismo tono y tu terminal es moderna:')),
    `  ${acc('/set colors truecolor')}   ${dim(__t('(o 256 · 16 · off · auto)'))}`,
    dim(__t('La sombra ░ del logo y de los marcos funciona sin color: /set logoShadow · /set shadow')),
  ];
  out('\n' + indent(UI.box(body, { title: UI.accb(__t('Colores')), w, shadow: cfg.shadow !== false })) + '\n');
}, { long: __t('Muestra cuántos colores detecta Runit en tu terminal (sin color, 16, 256 o 24 bits) y una muestra del degradado y del sombreado ▓▒░. Si tu terminal soporta más de lo que anuncia (ssh, sudo, tmux…), fuerza el nivel con /set colors truecolor.') });

register('log', __t('comandos ejecutados / denegados'), () => {
  let rows = []; try { rows = fs.readFileSync(P.xlog, 'utf8').trim().split('\n').slice(-12).map(l => JSON.parse(l)); } catch {}
  if (!rows.length) return say(__t('sin historial de ejecución'), '  ', dim);
  out('\n' + rows.map(r => `  ${r.decision === 'ejecutado' ? (r.code === 0 ? '✔' : '✖') : /^(deshecho|rehecho)$/.test(r.decision) ? '↶' : dim('✖')} ${UI.clip(String(r.cmd || r.why || '').split('\n')[0], W() - 4)}`).join('\n') + '\n\n');
});

register('config', __t('ver configuración'), () => {
  out('\n'); Object.entries({ ...cfg, apiKey: mask(cfg.apiKey), prompts: undefined }).filter(([, v]) => v !== undefined)
    .forEach(([k, v]) => say(`${dim(k.padEnd(12))}${bold(String(v))}`)); out('\n');
});

register('term', __t('leer la terminal: ver lo que se enviaría · on|off|auto'), (arg) => {
  if (['on', 'off', 'auto'].includes(arg)) { cfg.readTerm = arg; save(); return ok(__t('leer terminal: ') + arg); }
  const r = T.read();
  if (!r) return warn(T.help());
  out('\n'); say(`${r.lines}${__t(" líneas · ")}${r.src}${__t(" · claves ocultas")}`, '  ', dim);
  r.text.split('\n').slice(-12).forEach(l => out(dim('  │ ') + UI.clip(l, W() - 4) + '\n')); out('\n');
}, { usage: '[on|off|auto]', args: ['on', 'off', 'auto'],
  long: __t(`Sin argumentos muestra las últimas líneas que Runit leería. auto: lee solo si lo pides (\"arregla esto\", \"el error\"…) · on: siempre · off: nunca. Fuentes: tmux, kitty, wezterm o ${NAME} --rec.`) });

register('ctx', __t('ver todo lo que se envía a la IA y cuántos tokens ocupa'), (arg) => {
  const q = arg && arg !== 'full' ? arg : S.query;                       // /ctx <pregunta>: prueba qué recibiría con esa pregunta
  const parts = require('./api').promptParts(q), tok = t => Math.ceil(t.length / 4);
  const hist = S.history.reduce((n, m) => n + m.content.length, 0);
  out('\n');
  const rows = parts.map(p => [p[0], tok(p[1]), p[2] ? p[2].map(x => `${x.src} › ${x.head}`).join(' · ') : '']);
  rows.push([__t('historial'), Math.ceil(hist / 4), `${S.history.length}${__t(" mensajes")}`]);
  const total = rows.reduce((n, r) => n + r[1], 0), w = Math.max(...rows.map(r => r[0].length)) + 2;
  rows.forEach(r => out(`  ${bold(r[0].padEnd(w))}${('~' + r[1]).padStart(6)} tok${r[2] ? '  ' + dim(UI.clip(r[2], Math.max(10, W() - w - 20))) : ''}\n`));
  out('\n'); say(`total ≈ ${total}${__t(" tok por petición (+ tu mensaje y la respuesta)")}`, '  ', dim);
  if (arg === 'full') { out('\n'); parts.forEach(p => { say(`── ${p[0]} ──`, '  ', dim); p[1].split('\n').forEach(l => say(l)); }); }
  out('\n');
}, { usage: __t('[full | pregunta]'), args: ['full'], long: __t('/ctx <pregunta> calcula la documentación que se recuperaría para esa pregunta. Desglose de lo que acompaña a cada petición: prompt base y de modo, notas, entorno, documentación recuperada para tu última petición, terminal e historial, con tokens aproximados (4 caracteres ≈ 1 token). /ctx full muestra el texto completo.') });

register('docs', __t('fuentes de documentación · /docs <consulta> prueba qué se recuperaría'), (arg) => {
  const K = require('./know');
  if (arg) {
    const r = K.search(arg);
    out('\n'); if (!r.length) say(__t('ningún fragmento coincide con esa consulta'), '  ', dim);
    r.forEach(x => { say(`${x.c.src} › ${x.c.head}  (${x.sc.toFixed(1)})`, '  ', bold); say(UI.clip(x.c.text.replace(/\s+/g, ' '), 150), '    ', dim); });
    return out('\n');
  }
  const st = K.stats(), n = (k) => st[k] ? `${st[k].files.size}${__t(" archivo(s) · ")}${st[k].chunks}${__t(" fragmentos")}` : __t('ninguno');
  out('\n');
  out(`  ${bold('Runit'.padEnd(10))}${__t("guía y comandos · ")}${n('rit')}\n`);
  out(`  ${bold(__t('tuyos').padEnd(10))}${n('user')} · ${P.docs}\n`);
  out(`  ${bold(__t('proyecto').padEnd(10))}${__t("README y docs/ · ")}${n('project')}\n`);
  say(cfg.docs ? __t('Se envían solo los fragmentos que coinciden con tu petición (docsBudget caracteres como máximo).') : __t('Desactivado: /set docs true'), '  ', dim);
  say(`${__t("Añade tus apuntes (.md/.txt) a ")}${P.docs}`, '  ', dim); out('\n');
}, { usage: __t('[consulta]'), long: __t('Sin argumentos lista las fuentes de documentación indexadas: la guía y los comandos de Runit, tus archivos de ~/.rit/docs y los .md del proyecto actual (README, docs/). Con una consulta muestra qué fragmentos se recuperarían, para ajustar tus documentos.') });

register('resume', __t('resume un archivo grande por trozos · /resume <archivo> [enfoque]'), async (arg, ctx = {}) => {
  const R = require('./resume');
  if (!require('./config').ready()) return warn(__t('falta la API key: /api key <clave> (o un modelo local con /local)'));
  const m = String(arg || '').trim().match(/^(?:"([^"]+)"|'([^']+)'|(\S+))\s*(.*)$/);
  if (!m) return warn(__t('uso: /resume <archivo> [enfoque]'));
  const file = m[1] || m[2] || m[3], focus = m[4] || '';
  const f = R.readFile(file);
  if (f.error) return warn(f.error);
  const p = R.plan(f.text, focus);
  say(`${__t('trozos')}: ${p.count} · ≈${p.sendTokens} ${__t('tokens a enviar')}`, '  ', dim);
  if (cfg.tokenBudget && p.sendTokens > cfg.tokenBudget) return warn(__t('supera tokenBudget · sube /set tokenBudget o usa un enfoque más corto'));
  if (p.count > 1 && !S.acceptAll && ctx.q) {
    const a = await ctx.q(`  ${__t('¿continuar?')} [s/N] `);
    if (!/^s/i.test(String(a || '').trim())) return;
  }
  S.abort = new AbortController();
  try {
    const r = await R.summarize({
      text: f.text, focus, raw: require('./api').raw, signal: S.abort.signal,
      onProgress: (i, n) => out(dim(`\r  ${__t('resumiendo')} ${i}/${n}   `)),
    });
    out('\x1b[2K\r\n');
    say(`${__t('resumen de')} ${bold(require('path').basename(f.file))}${focus ? dim(' · ' + focus) : ''}`, '  ', UI.accb);
    out('\n');
    r.summary.split('\n').forEach(l => say(l));
    out('\n');
    say(`${r.chunks} ${r.chunks === 1 ? __t('trozo') : __t('trozos')}${r.cached ? ` · ${r.cached} ${__t('desde caché')}` : ''}`, '  ', dim);
  } catch (e) {
    out('\x1b[2K\r');
    if (e.name === 'AbortError') warn(__t('cancelado'));
    else warn(e.message);
  } finally { S.abort = null; }
}, { usage: __t('<archivo> [enfoque]'), args: [], long: __t('Resume un archivo aunque no quepa en una sola petición (texto, PDF o Word .docx; el PDF necesita pdftotext de poppler-utils): lo parte en trozos, resume cada uno y une los resúmenes. Los trozos ya resumidos se guardan en caché (~/.rit/cache/resume). Si hay varios trozos, pide confirmación antes de enviar. El enfoque opcional guía el resumen: /resume server.log "solo errores de red".') });

register('schedule', __t('tareas programadas con systemd: add · list · run · log · rm'), (arg, ctx = {}) => require('./schedule').command(arg, ctx), { usage: __t('add "<cuándo>" "<tarea>" | list | run <id> | log <id> | rm <id>'), args: ['add', 'list', 'run', 'log', 'rm'], long: __t('Programa una tarea con un horario tipo cron (minuto hora * * día-semana): /schedule add "0 9 * * 1-5" "resume el log de errores de ayer". Se activa como timer de systemd de usuario (con Persistent=true: si el equipo estaba apagado, corre al despertar). La tarea es desatendida: solo puede usar comandos de lectura, rechaza cualquier confirmación y deja un registro en ~/.rit/logs (/schedule log <id>). Requiere systemd de usuario (Linux).') });

register('note', __t('guarda una preferencia permanente para la IA'), (arg) => {
  const t = arg.trim().replace(/\s+/g, ' ');
  if (!t) return warn(__t('uso: /note <texto>   ej: /note uso Arch y prefiero pacman'));
  if (t.length > 500) return warn(__t('máximo 500 caracteres por nota'));
  fs.mkdirSync(path.dirname(P.notes), { recursive: true }); fs.appendFileSync(P.notes, `- ${t}\n`, { mode: 0o600 });
  ok(__t('nota guardada · la IA la verá en cada petición'));
}, { usage: '<texto>', long: __t('Añade una línea a ~/.rit/RIT.md. La IA recibe esas notas en cada petición: úsalas para preferencias, convenciones y datos que no quieres repetir.') });

register('notes', __t('ver o editar las notas permanentes'), (arg) => {
  const K = require('./know');
  if (arg === 'edit') {
    fs.mkdirSync(path.dirname(P.notes), { recursive: true }); if (!fs.existsSync(P.notes)) fs.writeFileSync(P.notes, '', { mode: 0o600 });
    const [ed, ...ea] = (process.env.VISUAL || process.env.EDITOR || 'nano').split(/\s+/);
    const r = cooked(() => spawnSync(ed, [...ea, P.notes], { stdio: 'inherit' }));
    return r.error ? warn(`${__t("no pude abrir el editor \"")}${ed}" · define EDITOR`) : ok(__t('notas guardadas'));
  }
  const n = K.notes(); out('\n');
  say(`${bold(__t('usuario'))}  ${P.notes}`); n.global ? n.global.split('\n').forEach(l => say(l, '    ', dim)) : say(__t('(vacío) · /note <texto> o /notes edit'), '    ', dim);
  say(`${bold(__t('proyecto'))}  ${n.projectFile || __t('(no hay RIT.md en esta carpeta ni en sus padres)')}`); n.project && n.project.split('\n').slice(0, 12).forEach(l => say(l, '    ', dim));
  out('\n');
}, { usage: '[edit]', args: ['edit'], long: __t('Muestra las notas cargadas: las del usuario (~/.rit/RIT.md) y las del proyecto (RIT.md o .rit.md en la carpeta o sus padres). /notes edit abre las del usuario en tu editor.') });

register('rec', __t('terminal grabada: Runit puede leer lo que pasó en ella'), () => {
  if (process.env.RIT_REC) return say(__t('ya estás en una terminal grabada · escribe exit para salir'), '  ', dim);
  if (!process.stdin.isTTY) return warn(__t('necesita una terminal interactiva'));
  const args = process.platform === 'darwin' ? ['-q', '-t', '0', P.term] : ['-q', '-f', P.term];
  try { fs.writeFileSync(P.term, '', { mode: 0o600 }); } catch {}
  say(__t(`grabando · escribe exit para salir · dentro: ${NAME} "arregla esto"`), '  ', dim);
  const r = cooked(() => spawnSync('script', args, { stdio: 'inherit', env: { ...process.env, RIT_REC: '1', MINIA_REC: '1' } }));
  try { fs.unlinkSync(P.term); } catch {}                                  // la grabación no se conserva
  if (r.error) warn(__t('no encuentro el comando "script" (util-linux / bsdutils)'));
}, { long: __t('Abre tu shell dentro de `script`: lo que se ve en pantalla queda en un archivo temporal que Runit lee cuando se lo pides. Al salir (exit) se borra.') });

register('yes', __t('aceptar todo: ejecutar sin preguntar lo que no sea peligroso'), (arg) => {
  const a = arg.trim().toLowerCase();
  if (a === 'off' || a === 'no') { S.acceptAll = false; return ok(__t('aceptar todo desactivado · vuelve a pedirse permiso')); }
  if (a === 'on' || a === '' && !S.acceptAll) {
    S.acceptAll = true;
    ok(__t('aceptar todo activado en esta sesión '));
    return say(__t('Los comandos y acciones que NO sean peligrosos se ejecutarán sin preguntar, siempre mostrando su vista previa. Los peligrosos (rm -r, sudo, dd, ejecutables, enlaces sospechosos…) siguen pidiendo "si". /yes off lo desactiva.'), '  ', dim);
  }
  if (a === '') { S.acceptAll = false; return ok(__t('aceptar todo desactivado')); }
  warn(__t('uso: /yes [on|off]'));
}, { usage: '[on|off]', args: ['on', 'off'],
  long: __t(`Aceptar todo. Sin argumentos alterna. Con él activo, los comandos y acciones (abrir navegador, archivos, portapapeles) que no sean peligrosos se ejecutan sin pedir confirmación, mostrando igualmente la vista previa; los peligrosos siempre exigen escribir "si". Solo dura la sesión: nunca se guarda. Dentro de una confirmación puedes pulsar [t] para aceptar y activarlo. En llamadas sueltas: ${NAME} -y "…". Todo queda en /log.`) });
register(__t('aceptar'), __t('aceptar todo (alias de /yes)'), (arg, ctx) => registry.get('yes').run(arg, ctx), { alias: true });

register('open', __t('abrir una URL, archivo o carpeta con la aplicación predeterminada'), async (arg, { q }) => {
  if (!arg) return warn(__t('uso: /open <url | archivo | carpeta>'));
  const it = A.inspectAction({ type: 'open', arg });
  if (it.blocked) return warn(it.blocked);
  out(dim(`  ${it.cmd}\n`)); it.aff.forEach(l => out(dim(`  ↳ ${l}\n`)));
  if (it.lvl === 2) {
    it.why.forEach(w => out(bold(`  ⚠ ${w}\n`)));
    if (canon(await q(bold(__t('  escribe "si" para abrirlo: ')))) !== 'si') return say(__t('no se abrió'), '  ', dim);
  }
  const r = await A.runAction(it.act);
  r.code === 0 ? ok(__t('abierto')) : warn(r.err);
}, { usage: '<url|ruta>', long: __t('Abre una dirección http/https en el navegador predeterminado, o un archivo o carpeta con su aplicación predeterminada. Escribirlo tú es el permiso; si es ejecutable o un enlace sospechoso pide "si". También lo puede proponer la IA con vista previa.') });

register('copy', __t('copiar texto al portapapeles'), async (arg) => {
  if (!arg) return warn(__t('uso: /copy <texto>'));
  const r = await A.runAction({ type: 'copy', text: arg });
  r.code === 0 ? ok(__t('copiado al portapapeles')) : warn(r.err); if (r.note) say(r.note, '  ', dim);
}, { usage: '<texto>', long: __t('Copia el texto al portapapeles (wl-copy, xclip, pbcopy…; por SSH usa OSC 52 si tu terminal lo permite).') });

register('notify', __t('notificación rica: progreso, log y botones'), async (arg) => {
  if (!arg) return warn(__t('uso: /notify Título | mensaje | progress=60 | log=… | button=Ver registro:log'));
  const r = await require('./notify').send(arg);
  r.code === 0 ? (r.note ? say(r.note, '  ', dim) : ok(__t('notificación enviada'))) : warn(r.err);
}, { usage: __t('<Título | mensaje | opciones>'), long: __t('Envía una notificación de escritorio con extras separados por |: progress=0-100 (barra), urgency=low|normal|critical, log=texto (últimas líneas), button=Etiqueta:log|copy|open=https://… (hasta 3 botones; log abre ~/.rit/exec.log, copy copia el mensaje o el texto dado, open abre un enlace). Sin escritorio se muestra como tarjeta en la terminal con menú de botones. Runit también avisa solo cuando un comando tarda más de notifyAfter segundos (/set notify false lo desactiva).') });

// ── Undo inteligente y cola de tareas (la lógica está en lib/undo.js y lib/queue.js) ──
register('undo', __t('deshacer los cambios de la última acción (list · show · redo)'), (arg, ctx) => require('./undo').command(arg, ctx), { usage: __t('[nº | list | show | redo | clear]'), args: ['list', 'show', 'redo', 'clear'],
  long: __t('Undo inteligente. Antes de ejecutar un comando que modifica archivos, Runit guarda una copia de lo que va a tocar (rm, mv, cp, mkdir, redirecciones >, sed -i, chmod, tar -x, curl -o…); todos los comandos de una petición forman UNA acción. /undo la revierte entera, tras enseñarte qué restaura, qué elimina y qué revierte, y pide confirmación. Si un archivo cambió después de ese comando (lo editaste tú), te avisa: puedes saltarlo o forzar (tu versión actual se guarda y /redo la recupera). /undo list muestra las acciones guardadas, /undo show [nº] enseña qué haría sin hacerlo, /undo <nº> revierte esa acción, /redo la rehace, /undo clear borra el diario. Lo que no se puede restaurar (paquetes, servicios, red, git, algo mayor que undoMaxMB) se avisa en la vista previa del comando. No funciona en modo solo lectura. Las copias están en ~/.rit/undo (permisos 0600); /set undo false lo desactiva.') });
register('deshacer', __t('deshacer (alias de /undo)'), (arg, ctx) => require('./undo').command(arg, ctx), { alias: true });
register('redo', __t('rehacer lo que acabas de deshacer'), (arg, ctx) => require('./undo').command('redo ' + arg, ctx), { usage: __t('[nº]'), long: __t('Rehace la última acción que deshiciste con /undo (o la nº indicada). Si al deshacer forzaste un archivo que habías editado, /redo recupera tu versión.') });
register('queue', __t('cola de tareas pendientes: add · run · rm · move · clear'), (arg, ctx) => require('./queue').command(arg, ctx), { usage: __t('[add <texto> | run [nº] | rm <nº> | move <nº> <pos> | edit <nº> <texto> | clear [all]]'), args: ['add', 'run', 'next', 'rm', 'move', 'edit', 'clear', 'list'],
  long: __t(`Deja varias tareas pendientes y ejecútalas después, en orden. /queue add <texto> (o ${NAME} -q "texto") añade una tarea: no se pregunta nada a la IA todavía; con -c, -a o -x delante fijas el modo (comando, pregunta, agente). /queue lista; /queue run ejecuta todas las pendientes una tras otra (/queue run 3 solo la nº 3, /queue next la primera). Cada tarea se ejecuta en la carpeta donde la dejaste, con contexto limpio y por el camino de siempre: la IA responde, hay vista previa y pides permiso; la cola nunca salta confirmaciones (con -y solo se aceptan sin preguntar las que no son peligrosas). Si una falla o la rechazas, te pregunta si sigues con las demás. Cada tarea es una acción de /undo. /queue rm <nº>, /queue move <nº> <pos> (reordena), /queue edit <nº> <texto>, /queue clear (quita las terminadas; clear all todo). Se guarda en ~/.rit/queue.json y sobrevive entre llamadas y sesiones; la barra de estado y la pantalla de inicio avisan de cuántas hay pendientes.`) });
register('cola', __t('cola de tareas (alias de /queue)'), (arg, ctx) => require('./queue').command(arg, ctx), { alias: true });

register('splash', __t('repetir la pantalla de carga'), () => require('./splash').splash());

register('plugins', __t('lista de plugins cargados'), () => {
  const l = [...registry.values()].filter(c => c.plugin);
  if (!l.length) return say(`${__t("sin plugins · deja un .js en runit/plugins o en ")}${P.plugins}`, '  ', dim);
  out('\n'); l.forEach(c => say(`${bold(require('./names').prefix() + c.name)} ${dim(c.desc)}`)); out('\n');
});

// ── plugins: module.exports = { name, desc, usage?, args?, long?, run(arg, ctx) } (o un array de ellos) ──
function loadPlugins() {
  for (const d of [path.join(__dirname, '..', 'plugins'), P.plugins]) {
    let files; try { files = fs.readdirSync(d).filter(f => f.endsWith('.js')); } catch { continue; }
    for (const f of files) {
      try { for (const c of [].concat(require(path.join(d, f)))) register(c.name, c.desc, c.run, { usage: c.usage, args: c.args, long: c.long, plugin: true }); }
      catch (e) { say(`plugin ${f}: ${e.message}`, '  ', dim); }
    }
  }
}
loadPlugins();

async function slash(line, q) {
  const [c, ...rest] = line.slice(require('./names').prefix().length).split(' ');
  const cmd = registry.get(c);
  if (!cmd) return say(`${__t("comando desconocido: ")}${require('./names').prefix()}${c}${__t(" · prueba ")}${require('./names').prefix()}help`, '  ', bold);
  const askFn = S.boxed ? askBoxed : ask, retry = x => askFn(x, ...(S.boxed ? ['reintento', { term: false }] : []));
  return cmd.run(rest.join(' ').trim(), { q, cfg, S, save, key, ask: askFn, run: t => maybeRun(t, q, retry), term: T, ui: UI });
}

// /tokens: consumo de tokens. Última petición, sesión, y cuánto ocupa el contexto que se envía en cada petición (aprox.).
register('tokens', __t('consumo de tokens: última petición, sesión y tamaño del contexto'), () => {
  const fsx = require('fs'), { P } = require('./config'), { cfg: C } = require('./config');
  const est = s => Math.ceil(String(s || '').length / 4);
  const catalog = C.catalog !== false ? est(require('./catalog').text()) : 0;
  let notes = 0; try { notes = est(fsx.readFileSync(P.notes, 'utf8')); } catch {}
  const hist = est(JSON.stringify(S.history || []));
  const last = S.last || { in: 0, out: 0 };
  const b = C.tokenBudget || 0;
  say(`${bold(__t('última petición'))}  ↑ ${last.in}  ↓ ${last.out}`);
  say(`${bold(__t('sesión'))}  ↑ ${S.tin || 0}  ↓ ${S.tout || 0}  = ${S.tok || 0}  ${dim('(' + (S.reqs || 0) + ' ' + __t('peticiones') + ')')}`);
  say(`${bold(__t('contexto por petición (aprox.)'))}  ${dim(__t('catálogo'))} ${catalog}  ·  ${dim(__t('notas'))} ${notes}  ·  ${dim(__t('historial'))} ${hist}`);
  if (b > 0) say(`${bold(__t('presupuesto'))}  ${S.tok || 0} / ${b}  (${Math.round((S.tok || 0) / b * 100)}%)`);
  else say(dim(__t('sin presupuesto · /set tokenBudget N para avisar al 80 %')));
});

// /promptmark: el marcador del prompt (▓▒░ u otro, incluido un icono de Nerd Font). Se guarda en home.json.
const MARK_OPTIONS = [
  { label: '▓▒░', desc: 'Runit (por defecto)', value: '▓▒░' },
  { label: '\ue718', desc: 'Node (Nerd Font)', value: '\ue718' },
  { label: '\ue73c', desc: 'Python (Nerd Font)', value: '\ue73c' },
  { label: '\ue7a8', desc: 'Rust (Nerd Font)', value: '\ue7a8' },
  { label: '\ue0a0', desc: 'Git (Nerd Font)', value: '\ue0a0' },
  { label: '\uf308', desc: 'Docker (Nerd Font)', value: '\uf308' },
  { label: '\uf120', desc: 'terminal (Nerd Font)', value: '\uf120' },
  { label: '\uf105', desc: 'flecha (Nerd Font)', value: '\uf105' },
  { label: '❯', desc: 'flecha simple', value: '❯' },
  { label: '…', desc: 'escribir uno propio', value: '__custom__' },
];
register('promptmark', __t('marcador del prompt: ▓▒░, un icono de Nerd Font o uno propio · /promptmark <valor>'), async (arg, ctx = {}) => {
  const H = require('./home'), ui = require('./ui');
  const cur = (H.loadHome().conf.prompt || {}).mark || '▓▒░';
  let v = String(arg || '').trim();
  if (!v) {
    const r = await ui.select(MARK_OPTIONS.map(o => ({ ...o, mark: o.value === cur ? '●' : '' })),
      { title: [ui.acc(__t('  Marcador del prompt')), ui.dim(__t('  ● = actual · Nerd Font: el icono se ve solo con esa fuente'))], start: Math.max(0, MARK_OPTIONS.findIndex(o => o.value === cur)), max: 12, echo: false });
    if (!r) return;
    v = r.value;
    if (v === '__custom__') {
      v = ((ctx.q && await ctx.q(ui.dim(__t('  marcador (1-8 caracteres) › ')))) || '').trim();
      if (!v) return;
    }
  }
  if ([...v].length > 8 || /[\n\r]/.test(v)) return warn(__t('el marcador debe tener de 1 a 8 caracteres y sin saltos de línea'));
  const raw = H.readRaw(); raw.prompt = { ...(raw.prompt || {}), mark: v }; H.writeRaw(raw);
  say(__t('marcador: ') + v + dim(__t(' · se aplica en la siguiente línea')));
});

// /guia: guía de instalación del sistema elegido en el setup (o de otro: /guia arch). Se lee de docs/es/os.
register('guia', __t('guía de instalación de tu sistema (Arch, Debian, Ubuntu, Void, Windows o macOS) · /guia list'), async (arg) => {
  const G = require('./osguide'), ui = require('./ui');
  const v = String(arg || '').trim().toLowerCase();
  if (v === 'list' || v === 'lista') {
    say(__t('sistemas disponibles:'), '  ', bold);
    for (const o of G.OSES) out(`    ${acc(o.icon)}  ${acc(o.id.padEnd(9))} ${o.label}${cfg.system === o.id ? dim('  ● ' + __t('elegido')) : ''}\n`);
    return say(__t('/guia <sistema> muestra la guía · el sistema elegido se cambia con /set system <id>'), '  ', dim);
  }
  const id = v || cfg.system;
  if (!id) return say(__t('todavía no elegiste sistema: /guia list · /set system <id> · o repite rit --setup'), '  ', dim);
  const text = G.guideText(id);
  if (!text) return warn(__t('no conozco el sistema «') + id + __t('». /guia list muestra las opciones'));
  if (cfg.markdown === false) { out(text + '\n'); return; }
  const md = require('./markdown').mdStream('  ');
  md.push(text); md.end(); out('\n');
}, { usage: __t('[sistema|list]'), long: __t('Muestra la guía de instalación del sistema que elegiste en el setup, o de otro si lo indicas (/guia arch). Sin sistema elegido, lista las opciones. Las guías están en docs/es/os.') });

// /promptmode: cambia el prompt de la sesión (runit · ps1 · starship) sin reinstalar. Se aplica en el siguiente prompt.
register('promptmode', __t('cambia el prompt: runit · ps1 · starship (sin reinstalar)'), async (arg, ctx = {}) => {
  const H = require('./home');
  const modes = { runit: __t('diseño de Runit: marco con hora, estado, equipo y ruta'), ps1: __t('plantilla estilo bash'), starship: __t('tu starship') };
  const cur = (H.loadHome().conf.prompt || {}).mode || 'runit';
  let m = String(arg || '').trim();
  if (!m) {
    const r = await require('./ui').select(Object.keys(modes).map(k => ({ label: k, desc: modes[k], value: k, mark: k === cur ? '●' : '' })),
      { title: [require('./ui').acc(__t('  Prompt')), require('./ui').dim('  ● = actual')], start: Math.max(0, Object.keys(modes).indexOf(cur)), max: 6, echo: false });
    if (!r) return;
    m = r.value;
  }
  if (!modes[m]) return warn(__t('modo: runit · ps1 · starship'));
  H.homeCmd('set prompt.mode ' + m);
  say(__t('el prompt cambia en la próxima línea'));
});

// rit --doctor: diagnóstico de la instalación. rit --setup: asistente de primera vez.
register('doctor', __t('diagnóstico de la instalación con reparaciones: Node, PATH, API, autocompletado, home.json · /doctor --dry-run solo lista'), async (arg, ctx = {}) => {
  await require('./doctor').run({ q: ctx.q, dry: /--dry-run|^-n$/.test(String(arg || '').trim()) });
}, { usage: __t('[--dry-run]'), args: ['--dry-run'], long: __t('Revisa Node, el PATH, la API, el autocompletado, home.json, fastfetch y starship. Para lo que es seguro arreglar (PATH, autocompletado, home.json) ofrece una reparación: se describe, pide confirmación, deja copia de seguridad y no hace nada si ya está arreglado. Lo demás (instalar paquetes, la clave de API) se muestra como comando para que lo ejecutes tú. --dry-run solo lista lo que se repararía.') });
register('setup', __t('asistente de configuración: clave, modelo, tema, prompt y resumen'), async (arg, ctx = {}) => { await require('./setup').run(ctx); });

// /fetch: el resumen del sistema (runit, fastfetch o tu comando). «/fetch <fuente>» la elige y la guarda en home.json.
register('fetch', __t('resumen del sistema · /fetch runit|fastfetch|custom cambia la fuente'), arg => {
  const H = require('./home'), f = String(arg || '').trim();
  if (['runit', 'fastfetch', 'custom'].includes(f)) {
    const raw = H.readRaw(); raw.fetch = { ...(raw.fetch || {}), source: f }; H.writeRaw(raw);
    say(`${__t('fuente de /fetch: ')}${f}`);
  }
  require('./ui').out(require('./fetch').render().join('\n') + '\n');
});

// Panel de inicio editable (~/.rit/home.json) y módulos como comandos (/cpu, /mem, /git…).
register('home', __t('panel de inicio · init (crea home.json) · check · modules'), arg => require('./home').homeCmd(arg));
require('./modules').registerModuleCommands(register, registry, require('./home').loadHome().conf);

module.exports = { registry, register, slash, helpLines, say, ok, warn, MARK_OPTIONS };
