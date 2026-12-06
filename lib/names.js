'use strict';
// Nombre del comando y prefijo de los comandos internos, ambos configurables.
//  - NAME: el nombre del comando («rit»; fijo).
//  - prefix(): el símbolo que abre un comando interno (cfg.prefix, por defecto «/»). Ej.: :set, !help no (! es shell).
const NAME = 'rit';                                   // el comando se llama siempre «rit»
const PREFIX_OK = /^[^\w\s!?\-~$#`"'()&|<>\\]$/;     // un símbolo: no letras, números, espacios ni los que ya usa Runit
function prefix() {
  try { const p = require('./config').cfg.prefix; return PREFIX_OK.test(p) ? p : '/'; } catch { return '/'; }
}
module.exports = { NAME, prefix, PREFIX_OK };
