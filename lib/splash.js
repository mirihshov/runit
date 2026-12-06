'use strict';
const { __t } = require('./i18n');
// Pantalla de carga de Runit: el logo (glifo + RUNIT, con su degradado) aparece con un barrido de izquierda a derecha,
// se escribe el lema y una barra sombreada (█▓▒░) llena hasta completar splashSecs. Cualquier tecla la salta.
const { cfg } = require('./config');
const { out, dim, shade, progress, sleep, cols, vlen, clip } = require('./ui');
const L = require('./logo');

async function splash() {
  const rows = process.stdout.rows || 24;
  const name = L.pick(cols() - 4, { full: true, stack: true, rows: rows - 6, icon: true });
  if (!process.stdout.isTTY || !process.stdin.isTTY || !cfg.splash || !name) return;
  let skip = false; const onKey = () => { skip = true; };
  process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.on('data', onKey);
  out('\x1b[?1049h\x1b[?25l');                                             // pantalla alterna, sin cursor
  const wait = ms => skip ? Promise.resolve() : sleep(ms);
  const center = s => ' '.repeat(Math.max(0, Math.floor((cols() - vlen(s)) / 2))) + s;
  const W = L.size(name).w, tag = '';                                          // sin lema: solo el logo y la carga
  const draw = (upto, t, load) => {
    const lines = [...L.render(name, upto).map(l => l || ' '), '', t ? dim(t) : '', '', load];
    // el logo se centra como bloque (todas sus filas con el mismo margen) para no deformar el dibujo
    const margin = ' '.repeat(Math.max(0, Math.floor((cols() - W) / 2))), n = L.size(name).h;
    const body = lines.map((l, i) => i < n ? margin + l : center(l));
    out('\x1b[H\x1b[2J' + '\n'.repeat(Math.max(0, Math.floor((rows - body.length) / 2))) + body.join('\n'));
  };
  const t0 = Date.now(), total = Math.max(2, cfg.splashSecs || 5) * 1000;
  try {
    const steps = 20;
    for (let i = 0; i <= steps && !skip; i++) { draw(Math.ceil(W * i / steps), '', ''); await wait(45); }   // barrido
    await wait(250);
    for (let i = 1; i <= tag.length && !skip; i++) { draw(W, tag.slice(0, i), ''); await wait(35); }        // lema
    const N = 28, step = Math.max(40, (total - (Date.now() - t0)) / N);                                      // barra hasta completar la duración
    for (let i = 0; i <= N && !skip; i++) { draw(W, tag, progress(i, N)); await wait(step); }
  } finally {
    out('\x1b[?25h\x1b[?1049l');
    process.stdin.removeListener('data', onKey); process.stdin.pause(); process.stdin.setRawMode(false);
  }
}

module.exports = { splash };
