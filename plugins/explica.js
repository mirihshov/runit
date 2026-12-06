'use strict';
const { __t } = require('../lib/i18n');
// Ejemplo de plugin: /explica <comando>  → la IA explica el comando sin ejecutarlo.
// Cada plugin exporta { name, desc, usage?, args?, run(arg, ctx) } (o un array de ellos).
// ctx = { q, cfg, S, save, key, ask, ui }
module.exports = {
  name: 'explica',
  desc: __t('explica un comando sin ejecutarlo'),
  long: __t('La IA explica qué hace el comando, sin ejecutarlo ni proponer otros.'),
  usage: __t('<comando>'),
  async run(arg, { ask, S, ui }) {
    if (!arg) return ui.out(ui.dim(__t('  uso: /explica <comando>\n')));
    S.mode = 'chat';                                   // solo charla: no propone comandos
    try { await ask(`Explica brevemente qué hace este comando, sin ejecutarlo: ${arg}`); }
    finally { S.mode = null; }
  },
};
