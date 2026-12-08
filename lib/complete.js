'use strict';
const { safeCwd } = require('./cwd');
const { __t } = require('./i18n');
// Autocompletado con Tab: /comandos → rutas → ejecutables → IA (si no hay coincidencias locales).
const fs = require('fs'), os = require('os'), path = require('path');
const { ready } = require('./config');
const S = require('./state');
const { raw } = require('./api');
const { expand } = require('./ui');
const { registry } = require('./commands');

let BINS;
const bins = () => BINS ||= [...new Set(String(process.env.PATH || '').split(path.delimiter)
  .flatMap(d => { try { return fs.readdirSync(d); } catch { return []; } }))].sort();

function paths(tok) {
  const t = expand(tok), endsSlash = t.endsWith('/');
  const dir = endsSlash ? t : path.dirname(t), base = endsSlash ? '' : path.basename(t);
  let names; try { names = fs.readdirSync(dir || '.', { withFileTypes: true }); } catch { return []; }
  const prefix = tok.includes('/') ? tok.slice(0, tok.lastIndexOf('/') + 1) : '';
  return names.filter(d => d.name.startsWith(base) && (base.startsWith('.') || !d.name.startsWith('.')))
    .map(d => prefix + d.name + (d.isDirectory() ? '/' : '')).sort();
}

// Sugerencia de la IA: devuelve el texto completo ya completado (o '').
async function suggest(line) {
  const ac = new AbortController(), t = setTimeout(() => ac.abort(), 7000);
  try {
    const system = `Autocompleta lo que el usuario está escribiendo en una terminal (${os.platform()}, ${process.env.SHELL || 'sh'}${__t(", carpeta ")}${safeCwd()}). ` +
      'Devuelve SOLO el texto completo ya completado, en una línea, sin comillas, sin markdown ni explicación. Debe empezar exactamente con el texto del usuario.';
    const r = await raw({ system, messages: [{ role: 'user', content: line }], stream: false, maxTokens: 80, signal: ac.signal });
    const s = r.text.split('\n')[0].replace(/^`+|`+$/g, '').trimEnd();
    return s.startsWith(line.trimEnd()) && s.length > line.trimEnd().length ? s : '';
  } finally { clearTimeout(t); }
}

function completer(line, cb) {
  const none = () => cb(null, [[], line]);
  const tok = line.split(/\s+/).pop(), first = !/\s/.test(line.trimStart());

  const P = require('./names').prefix();
  if (line.startsWith(P)) {                          // comandos internos y sus argumentos
    if (first) { const m = [...registry.values()].filter(c => !c.alias).map(c => P + c.name).filter(n => n.startsWith(line)).sort(); return cb(null, [m.slice(0, 1), line]); }   // Tab pone el primero (el resaltado en la lista en vivo)
    const c = registry.get(line.split(' ')[0].slice(P.length));
    return cb(null, [(c?.args || []).filter(a => a.startsWith(tok)), tok]);
  }

  const shellish = S.shell || line.startsWith('!');
  const bang = tok.startsWith('!') ? '!' : '', t = tok.slice(bang.length);
  if (/[\/~]/.test(t) || t.startsWith('.') || (shellish && !first)) {      // rutas
    const h = paths(t); if (h.length) return cb(null, [h.map(x => bang + x), tok]);
  }
  if (shellish && first && t) {                                            // ejecutables
    const h = bins().filter(b => b.startsWith(t)).slice(0, 60);
    if (h.length) return cb(null, [h.map(x => bang + x), tok]);
  }
  if (line.trim().length < 3 || !ready()) return none();                     // IA
  suggest(line).then(s => cb(null, s ? [[s], line] : [[], line]), none);
}

module.exports = { completer, suggest };
