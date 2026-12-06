'use strict';
// Autocompletado en vivo bajo el prompt: mientras escribes /comando aparece la lista de coincidencias con su
// descripción; si solo queda una, su uso y su descripción completa (la vista previa). Y tras «/comando », los
// ajustes o argumentos que acepta. No cambia nada: Tab, las flechas y Enter siguen igual.
// Se dibuja con movimientos relativos del cursor (no guarda posiciones absolutas), así que sobrevive a los scroll.
const { __t } = require('./i18n');
const S = require('./state');
const { cols, dim, acc, accb, bold, clip, wrapText, box, padA, vlen } = require('./ui');
const { registry } = require('./commands');
const { cfg } = require('./config');
const { prefix } = require('./names');

const MAX = 6;
let drawn = 0, col = 0;          // líneas dibujadas bajo el prompt y columna del cursor en el prompt

// Lista de líneas para la línea actual del prompt: una caja con el mismo diseño de los menús (marco redondeado,
// título en el borde, sombra ░). Lo resaltado (❯, acento) es lo que Tab completa.
function lines(line) {
  const P = prefix();
  if (!line.startsWith(P)) return [];
  const w = Math.min(Math.max(34, cols() - 2), 72), iw = w - 6;
  const sp = line.indexOf(' ');
  const uniq = [...registry.values()].filter(c => !c.alias);
  if (sp < 0) {                                                  // nombre del comando
    const name = line.slice(P.length).toLowerCase();
    const m = uniq.filter(c => c.name.startsWith(name)).sort((a, b) => a.name.localeCompare(b.name));
    if (!m.length) return [];
    if (m.length === 1) {                                        // vista previa: uso + descripción completa
      const c = m[0], body = [accb(`${P}${c.name}`) + (c.usage ? '  ' + dim(c.usage) : '')];
      body.push('');
      for (const l of wrapText(String(c.long || c.desc || ''), iw).slice(0, 3)) body.push(dim(l));
      return box(body, { title: acc(__t('vista previa')), foot: dim(__t('Tab completa · enter ejecuta')), w, shadow: true });
    }
    const shown = m.slice(0, MAX), lw = Math.max(...shown.map(c => vlen(P + c.name)));
    const body = shown.map((c, i) => {
      const lab = padA((i === 0 ? accb : acc)(P + c.name), lw);
      return (i === 0 ? acc('❯ ') : '  ') + lab + '  ' + dim(clip(String(c.desc || ''), Math.max(8, iw - lw - 4)));
    });
    if (m.length > MAX) body.push(dim(`  … +${m.length - MAX} ${__t('más')}`));
    return box(body, { title: acc(__t('comandos')) + dim(`  ${m.length}`), foot: dim(__t('Tab completa lo resaltado')), w, shadow: true });
  }
  // argumentos de un comando: /set ret…
  const c = registry.get(line.slice(P.length, sp));
  const tok = line.slice(sp + 1).split(/\s+/).pop();
  if (!c || !c.args?.length || /\s$/.test(line)) return [];
  const m = c.args.filter(a => a.startsWith(tok));
  if (!m.length || (m.length === 1 && m[0] === tok)) return [];
  const body = [];
  if (c.usage) body.push(dim(clip(`${P}${c.name} ${c.usage}`, iw)));
  const rowsOf = [];
  let cur = '';
  for (const a of m) { if (vlen(cur) + a.length + 2 > iw) { rowsOf.push(cur); cur = ''; } cur += (cur ? '  ' : '') + (a === m[0] ? accb(a) : acc(a)); }
  if (cur) rowsOf.push(cur);
  return box([...body, '', ...rowsOf], { title: acc(`${P}${c.name} ${__t('ajustes')}`), foot: dim(__t('Tab completa lo resaltado')), w, shadow: true });
}

// Borra lo dibujado: baja a la línea siguiente, borra hasta el final y vuelve al prompt.
function clear() {
  if (!drawn) return;
  // Baja a la línea siguiente al prompt, borra todo lo de abajo y sube UNA línea: vuelve al prompt.
  process.stdout.write(`\x1b[E\x1b[0J\x1b[1F\x1b[${col + 1}G`);
  drawn = 0;
}

function draw(rl) {
  clear();                                                        // siempre borra lo anterior antes de dibujar: evita dibujos apilados
  if (!cfg.hints || !S.promptActive || !process.stdout.isTTY) return;
  const ls = lines(rl.line || '');
  if (!ls.length) return;
  const pos = rl.getCursorPos();
  if (ls.length + 2 > (process.stdout.rows || 24)) return;     // no hay sitio: mejor no dibujar
  col = pos.cols;
  process.stdout.write('\n' + ls.map(l => '\x1b[2K' + l).join('\n'));
  process.stdout.write(`\x1b[${ls.length}A\x1b[${col + 1}G`);
  drawn = ls.length;
}

// Se engancha a la entrada: antes de cada tecla borra lo dibujado (readline lo recoloca), y después lo vuelve a dibujar.
// Teclas rápidas: solo se dibuja una vez, tras la última tecla (si no, los dibujos se pisan).
let pending = null;
function attach(rl) {
  process.stdin.prependListener('keypress', () => clear());
  process.stdin.on('keypress', () => {
    if (pending) clearImmediate(pending);
    pending = setImmediate(() => { pending = null; draw(rl); });
  });
}

module.exports = { attach, lines, clear };
