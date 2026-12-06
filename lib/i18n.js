'use strict';
// Idioma de la interfaz: es (por defecto) | en | eo. Se elige con /lang, --lang, el ajuste `lang` o la variable RIT_LANG.
// El código escribe sus textos en español y los envuelve en __t(): se busca la traducción correspondiente en lang/<idioma>.js.
// Lo que no esté traducido se queda en español, nunca falla. Los textos que van a la IA (prompts, notas del sistema) no se traducen:
// la IA recibe además una instrucción de idioma (ver promptNote).
const { cfg } = require('./config');

const norm = v => {
  const s = String(v || '').trim().toLowerCase();
  if (/^(eo|epo|esperanto)$/.test(s)) return 'eo';
  if (/^(en|eng|english)$/.test(s)) return 'en';
  return 'es';
};
const lang = () => norm(process.env.RIT_LANG || cfg.lang || 'es');
let EN = null, EO = null;
function __t(s) {
  const L = lang();
  if (L === 'es') return s;
  const dict = L === 'en' ? (EN ||= require('./lang/en')) : (EO ||= require('./lang/eo'));
  const v = dict[s];
  return v === undefined ? s : v;
}
// Instrucción de idioma para la IA.
const promptNote = () => lang() === 'en'
  ? 'LANGUAGE: always reply in English, even if the user writes in Spanish (commands, code and file names stay as they are).'
  : lang() === 'eo'
    ? 'LINGVO: ĉiam respondu en Esperanto, eĉ se la uzanto skribas en alia lingvo (komandoj, kodo kaj dosiernomoj restu senŝanĝaj).'
    : 'IDIOMA: responde en español salvo que el usuario escriba en otro idioma.';
module.exports = { __t, lang, norm, promptNote, LANGS: { es: 'Español', en: 'English', eo: 'Esperanto' } };
