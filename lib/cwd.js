'use strict';
const os = require('os');
// process.cwd() lanza ENOENT (uv_cwd) cuando la carpeta actual fue borrada, y eso rompía cada comando.
// safeCwd() devuelve el directorio actual o, si ya no existe, la carpeta personal (y se cambia a ella).
function safeCwd() {
  try { return process.cwd(); }
  catch { const home = os.homedir(); try { process.chdir(home); } catch {} return home; }
}
// Devuelve true si la carpeta actual ya no existe (y se ha cambiado a la personal).
function ensureCwd() {
  try { process.cwd(); return false; }
  catch { try { process.chdir(os.homedir()); } catch {} return true; }
}
module.exports = { safeCwd, ensureCwd };
