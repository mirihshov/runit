'use strict';
// Catálogo de comandos de Runit para la IA: todos, en cada petición (no solo los que coinciden con la pregunta).
// Incluye los comandos de la sesión (con su uso y descripción) y los flags de la línea de comandos.
// Se desactiva con /set catalog off (cuesta unos tokens por petición).
const { cfg } = require('./config');
const { prefix, NAME } = require('./names');

// Flags de «rit» desde la shell. Cualquier comando de la sesión también vale como «rit --<nombre>».
const FLAGS = [
  ['-c "…"', 'fuerza modo comando'],
  ['-a "…"', 'fuerza modo pregunta (charla)'],
  ['-x "…"', 'agente: investiga con comandos de solo lectura'],
  ['-y "…"', 'acepta todo (lo peligroso sigue pidiendo confirmación)'],
  ['-r "…"', 'solo lectura en esta llamada'],
  ['-t "…"', 'incluye lo que hay en la terminal'],
  ['-n "…"', 'empieza sin contexto previo'],
  ['-q "…"', 'deja la tarea en la cola'],
  ['-m <modelo>', 'usa ese modelo en esta llamada'],
  ['--shell', 'abre la terminal de Runit'],
  ['--ia', 'abre una sesión de IA'],
  ['--no-splash', 'omite la pantalla de carga'],
  ['--no-term', 'no usa la terminal aunque esté activa'],
  ['--fix', 'lee la terminal y arregla el último error'],
];

function text() {
  require('./commands');                         // asegura que los comandos estén registrados
  const { registry } = require('./commands');
  const P = prefix();
  const cmds = [...registry.values()].filter(c => !c.alias)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(c => `${P}${c.name}${c.usage ? ' ' + c.usage : ''} — ${c.desc}`);
  return [
    `COMANDOS DE ${NAME.toUpperCase()} (los conoces todos; si el usuario pide uno, puedes sugerirlo o explicarlo tal cual):`,
    `Dentro de la sesión (prefijo "${P}"):`, ...cmds,
    'Desde la shell: ' + NAME + ' "pregunta o comando", y los flags:',
    ...FLAGS.map(([f, d]) => `  ${f} — ${d}`),
    `  ${NAME} --<comando> — cualquier comando de la lista anterior, p. ej. ${NAME} --set maxTokens 4096`,
  ].join('\n');
}

module.exports = { text, FLAGS };
