'use strict';
// Temas del panel de inicio, como los de Fastfetch. Un tema fija el marco, la sombra, el estilo de los títulos de
// sección, el separador de los datos y los colores de cada parte. Todo vive en home.json: los incluidos se escriben
// con «rit --home init» (clave "themes"), los propios se añaden ahí, y los ajustes sueltos van en "style".
//   colors: { accent, key, value, title, border, dim } → #rrggbb, «none» (sin color) o se omite (color del tema).
const { normHex, colorFn, FRAME_ROUND, edge, dim, bold, accb, acc, shade } = require('./ui');

const FRAMES = {
  round:  FRAME_ROUND,
  square: { tl: '┌', tr: '┐', bl: '└', br: '┘', h: '─', v: '│' },
  double: { tl: '╔', tr: '╗', bl: '╚', br: '╝', h: '═', v: '║' },
  heavy:  { tl: '┏', tr: '┓', bl: '┗', br: '┛', h: '━', v: '┃' },
  ascii:  { tl: '+', tr: '+', bl: '+', br: '+', h: '-', v: '|' },
  none:   { none: true },
};
const SECTION_STYLES = ['shade', 'rule', 'bold', 'plain'];
const ROLES = ['accent', 'key', 'value', 'title', 'border', 'dim'];

const PRESETS = {
  default: { desc: 'marco redondeado, sombra y títulos ▓▒░',           frame: 'round',  shadow: true,  sectionStyle: 'shade', separator: '  ', bullet: '', colors: {} },
  square:  { desc: 'marco cuadrado, títulos con línea',                frame: 'square', shadow: false, sectionStyle: 'rule',  separator: '  ', bullet: '', colors: {} },
  double:  { desc: 'marco doble, títulos en negrita',                  frame: 'double', shadow: false, sectionStyle: 'bold',  separator: '  ', bullet: '', colors: {} },
  heavy:   { desc: 'marco grueso con sombra',                          frame: 'heavy',  shadow: true,  sectionStyle: 'shade', separator: '  ', bullet: '', colors: {} },
  neon:    { desc: 'rosa y cian sobre marco doble',                    frame: 'double', shadow: true,  sectionStyle: 'bold',  separator: ' ▸ ', bullet: '', colors: { key: '#ff4fd8', title: '#ff4fd8', value: '#7dffea', border: '#7dffea', dim: '#8a7fa8' } },
  autumn:  { desc: 'tonos otoñales, como la aldea',                    frame: 'round',  shadow: true,  sectionStyle: 'shade', separator: '  ', bullet: '✦', colors: { key: '#d97706', title: '#b45309', value: '#fde68a', border: '#92400e' } },
  minimal: { desc: 'sin marco, datos limpios',                         frame: 'none',   shadow: false, sectionStyle: 'bold',  separator: ' ',  bullet: '·', colors: {} },
  ascii:   { desc: 'solo caracteres ASCII, sin color (terminales viejas)', frame: 'ascii', shadow: false, sectionStyle: 'plain', separator: ' ', bullet: '>', colors: { accent: 'none', key: 'none', value: 'none', title: 'none', border: 'none', dim: 'none' } },
  mono:    { desc: 'sin color, marco redondeado',                      frame: 'round',  shadow: false, sectionStyle: 'plain', separator: '  ', bullet: '', colors: { accent: 'none', key: 'none', value: 'none', title: 'none', border: 'none', dim: 'none' } },
};

// Temas: los incluidos (PRESETS) más los de home.json → "themes". Uno de home.json con el mismo nombre
// que un incluido lo sobrescribe, y solo cambia las claves que pongas.
function allThemes(conf) {
  const mine = conf?.themes && typeof conf.themes === 'object' ? conf.themes : {};
  const out = {};
  for (const n of new Set([...Object.keys(PRESETS), ...Object.keys(mine)])) {
    const base = PRESETS[n] || {}, own = mine[n] && typeof mine[n] === 'object' ? mine[n] : {};
    out[n] = { ...PRESETS.default, ...base, ...own, colors: { ...(base.colors || {}), ...(own.colors || {}) } };
  }
  return out;
}
function themeNames(conf) { return Object.keys(allThemes(conf)); }
function known(name, conf) { return !!allThemes(conf)[name]; }

// Tema efectivo = tema (incluido o de home.json) + ajustes sueltos → style. Valores inválidos se corrigen.
function effective(conf) {
  const all = allThemes(conf);
  const name = all[conf?.theme] ? conf.theme : 'default';
  const base = all[name];
  const st = conf?.style && typeof conf.style === 'object' ? conf.style : {};
  const th = { ...base, ...st, colors: { ...(base.colors || {}), ...(st.colors || {}) }, name };
  if (!FRAMES[th.frame]) th.frame = base.frame;
  if (!SECTION_STYLES.includes(th.sectionStyle)) th.sectionStyle = base.sectionStyle;
  th.shadow = th.shadow !== false && th.frame !== 'none';
  th.separator = typeof th.separator === 'string' ? th.separator : '  ';
  th.bullet = typeof th.bullet === 'string' ? th.bullet : '';
  return th;
}

// Pintores por rol: cada uno es una función texto → texto con color. Sin color configurado, usa el de la app.
function paint(th) {
  const plain = s => s;
  const pick = (role, dflt) => {
    const v = th.colors?.[role];
    if (v === 'none') return plain;
    const f = normHex(v) ? colorFn(v) : null;
    return f || dflt;
  };
  return {
    accent: th.colors?.accent === 'none' ? plain : acc,     // el acento lo cambia solo /accent; un tema solo puede quitarlo (none)
    key:    pick('key', acc),
    value:  pick('value', plain),
    title:  pick('title', accb),
    border: pick('border', edge),
    dim:    pick('dim', dim),
    bold,
  };
}

module.exports = { FRAMES, SECTION_STYLES, ROLES, PRESETS, allThemes, themeNames, known, effective, paint, shade };
