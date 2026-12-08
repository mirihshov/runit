'use strict';
const { safeCwd } = require('./cwd');
const { __t } = require('./i18n');
// Aislamiento REAL con bubblewrap (bwrap) para el modo solo lectura: además del filtro de Runit, el comando corre en un espacio donde
// TODO el sistema de archivos es de solo lectura (aunque algo se colara por el filtro, el kernel impide escribir). Solo /tmp es un tmpfs
// efímero que desaparece al terminar. La red y los procesos se ven normal (ss, ps… muestran lo real).
//   sandbox: auto   (por defecto) en solo lectura usa bwrap si está instalado y funciona; si no, solo el filtro de Runit (avisa una vez)
//            strict en solo lectura exige bwrap: si no está o no funciona, NO se ejecuta nada
//            off    nunca usa bwrap
// Comprueba tu sistema con /sandbox test (intenta escribir dentro del aislamiento y debe fallar).
const { spawnSync } = require('child_process');
const { cfg } = require('./config');
const Pol = require('./policy');

let PROBE = null;
function probe() {
  if (PROBE) return PROBE;
  const w = spawnSync('sh', ['-c', 'command -v bwrap'], { encoding: 'utf8' });
  if (w.status !== 0) return PROBE = { ok: false, why: __t('bwrap (bubblewrap) no está instalado') };
  const r = spawnSync('bwrap', ['--ro-bind', '/', '/', '--dev', '/dev', 'true'], { encoding: 'utf8', timeout: 4000 });
  return PROBE = r.status === 0 ? { ok: true } : { ok: false, why: __t('bwrap está instalado pero no puede crear el espacio aislado') + ((r.stderr || '').trim() ? ` (${(r.stderr || '').trim().split('\n')[0]})` : '') };
}
const reset = () => { PROBE = null; };
const mode = () => ['auto', 'strict', 'off'].includes(cfg.sandbox) ? cfg.sandbox : 'auto';

let WARNED = false;
// Plan para ejecutar un comando ahora: { wrap: bool, block?: motivo, warn?: aviso }
function plan() {
  if (!Pol.readOnly() || mode() === 'off') return { wrap: false };
  const p = probe();
  if (p.ok) return { wrap: true };
  if (mode() === 'strict') return { wrap: false, block: `${__t("sandbox estricto: ")}${p.why}` };
  if (!WARNED) { WARNED = true; return { wrap: false, warn: `${p.why}${__t(": en solo lectura se aplica solo el filtro de Runit (instala bubblewrap para aislarlo de verdad)")}` }; }
  return { wrap: false };
}
// Prefijo del comando: ['bwrap', ...args]; rw = carpetas escribibles imprescindibles para Runit (su carpeta temporal).
function prefix(rw = []) {
  const a = ['--ro-bind', '/', '/', '--dev', '/dev', '--tmpfs', '/tmp'];
  for (const d of rw) a.push('--bind', d, d);
  a.push('--chdir', safeCwd(), '--die-with-parent', '--new-session');
  return ['bwrap', ...a];
}
// Verifica de verdad: dentro del aislamiento escribir en la carpeta actual y en $HOME tiene que fallar.
function selfTest() {
  const p = probe();
  if (!p.ok) return { ok: false, why: p.why };
  const t = `.rit-sandbox-${process.pid}`, args = prefix().slice(1);
  const w = spawnSync('bwrap', [...args, 'sh', '-c', `touch "${t}" 2>/dev/null && echo ESCRIBIO || echo BLOQUEADO; touch "$HOME/${t}" 2>/dev/null && echo ESCRIBIO || echo BLOQUEADO`], { encoding: 'utf8', timeout: 5000 });
  try { require('fs').rmSync(t, { force: true }); require('fs').rmSync(require('path').join(require('os').homedir(), t), { force: true }); } catch {}
  const out = (w.stdout || '').trim().split('\n');
  return out.length === 2 && out.every(x => x === 'BLOQUEADO') ? { ok: true } : { ok: false, why: __t('dentro del aislamiento se pudo escribir: ') + (w.stdout || w.stderr || '').trim().replace(/\n/g, ' · ') };
}
module.exports = { probe, reset, mode, plan, prefix, selfTest };
