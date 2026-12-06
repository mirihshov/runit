'use strict';
// «rit /» y «rit -»: selector en vivo de los comandos de Runit o de los flags. Escribes para filtrar,
// ↑↓ mueven, Enter ejecuta lo elegido (en su propio proceso, como si lo hubieras escrito), esc cancela.
const { __t } = require('./i18n');
const { select, dim } = require('./ui');
const { registry } = require('./commands');
const { prefix } = require('./names');
const { spawnSync } = require('child_process');

// [flag, cómo se escribe, descripción, pide texto]
const FLAGS = [
  ['-c', '-c "…"', __t('fuerza modo comando'), true],
  ['-a', '-a "…"', __t('fuerza modo pregunta (charla)'), true],
  ['-x', '-x "…"', __t('agente: investiga con comandos de solo lectura'), true],
  ['-y', '-y "…"', __t('aceptar todo (lo peligroso sigue pidiendo "si")'), true],
  ['-r', '-r "…"', __t('solo lectura en esta llamada'), true],
  ['-t', '-t "…"', __t('incluye lo que hay en la terminal'), true],
  ['-n', '-n "…"', __t('empieza sin contexto previo'), true],
  ['-q', '-q "…"', __t('deja la tarea en la cola'), true],
  ['--shell', '--shell', __t('abre la terminal de Runit'), false],
  ['--ia', '--ia', __t('abre una sesión de IA'), false],
  ['-h', '-h', __t('panel completo de ayuda'), false],
];

// ¿Lo que escribió el usuario tras «rit» pide el selector? (un solo token, sin nombre exacto de comando)
const isPickerToken = t => {
  const P = prefix();
  if (t === P || t === '-') return true;
  if (t.startsWith(P)) { const n = t.slice(P.length); return /^[A-Za-z-]*$/.test(n) && !registry.has(n); }   // «/set» exacto se ejecuta directo
  return /^-[A-Za-z]+$/.test(t) && t !== '-h';
};

function run(script, args) {
  spawnSync(process.execPath, [script, ...args], { stdio: 'inherit' });
}

async function picker(token, qOnce, script) {
  const P = prefix();
  const typed = token.startsWith(P) ? token.slice(P.length) : token.replace(/^-+/, '');
  if (token.startsWith(P)) {
    const items = [...registry.values()].filter(c => !c.alias)
      .sort((a, b) => a.name.localeCompare(b.name))
      .map(c => ({ label: P + c.name, desc: c.desc, value: c.name, complete: c.name }));
    const r = await select(items, { title: [dim('  ' + __t('comandos de Runit'))], filter: true, byLabel: true, initial: typed, max: 12 });
    if (!r) return;
    return run(script, [P + r.value]);
  }
  const items = FLAGS.map(([f, label, desc, needs]) => ({ label, desc, value: [f, needs] }));
  const r = await select(items, { title: [dim('  ' + __t('flags de Runit'))], filter: true, initial: typed, max: 12 });
  if (!r) return;
  const [flag, needs] = r.value;
  if (!needs) return run(script, [flag]);
  const text = (await qOnce(dim(`${__t('texto para ')}${flag}: `))).trim();
  if (text) run(script, [flag, text]);
}

module.exports = { picker, isPickerToken, FLAGS };
