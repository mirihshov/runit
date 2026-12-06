'use strict';
// Control de la ventana de la terminal.
const { out, sleep } = require('./ui');

const parse = s => { const m = String(s).match(/^(\d+)\s*[x×]\s*(\d+)$/i); return m ? [+m[1], +m[2]] : null; };

// Pide a la terminal el tamaño "COLSxFILAS" (xterm, gnome-terminal, konsole...; kitty y otras lo ignoran).
async function resize(size) {
  const d = parse(size);
  if (!d || !process.stdout.isTTY) return;
  out(`\x1b[8;${d[1]};${d[0]}t`);
  await sleep(250);
}

// Borra pantalla y scrollback.
const clearAll = () => process.stdout.isTTY && out('\x1b[2J\x1b[3J\x1b[H');

module.exports = { resize, clearAll, parse };
