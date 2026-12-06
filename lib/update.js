'use strict';
// Comprobación de versión: compara la instalada con la publicada en npm. Sin red o sin npm, lo dice y no falla.
const { execFileSync } = require('child_process');
const VERSION = require('../package.json').version;
const { NAME } = require('./names');

const parts = v => String(v).replace(/^v/, '').split('-')[0].split('.').map(n => parseInt(n, 10) || 0);
const newer = (a, b) => { const x = parts(a), y = parts(b); for (let i = 0; i < 3; i++) { if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0); } return false; };

// Devuelve { current, latest, state: 'al-dia' | 'nueva' | 'sin-datos', detail }
function check() {
  let latest = null;
  try { latest = execFileSync('npm', ['view', require('../package.json').name, 'version'], { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] }).trim(); }
  catch (e) { return { current: VERSION, latest: null, state: 'sin-datos', detail: e.code === 'ENOENT' ? 'npm no está instalado' : 'no se pudo consultar npm (¿sin red?)' }; }
  if (!latest) return { current: VERSION, latest: null, state: 'sin-datos', detail: 'npm no devolvió versión' };
  return newer(latest, VERSION)
    ? { current: VERSION, latest, state: 'nueva', detail: `npm i -g ${require('../package.json').name}` }
    : { current: VERSION, latest, state: 'al-dia', detail: '' };
}

module.exports = { check, VERSION, NAME, newer };
