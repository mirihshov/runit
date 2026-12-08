'use strict';
const { __t } = require('./i18n');
// rit --doctor: revisa la instalación y dice qué falla.
// Lo que es seguro se puede reparar desde aquí: cada reparación se describe, pide confirmación,
// hace copia de seguridad del archivo que toca, es idempotente (si ya está arreglado no hace nada)
// y se anota en el registro de comandos (/log).
// Nunca instala paquetes ni usa sudo: esas líneas se muestran para que las ejecutes tú.
//   rit --doctor              diagnóstico + menú de reparaciones
//   rit --doctor --dry-run    solo lista lo que se repararía, sin tocar nada
const { execFileSync, execSync } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');
const { NAME } = require('./names');
const { cfg, ready, P } = require('./config');
const { out, bold, dim, acc } = require('./ui');
const sc = require('./shellcomp');
const { loadHome, homeCmd } = require('./home');
const T = require('./themes');

// Versión de un programa: texto si responde, '' si existe pero falla, null si no está instalado.
function version(bin, args = ['--version']) {
  try { return execFileSync(bin, args, { encoding: 'utf8', timeout: 3000, stdio: ['ignore', 'pipe', 'ignore'] }).trim().split('\n')[0]; }
  catch (e) { return e.code === 'ENOENT' ? null : ''; }
}
const onPath = bin => { try { return execSync(`command -v ${bin}`, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim(); } catch { return ''; } };

// ── utilidades de reparación ──────────────────────────────────────────────────
const stamp = () => new Date().toISOString().replace(/[:.]/g, '-');
const readOr = (f, d = '') => { try { return fs.readFileSync(f, 'utf8'); } catch { return d; } };
const bashrc = () => path.join(os.homedir(), '.bashrc');
const rcFile = () => path.join(os.homedir(), /zsh$/.test(process.env.SHELL || '') ? '.zshrc' : '.bashrc');
const homeFile = () => path.join(P.dir, 'home.json');

// Añade un bloque al final de un archivo de configuración si todavía no está.
// Devuelve null si ya estaba (idempotente), o el archivo tocado. Antes deja una copia de seguridad.
function addBlock(file, needle, block) {
  const txt = readOr(file);
  if (txt.includes(needle)) return null;
  if (txt) fs.writeFileSync(`${file}.rit-bak-${stamp()}`, txt, { mode: 0o600 });
  fs.appendFileSync(file, (txt && !txt.endsWith('\n') ? '\n' : '') + block, { mode: 0o600 });
  return file;
}

// Reparaciones automáticas. Cada una devuelve un texto si hizo algo, o null si ya estaba arreglado.
const REPAIRS = {
  path: () => {
    const f = addBlock(rcFile(), '.local/bin', '\n# Runit: ~/.local/bin en el PATH\nexport PATH="$HOME/.local/bin:$PATH"\n');
    return f ? __t('añadido a ') + f + __t(' · abre una terminal nueva para aplicarlo') : null;
  },
  completion: () => {
    const f = addBlock(bashrc(), `${NAME} --completion bash`, `\n# Autocompletado de ${NAME}\neval "$(${NAME} --completion bash)"\n`);
    return f ? __t('autocompletado añadido a ') + f : null;
  },
  home: () => {
    const hf = homeFile();
    if (fs.existsSync(hf)) fs.copyFileSync(hf, `${hf}.rit-bak-${stamp()}`);
    homeCmd('init force');
    return __t('home.json restaurado a su diseño por defecto · copia en home.json.rit-bak-…');
  },
};

// Cada revisión: level = ok | warn | err, con el detalle, la acción sugerida y, si la hay, una reparación.
function checks() {
  const r = [];
  const add = (level, label, detail, fix = '', repair = null) => r.push({ level, label, detail, fix, repair });
  const { conf, error } = loadHome();
  const major = Number(process.versions.node.split('.')[0]);

  add(major >= 18 ? 'ok' : 'err', 'Node', `v${process.versions.node}`, __t('instala Node 18 o superior'));

  const bin = onPath(NAME);
  const localBin = path.join(os.homedir(), '.local', 'bin', NAME);
  const pathRepair = !bin && fs.existsSync(localBin)
    ? { id: 'path', desc: __t('añadir ~/.local/bin al PATH en ') + path.basename(rcFile()), run: REPAIRS.path }
    : null;
  add(bin ? 'ok' : 'err', `${NAME} en el PATH`, bin || __t('no encontrado'),
    pathRepair ? '' : __t('instálalo con: npm install -g rit-runit (o ./install.sh desde la carpeta del proyecto)'), pathRepair);

  add(ready() ? 'ok' : 'err', 'API key', ready() ? `${cfg.provider} · ${cfg.model}` : __t('sin configurar'),
    `${NAME} --api key <clave>   ${__t('(la clave no se guarda aquí: escríbela tú)')}`);

  const bashrcOk = sc.status().bash.ok;
  add(bashrcOk ? 'ok' : 'warn', __t('autocompletado bash'), bashrcOk ? '~/.bashrc' : __t('no configurado'),
    __t('se puede añadir al ~/.bashrc'), bashrcOk ? null : { id: 'completion', desc: __t('añadir el autocompletado a ~/.bashrc'), run: REPAIRS.completion });

  add(error ? 'err' : 'ok', 'home.json', error || __t('correcto'),
    error ? __t('se puede restaurar el diseño por defecto (se guarda copia del archivo roto)') : '',
    error ? { id: 'home', desc: __t('restaurar home.json (copia de seguridad del actual)'), run: REPAIRS.home } : null);

  const th = T.effective(conf);
  add('ok', __t('tema'), `${th.name} · marco ${th.frame}`, '');
  add('ok', __t('prompt'), `modo ${(conf.prompt || {}).mode || 'ps1'}`, '');

  const sh = version('sh', ['-c', 'command -v script']);
  add(sh ? 'ok' : 'warn', __t('script'), sh ? __t('disponible') : __t('no encontrado'), __t('sin script, fastfetch no muestra colores · instálalo con tu gestor de paquetes (p. ej. sudo apt install util-linux)'));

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

// Muestra la tabla de revisiones. Devuelve el recuento de errores y avisos.
function printRows(rows) {
  const mark = { ok: acc('✔'), warn: '\x1b[93m!\x1b[0m', err: '\x1b[91m✖\x1b[0m' };
  out('\n  ' + bold(`${NAME} --doctor`) + dim(__t(' · diagnóstico de la instalación')) + '\n\n');
  for (const c of rows) {
    out(`  ${mark[c.level]} ${c.label.padEnd(22)} ${dim(c.detail)}\n`);
    if (c.level !== 'ok' && c.fix) out(`      ${dim('→ ' + c.fix)}\n`);
    if (c.level !== 'ok' && c.repair) out(`      ${acc('⟳ ' + __t('reparable: ') + c.repair.desc)}\n`);
  }
  const errs = rows.filter(c => c.level === 'err').length, warns = rows.filter(c => c.level === 'warn').length;
  out('\n  ' + (errs ? `\x1b[91m${errs} ${__t('error(es)')}\x1b[0m` : acc(__t('sin errores'))) + dim(`  ·  ${warns} ${__t('aviso(s)')}`) + '\n\n');
  return { errs, warns };
}

// Ejecuta una reparación confirmada: copia de seguridad (dentro de la propia reparación), resultado y registro.
function applyRepair(rep) {
  const { xlog } = require('./exec');
  try {
    const msg = rep.run();
    xlog({ decision: 'reparado', reparacion: rep.id, resultado: msg ? 'aplicada' : 'ya estaba' });
    return msg ? { ok: true, text: msg } : { ok: true, text: __t('ya estaba arreglado, no se cambió nada') };
  } catch (e) {
    xlog({ decision: 'reparacion-fallida', reparacion: rep.id, error: String(e.message).slice(0, 200) });
    return { ok: false, text: e.message };
  }
}

async function run({ q, dry = false } = {}) {
  const rows = checks();
  const { errs, warns } = printRows(rows);
  const fixes = rows.filter(c => c.repair).map(c => c.repair);
  if (!fixes.length) return { errs, warns };

  if (dry) {
    out('  ' + bold(__t('Se repararía (con --doctor sin --dry-run, y con tu confirmación):')) + '\n');
    for (const f of fixes) out(`    · ${f.desc}\n`);
    out('\n');
    return { errs, warns };
  }

  const UI = require('./ui');
  let pending = [...fixes];
  for (;;) {
    const items = pending.map(f => ({ label: f.desc, desc: f.id, value: f }));
    const pick = await UI.select(items, { title: [acc(__t('  Reparar'))], echo: false });
    if (pick === undefined) {                                   // sin menú interactivo (tubería, sin TTY)
      out(dim(__t('  Sin menú interactivo: ejecuta rit --doctor en una terminal, o usa --dry-run para ver la lista.') + '\n'));
      break;
    }
    if (!pick) break;                                           // Esc / Salir
    const rep = pick.value;
    const a = q ? await q(`  ${__t('¿aplicar')}: ${rep.desc}? [s/N] `) : 'n';
    if (/^s/i.test(String(a || '').trim())) {
      const res = applyRepair(rep);
      if (res.ok) out(`  ${acc('✔')} ${res.text}\n`);
      else out(`  \x1b[91m✖\x1b[0m ${res.text}\n`);
    } else out(dim(`  ${__t('no se aplicó')}\n`));
    pending = pending.filter(f => f.id !== rep.id);
    if (!pending.length) break;
  }
  return { errs, warns };
}

module.exports = { run, checks, version, addBlock, REPAIRS };
