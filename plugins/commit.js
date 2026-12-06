'use strict';
const { __t } = require('../lib/i18n');
// /commit → mensaje de commit a partir de los cambios en staging (no ejecuta nada).
const { spawnSync } = require('child_process');
module.exports = {
  name: 'commit',
  desc: __t('propone un mensaje de commit para lo que hay en staging'),
  long: __t('Lee git diff --staged (recortado, con claves ocultas) y escribe un mensaje de commit. No hace el commit: lo copias tú.'),
  async run(arg, { ask, S, ui, term }) {
    const r = spawnSync('git', ['diff', '--staged', '--no-color'], { encoding: 'utf8', maxBuffer: 8e6 });
    if (r.error || r.status !== 0) return ui.out(ui.dim(__t('  esto no es un repositorio git\n')));
    if (!r.stdout.trim()) return ui.out(ui.dim(__t('  no hay cambios en staging (git add …)\n')));
    S.mode = 'chat'; S.termForce = 'off';
    try {
      await ask('Escribe un mensaje de commit para este diff: asunto de máx. 72 caracteres en imperativo, y si hace falta una línea en blanco y 2–4 viñetas. Solo el mensaje, en un bloque ```text.' +
        (arg ? ` Contexto: ${arg}` : '') + '\n\n' + term.redact(r.stdout.slice(0, 8000)));
    } finally { S.mode = null; S.termForce = null; }
  },
};
