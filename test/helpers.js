'use strict';
// Cada archivo de prueba corre en su propio proceso y con un HOME temporal: la configuración se lee al cargar.
const fs = require('fs'), os = require('os'), path = require('path');
function isolateHome() {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'runit-test-'));
  process.env.HOME = home;
  fs.mkdirSync(path.join(home, '.rit'), { recursive: true });
  fs.writeFileSync(path.join(home, '.rit', 'config.json'), JSON.stringify({ splash: false }));
  return home;
}
const ROOT = path.resolve(__dirname, '..');
const lib = name => require(path.join(ROOT, 'lib', name));
module.exports = { isolateHome, lib, ROOT };
