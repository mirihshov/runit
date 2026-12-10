'use strict';
// Guías de instalación por sistema operativo. Cada sistema tiene su archivo en docs/es/os/<id>.md;
// Runit lo muestra con su renderizador de Markdown (/guia, rit --guia). La elección se guarda en `system`.
const fs = require('fs'), path = require('path');

const DIR = path.join(__dirname, '..', 'docs', 'es', 'os');

// id → nombre visible, en el orden del setup.
// icon: glifo de Nerd Font del logo del sistema (se ve solo con una Nerd Font en la terminal).
const OSES = [
  { id: 'arch', label: 'Arch Linux', icon: '\uf303' },
  { id: 'debian', label: 'Debian', icon: '\uf306' },
  { id: 'ubuntu', label: 'Ubuntu', icon: '\uf31b' },
  { id: 'void', label: 'Void Linux', icon: '\uf32e' },
  { id: 'windows', label: 'Windows (WSL)', icon: '\uf17a' },
  { id: 'macos', label: 'macOS', icon: '\uf179' },
];
const IDS = OSES.map(o => o.id);

const label = id => (OSES.find(o => o.id === id) || {}).label || id;
const isOs = id => IDS.includes(String(id || '').trim().toLowerCase());
// Texto de la guía del sistema, o null si no existe.
function guideText(id) {
  if (!isOs(id)) return null;
  try { return fs.readFileSync(path.join(DIR, String(id).toLowerCase() + '.md'), 'utf8'); }
  catch { return null; }
}

const icon = id => (OSES.find(o => o.id === id) || {}).icon || '';

module.exports = { OSES, IDS, label, icon, isOs, guideText, DIR };
