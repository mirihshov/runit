'use strict';
const { __t } = require('./i18n');
// rit --doctor: revisa la instalación y dice qué falla y cómo arreglarlo. No cambia nada.
const { execFileSync, execSync } = require('child_process');
const { NAME } = require('./names');
const { cfg, ready } = require('./config');
const { out, bold, dim, acc } = require('./ui');
const sc = require('./shellcomp');
const { loadHome } = require('./home');
const T = require('./themes');

// Versión de un programa: texto si responde, '' si existe pero falla, null si no está instalado.
function version(bin, args = ['--version']) {
  try { return execFileSync(bin, args, { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')[0]; }
  catch (e) { return e.code === 'ENOENT' ? null : ''; }
}
const onPath = bin => { try { return execSync(`command -v ${bin}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

// Cada revisión: level = ok | warn | err, con el detalle y la acción sugerida.
function checks() {
  const r = [];
  const add = (level, label, detail, fix = '') => r.push({ level, label, detail, fix });
  const { conf, error } = loadHome();
  const major = Number(process.versions.node.split('.')[0]);

  add(major >= 18 ? 'ok' : 'err', 'Node', `v${process.versions.node}`, __t('instala Node 18 o superior'));
  const bin = onPath(NAME);
  add(bin ? 'ok' : 'err', `${NAME} en el PATH`, bin || __t('no encontrado'), __t('añade ~/.local/bin al PATH y ejecuta ./install.sh'));
  add(ready() ? 'ok' : 'err', 'API key', ready() ? `${cfg.provider} · ${cfg.model}` : __t('sin configurar'), `${NAME} --api key <clave>`);
  const bashrc = sc.status().bash;
  add(bashrc.ok ? 'ok' : 'warn', __t('autocompletado bash'), bashrc.ok ? bashrc.where : __t('no configurado'), __t('./install.sh (o rit --completion status)'));
  add(error ? 'err' : 'ok', 'home.json', error || __t('correcto'), `${NAME} --home check`);
  const th = T.effective(conf);
  add('ok', __t('tema'), `${th.name} · marco ${th.frame}`, '');
  add('ok', __t('prompt'), `modo ${(conf.prompt || {}).mode || 'ps1'}`, '');

  const sh = version('sh', ['-c', 'command -v script']);
  add(sh ? 'ok' : 'warn', __t('script'), sh ? __t('disponible') : __t('no encontrado'), __t('sin script, fastfetch no muestra colores (sudo apt install util-linux)'));

  const ff = version('fastfetch');
  const ffSrc = (conf.fetch || {}).source === 'fastfetch';
  if (ff === null) add(ffSrc ? 'err' : 'warn', 'fastfetch', __t('no instalado'), __t('sudo apt install fastfetch (o usa fetch.source runit)'));
  else if (ff === '') add(ffSrc ? 'err' : 'warn', 'fastfetch', __t('instalado, pero no responde a --version'), __t('revisa la instalación'));
  else add('ok', 'fastfetch', ff, '');

  const st = version('starship');
  const stMode = (conf.prompt || {}).mode === 'starship';
  if (st === null) add(stMode ? 'err' : 'warn', 'starship', __t('no instalado'), __t('instala starship o usa prompt.mode ps1'));
  else if (st === '') add(stMode ? 'err' : 'warn', 'starship', __t('instalado, pero no responde a --version'), __t('revisa la instalación'));
  else add('ok', 'starship', st, '');

  return r;
}

function run() {
  const rows = checks();
  const mark = { ok: acc('✔'), warn: '\x1b[93m!\x1b[0m', err: '\x1b[91m✖\x1b[0m' };
  out('\n  ' + bold(`${NAME} --doctor`) + dim(__t(' · diagnóstico de la instalación')) + '\n\n');
  for (const c of rows) {
    out(`  ${mark[c.level]} ${c.label.padEnd(22)} ${dim(c.detail)}\n`);
    if (c.level !== 'ok' && c.fix) out(`      ${dim('→ ' + c.fix)}\n`);
  }
  const errs = rows.filter(c => c.level === 'err').length, warns = rows.filter(c => c.level === 'warn').length;
  out('\n  ' + (errs ? `\x1b[91m${errs} ${__t('error(es)')}\x1b[0m` : acc(__t('sin errores'))) + dim(`  ·  ${warns} ${__t('aviso(s)')}`) + '\n\n');
  return { errs, warns };
}

module.exports = { run, checks, version };
