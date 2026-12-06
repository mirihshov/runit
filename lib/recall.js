'use strict';
// Cada "rit ..." es un proceso nuevo: guarda un contexto corto en ~/.rit/last.json
// para que "rit y ahora bórralo" tenga sentido. Caduca (recallMins) y se salta con -n.
const fs = require('fs');
const { cfg, P } = require('./config');
const S = require('./state');

function load() {
  if (!cfg.recall) return 0;
  try {
    const j = JSON.parse(fs.readFileSync(P.last, 'utf8'));
    if (Date.now() - j.t > (cfg.recallMins || 15) * 60000) return 0;
    S.history = j.history || []; S.execNote = j.execNote || '';
    return Math.floor(S.history.length / 2);
  } catch { return 0; }
}
function save() {
  if (!cfg.recall) return;
  try { fs.writeFileSync(P.last, JSON.stringify({ t: Date.now(), history: S.history, execNote: S.execNote }), { mode: 0o600 }); } catch {}
}
const forget = () => { try { fs.unlinkSync(P.last); } catch {} };

module.exports = { load, save, forget };
