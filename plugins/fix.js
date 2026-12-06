'use strict';
const { __t } = require('../lib/i18n');
// /fix [pista] → lee la terminal, explica el último error y propone el arreglo (con vista previa).
module.exports = {
  name: 'fix',
  desc: __t('lee la terminal, explica el último error y propone el arreglo'),
  usage: '[pista]',
  long: __t('Lee las últimas líneas de la terminal (tmux, kitty, wezterm o rit --rec), localiza el último error, explica la causa y propone comandos con vista previa. Una pista opcional ayuda: /fix el puerto'),
  async run(arg, { ask, run, S, ui }) {
    S.mode = 'auto'; S.termForce = 'on';
    try {
      const t = await ask('Mira el contenido de la terminal: localiza el último error o fallo, explica la causa en 1–2 frases y propón el arreglo.' + (arg ? ` Pista del usuario: ${arg}` : ''));
      if (t) await run(t);
    } finally { S.mode = null; S.termForce = null; }
  },
};
