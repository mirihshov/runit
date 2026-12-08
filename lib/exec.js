'use strict';
const { safeCwd } = require('./cwd');
const { __t } = require('./i18n');
// Ejecución de comandos: vista previa → confirmar/denegar → ejecutar → registrar.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { cfg, P } = require('./config');
const S = require('./state');
const { out, bold, dim, inv, W, chunks, clip, expand, short, cooked, acc, accb, edge, select, plain } = require('./ui');
const { intentAsync } = require('./intent');
const { verify } = require('./verify');
const N = require('./notify');
const Pol = require('./policy');
const SB = require('./sandbox');
const U = require('./undo');
const { inspect, extractCmds } = require('./safety');
const { extractActions, inspectAction, runAction } = require('./actions');

const INTERACTIVE = /^(vim?|nvim|nano|less|more|man|top|htop|btop|ssh|sftp|ftp|telnet|mysql|psql|python3?|node|irb|watch|tmux|screen|sudo|su|passwd|git\s+(commit|rebase|add\s+-p))\b/;

const xlog = o => { try { fs.mkdirSync(P.dir, { recursive: true }); fs.appendFileSync(P.xlog, JSON.stringify({ t: new Date().toISOString(), cwd: safeCwd(), ...o }) + '\n'); } catch {} };   // recrea ~/.rit si la borraste; un fallo de registro nunca rompe el comando
const note = s => { S.execNote = (S.execNote + s + '\n').slice(-1500); };
const top = its => Math.max(0, ...its.map(i => i.lvl));

// ── tarjeta de vista previa (marco redondeado, como el resto de menús) ──
function card(items) {
  const bar = '  ' + edge('│') + ' ', n = Math.max(20, W() - 8);
  const nc = items.filter(i => !i.act).length, na = items.length - nc;
  const head = [nc ? `${nc}${__t(" comando")}${nc > 1 ? 's' : ''}` : '', na ? `${na} ${na > 1 ? __t('acciones') : __t('acción')}` : ''].filter(Boolean).join(' · ');
  out('\n  ' + edge('╭─ ') + accb(__t('vista previa')) + dim(` · ${head}`) + '\n');
  items.forEach((it, i) => {
    it.cmd.split('\n').forEach((l, j) => chunks(l, n).forEach((c, k) => out(`${bar}${j || k ? '  ' : bold(String(i + 1)) + ' '}${c}\n`)));
    const tag = it.lvl === 2 ? inv(__t(' ▲ PELIGRO ')) : it.tag ? (it.lvl === 0 ? dim(it.tag) : it.tag) : [dim(__t('○ lectura')), __t('◐ modifica')][it.lvl];
    out(`${bar}  ${tag}${it.why.length ? dim(' · ' + it.why.join(' · ')) : ''}\n`);
    it.aff.forEach(l => out(`${bar}  ${dim('↳ ' + clip(l, n - 2))}\n`));
    if (it.missing?.length) out(`${bar}  ${bold('⚠ ' + __t('no encontrado en PATH') + ': ' + it.missing.join(', '))}\n`);
    const u = !it.act && it.lvl >= 1 ? U.hint(it.cmd) : '';                     // ¿se podrá deshacer con /undo?
    if (u) out(`${bar}  ${dim(clip(u, n - 2))}\n`);
  });
  out('  ' + edge('╰─ ') + dim('⌂ ' + short(safeCwd())) + '\n');
}

// ── menús de decisión (↑↓ · enter · número o atajo · esc = no). Sin terminal interactiva (o con /set menus false) se teclea como antes. ──
// Respuestas tecleadas en español o inglés: yes/sí → si, all → todo.
const canon = s => { const a = String(s).trim().toLowerCase(); return a === 'yes' || a === 'sí' ? 'si' : a === 'all' || a === 'a' ? 'todo' : a; };
async function pick(title, opts, q, fallback) {
  const r = cfg.menus === false ? undefined : await select(opts, { title, start: opts.start || 0 });
  if (r === undefined) return canon(await q(fallback));
  return r ? r.value : 'n';
}
// Si la petición era una pregunta, lo que la IA haya incluido como comando es solo un ejemplo: no se previsualiza ni se ejecuta.
async function gate(userText, text, mode) {
  if (cfg.smartRun === false || mode === 'cmd' || mode === 'agent') return true;
  if (!(extractCmds(text).length + extractActions(text).length)) return true;   // nada que ejecutar: no hace falta clasificar
  if (await intentAsync(userText) !== 'ask') return true;
  out(dim(`${__t("  ○ era una pregunta: no se ejecuta nada · para ejecutarlo di \"hazlo\" o usa ")}${S.name} -c "…"\n`));
  return false;
}

// Shell real del usuario (bash/zsh; si no, sh). Con shellRc carga ~/.bashrc/.zshrc → alias y funciones.
const SHELL = /(^|\/)(bash|zsh)$/.test(process.env.SHELL || '') ? process.env.SHELL : '/bin/sh';
const shq = t => `'${String(t).replace(/'/g, `'\\''`)}'`;

// Shell interactiva con tu rc (alias, funciones, PATH) pero cuya CARGA no escribe nada en pantalla:
// así no salen fastfetch, neofetch, mensajes de bienvenida… cada vez que Runit ejecuta algo.
function rcSetup(tmp) {
  if (SHELL === '/bin/sh' || !cfg.shellRc) return { args: [], env: {} };
  const mute = 'exec 3>&1 4>&2 5<&0 >/dev/null 2>&1 </dev/null', unmute = 'exec 1>&3 2>&4 0<&5 3>&- 4>&- 5>&-';
  if (path.basename(SHELL) === 'zsh') {
    const zd = process.env.ZDOTDIR || os.homedir();
    fs.writeFileSync(path.join(tmp, '.zshenv'), `[ -f ${shq(zd + '/.zshenv')} ] && . ${shq(zd + '/.zshenv')}\n`);
    fs.writeFileSync(path.join(tmp, '.zshrc'), `${mute}\nZDOTDIR=${shq(zd)}\n[ -f ${shq(zd + '/.zshrc')} ] && . ${shq(zd + '/.zshrc')}\n${unmute}\n`);
    return { args: ['-i'], env: { ZDOTDIR: tmp } };
  }
  const rc = path.join(tmp, 'rc');
  fs.writeFileSync(rc, `${mute}\n[ -f "$HOME/.bashrc" ] && . "$HOME/.bashrc"\n${unmute}\n`);
  return { args: ['--rcfile', rc, '-i'], env: {} };
}

// Ejecuta como una terminal normal: el directorio y las variables exportadas persisten entre comandos.
function shRun(cmd, stderrMode) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rit-')), fe = path.join(tmp, 'env'), fd = path.join(tmp, 'cwd');
  const script = `${cmd}\n__rc=$?\npwd > '${fd}'\nenv -0 > '${fe}' 2>/dev/null\nexit $__rc 2>/dev/null`;
  const rc = rcSetup(tmp);
  const pl = SB.plan();
  if (pl.block) { fs.rmSync(tmp, { recursive: true, force: true }); out(bold(`${__t("  ✖ bloqueado · ")}${pl.block}\n`)); return { status: 126, error: null }; }
  if (pl.warn) out(dim(`  ○ ${pl.warn}\n`));
  const [bin, ...pre] = pl.wrap ? SB.prefix([tmp]) : [SHELL];
  const r = cooked(() => spawnSync(bin, [...pre, ...(pl.wrap ? [SHELL] : []), ...rc.args, '-c', script], { stdio: ['inherit', 'inherit', stderrMode], encoding: 'utf8', env: { ...process.env, ...rc.env } }));
  try { const nd = fs.readFileSync(fd, 'utf8').trim(); if (nd) process.chdir(nd); } catch {}
  try {
    const env = new Map(fs.readFileSync(fe, 'utf8').split('\0').filter(Boolean).map(kv => { const i = kv.indexOf('='); return [kv.slice(0, i), kv.slice(i + 1)]; }));
    for (const k of Object.keys(process.env)) if (!env.has(k)) delete process.env[k];
    for (const [k, v] of env) if (k && !['_', 'SHLVL'].includes(k)) process.env[k] = v;
  } catch {}
  fs.rmSync(tmp, { recursive: true, force: true });
  return r;
}

// Barrera final: modo solo lectura + listas negra/blanca. Todo lo que se ejecuta pasa por aquí.
function veto(cmd) {
  const v = Pol.check(cmd);
  if (v.ok) return null;
  out(bold(`${__t("  ✖ bloqueado · ")}${v.why}\n`));
  xlog({ decision: 'bloqueado', cmd, why: v.why });
  note(`[sistema: comando BLOQUEADO por la política (${v.why}): ${cmd}. No lo repitas ni intentes rodearlo; explica el motivo o propón una alternativa permitida]`);
  return v;
}

// Ejecuta capturando la salida (modo agente: solo comandos de solo lectura). Sin tty, 15 s máx.
function runCapture(cmd) {
  const v = Pol.check(cmd); if (!v.ok) { xlog({ decision: 'bloqueado', cmd, why: v.why, via: 'agente' }); return { code: 126, text: `[bloqueado por la política: ${v.why}. No lo repitas ni intentes rodearlo]` }; }
  const pl = SB.plan();
  if (pl.block) return { code: 126, text: `[bloqueado: ${pl.block}]` };
  const sh = SHELL === '/bin/sh' ? '/bin/sh' : SHELL, [bin, ...pre] = pl.wrap ? SB.prefix() : [sh];
  const r = spawnSync(bin, [...pre, ...(pl.wrap ? [sh] : []), '-c', cmd], { encoding: 'utf8', timeout: 15000, maxBuffer: 4e6, stdio: ['ignore', 'pipe', 'pipe'], cwd: safeCwd() });
  let text = (r.stdout || '') + (r.stderr ? (r.stdout ? '\n' : '') + '[stderr] ' + r.stderr : '');
  if (r.error && r.error.code === 'ETIMEDOUT') text += '\n[tiempo agotado: 15 s]';
  return { code: r.status ?? 1, text: text.trimEnd() };
}

// quiet = lo escribió el usuario: sin eco y con stderr directo, como en cualquier terminal.
function runCmd(cmd, quiet = false) {
  const bl = veto(cmd); if (bl) return { code: 126, err: bl.why };
  const cd = cmd.match(/^cd(?:\s+([^;&|<>$`]*))?$/);   // cd simple (los compuestos van por shRun)
  if (cd) {
    const d = (cd[1] || '~').trim().replace(/^(['"])(.*)\1$/, '$2');
    try { process.chdir(path.resolve(expand(d))); out(bold(`  ✔ ${safeCwd()}\n`)); return { code: 0 }; }
    catch (e) { out(bold(`  ✖ ${e.message}\n`)); return { code: 1, err: e.message }; }
  }
  if (!quiet) out(dim(`  $ ${clip(cmd.split('\n')[0], W() - 6)}${cmd.includes('\n') ? ' …' : ''}\n`));
  const inter = INTERACTIVE.test(cmd.trim());
  const uh = U.begin(cmd);                                                  // /undo: copia de lo que va a tocar
  const r = shRun(cmd, quiet || inter ? 'inherit' : 'pipe');
  U.commit(uh, r.status ?? 1);                                              // y se guarda solo lo que cambió de verdad
  const err = (r.stderr || '').trim();
  if (err) process.stderr.write(err + '\n');
  const code = r.status ?? 1;
  if (quiet) { if (code) out(dim(`${__t("  ↳ código ")}${code}\n`)); }                    // como una terminal: en silencio si todo va bien
  else out(code === 0 ? bold('  ✔ ok\n') : bold(`${__t("  ✖ salió con código ")}${code}${r.signal ? ' (' + r.signal + ')' : ''}\n`));
  return { code, err: err.slice(-1500) };
}

const lastRun = () => S.lastRun ||= { ran: 0, failed: 0, denied: false, blocked: false };
function deny(items, why = 'denegado') {
  lastRun().denied = true;
  for (const it of items) xlog({ decision: 'denegado', cmd: it.cmd });
  note(`[sistema: el usuario DENEGÓ ejecutar: ${items.map(i => i.cmd).join(' ; ')}]`);
  out(dim(`  ✖ ${__t(why)}${__t(" · no se ejecutó nada\n")}`));
}

const DONE = { open: __t('abierto'), copy: __t('copiado al portapapeles'), notify: __t('notificación enviada'), note: __t('preferencia guardada') };
async function doAction(it) {
  const r = await runAction(it.act);
  out(r.code === 0 ? dim(`  ✔ ${DONE[it.act.type]}\n`) : bold(`  ✖ ${r.err}\n`));
  if (r.note) out(dim(`  ${r.note}\n`));
  return { code: r.code, err: r.err };
}

const accepting = () => out(dim(S.boxed ? __t('  aceptar todo activado en esta llamada: lo que no sea peligroso se ejecuta sin preguntar\n') : __t('  aceptar todo activado: lo que no sea peligroso se ejecuta sin preguntar · /yes off lo desactiva\n')));

async function execAll_(items, q, retry, depth, each = false) {
  const T0 = Date.now(), long = () => cfg.notify !== false && Date.now() - T0 >= (cfg.notifyAfter || 15) * 1000;
  for (let k = 0; k < items.length; k++) {
    const it = items[k];
    if (each && !(S.acceptAll && it.lvl < 2)) {
      const d = it.lvl === 2, head = `${acc('  ▸')} ${bold(`${k + 1}/${items.length}`)} ${dim(clip(it.cmd.split('\n')[0], W() - 28))}${d ? ' ' + inv(__t(' PELIGRO ')) : ''}`;
      let a = await pick([head], [
        { label: d ? __t('Sí (te pediré escribir "si")') : __t('Sí, ejecutar'), key: 'sy', value: 's' },
        !d && { label: __t('Sí, y aceptar todo lo demás'), key: 'ta', value: 't' },
        { label: __t('Omitir este'), key: 'n', value: 'n' },
        { label: __t('Detener'), key: 'q', value: 'q' },
      ].filter(Boolean).map((o, i, arr) => ({ ...o })), q, `${head} ${d ? inv(__t(' PELIGRO ')) + dim(__t(' ["si" / N / q] ')) : dim(__t('[s/N/t/q] '))}`);
      if (d && a === 's') a = canon(await q(bold(__t('  ⚠ peligro · escribe "si": '))));
      if (a === 'q') { items.slice(k).forEach(x => xlog({ decision: 'denegado', cmd: x.cmd })); out(dim(__t('  ■ detenido\n'))); return; }
      if (a === 't' && !d) { S.acceptAll = true; accepting(); }
      else if (!(d ? a === 'si' : ['s', 'y', 'si', 'yes'].includes(a))) { lastRun().denied = true; xlog({ decision: 'denegado', cmd: it.cmd }); note(`[sistema: el usuario omitió: ${it.cmd}]`); out(dim(__t('  ↷ omitido\n'))); continue; }
    }
    const t1 = Date.now(), r = it.act ? await doAction(it) : runCmd(it.cmd);
    if (!it.act && cfg.notify !== false) {                                   // aviso de escritorio: progreso del plan y resultado de lo que tardó
      const slow = Date.now() - t1 >= (cfg.notifyAfter || 15) * 1000, last = k === items.length - 1 || r.code !== 0;
      const first = clip(it.cmd.split('\n')[0], 70), tail = (r.err || '').split('\n').filter(Boolean).slice(-3).join('\n');
      if (last && (slow || (long() && items.length > 1))) N.send({ key: 'plan', title: r.code === 0 ? __t('Comando terminado') : `${__t("Comando falló (código ")}${r.code})`, msg: first, urgency: r.code === 0 ? 'normal' : 'critical', progress: items.length > 1 && r.code === 0 ? 100 : undefined, log: tail || undefined, buttons: [{ label: __t('Ver registro'), kind: 'log' }, { label: __t('Copiar comando'), kind: 'copy', arg: it.cmd }] }, { quiet: true });
      else if (!last && long()) N.send({ key: 'plan', title: `${__t("Paso ")}${k + 1}${__t(" de ")}${items.length}`, msg: first, progress: Math.round((k + 1) / items.length * 100) }, { quiet: true });
    }
    const lr = lastRun(); lr.ran++; if (r.code !== 0) lr.failed++; S.lastCode = r.code;
    xlog({ decision: 'ejecutado', cmd: it.cmd, code: r.code, ...(it.act ? { accion: it.act.type } : {}), ...(S.acceptAll && it.lvl < 2 ? { auto: true } : {}) });
    note(`[sistema: se ejecutó "${it.cmd}${__t("\" → código ")}${r.code}]`);
    if (r.code !== 0) {
      const rest = items.length - k - 1;
      if (rest) out(dim(`${__t("  ↷ se detiene: ")}${rest}${__t(" comando(s) sin ejecutar\n")}`));
      if (retry && depth < 3 && !it.act) {
        if (S.acceptAll) out(dim(__t('  aceptar todo · pido a la IA que lo arregle\n')));
        const a = S.acceptAll ? 's' : await pick([acc(__t('  ¿Pedir a la IA que lo arregle?'))], [{ label: __t('Sí, que proponga una corrección'), key: 'sy', value: 's' }, { label: 'No', key: 'n', value: 'n' }].map(o => ({ ...o })), q, `${acc(__t('  ▸ ¿pedir a la IA que lo arregle?'))} ${dim(__t('[s/N]'))} `);
        if (a === 's' || a === 'y') {
          const t = await retry(`El comando falló con código ${r.code}:\n$ ${it.cmd}\n${r.err || __t('(sin salida de error)')}\nPropón una corrección.`);
          if (t) return maybeRun(t, q, retry, depth + 1);
        }
      }
      return;
    }
  }
}

// Todos los comandos de una petición (incluidas las correcciones automáticas) forman UNA acción de /undo.
async function execAll(items, q, retry, depth, each = false) {
  U.open(items.map(i => i.cmd.split('\n')[0]).join(' ; '));
  let saved = 0;
  try { return await execAll_(items, q, retry, depth, each); }
  finally { saved = U.close(); if (saved) out(dim(`${__t("  ↶ cambios guardados · ")}/undo${__t(" los revierte")}\n`)); }
}

// Comandos propuestos por la IA: siempre con vista previa.
async function maybeRun(text, q, retry, depth = 0) {
  if (!depth) S.lastRun = { ran: 0, failed: 0, denied: false, blocked: false };
  const all = [...extractCmds(text).map(inspect), ...extractActions(text).map(inspectAction)];
  const items = all.filter(i => !i.blocked);
  for (const bl of all.filter(i => i.blocked)) { out(bold(`${__t("  ✖ acción bloqueada: ")}${bl.blocked}\n`)); note(`[sistema: acción bloqueada (${bl.blocked})]`); xlog({ decision: 'bloqueado', why: bl.blocked }); }
  for (let i = items.length - 1; i >= 0; i--) {                              // la política decide ANTES de enseñar nada
    const it = items[i], v = it.act ? (Pol.readOnly() && it.act.type === 'open' && !it.act.url ? { ok: false, why: __t('modo solo lectura: no se abren archivos ni programas') } : { ok: true }) : Pol.check(it.cmd);
    if (!v.ok) { out(bold(`${__t("  ✖ bloqueado · ")}${clip(it.cmd.split('\n')[0], W() - 24)}\n`) + dim(`    ${v.why}\n`)); note(`[sistema: BLOQUEADO por la política (${v.why}): ${it.cmd}. No lo repitas ni intentes rodearlo; explica el motivo o propón una alternativa permitida]`); xlog({ decision: 'bloqueado', cmd: it.cmd, why: v.why }); items.splice(i, 1); }
  }
  for (let i = items.length - 1; i >= 0; i--) {                              // comprobación previa, sin ejecutar nada
    const it = items[i];
    if (it.act) continue;
    const v = verify(it.cmd);
    if (v.syntax) {
      out(bold(`${__t("  ✖ error de sintaxis · ")}${clip(it.cmd.split('\n')[0], W() - 26)}\n`) + dim(`    ${v.syntax}\n`));
      note(`[sistema: el comando tiene un error de sintaxis (${v.syntax}): ${it.cmd}. No lo repitas tal cual; corrígelo y propón una versión válida]`);
      xlog({ decision: 'bloqueado', cmd: it.cmd, why: 'sintaxis' });
      items.splice(i, 1);
    } else if (v.missing.length) {
      it.missing = v.missing;
      note(`[sistema: "${v.missing.join('", "')}" no está instalado en esta máquina (comando: ${it.cmd}). Si hace falta, propón una alternativa instalada]`);
    }
  }
  if (!items.length) { if (all.length) lastRun().blocked = true; return; }
  for (;;) {
    card(items);
    const t = top(items);
    if (t === 0 && cfg.autoSafe) { out(dim(__t('  autoSafe · solo lectura, se ejecuta\n'))); return execAll(items, q, retry, depth); }
    if (t < 2 && items.every(i => !i.act && Pol.trusted(i.cmd))) { out(dim(__t('  lista blanca · aprobado de antemano, se ejecuta\n'))); return execAll(items, q, retry, depth); }
    if (t < 2 && S.acceptAll) { out(dim(__t('  aceptar todo · se ejecuta\n'))); return execAll(items, q, retry, depth); }
    if (t < 2 && !cfg.confirmExec) return execAll(items, q, retry, depth);
    const multi = items.length > 1, danger = t === 2;
    const title = [danger ? '  ' + inv(__t(' ¡PELIGRO! ')) + dim(__t(' revisa bien antes de continuar')) : acc(`${__t("  ¿Ejecutar ")}${multi ? __t('estos ') + items.length : __t('esto')}?`)];
    const opts = [
      { label: danger ? __t('Sí, ejecutar (te pediré escribir "si")') : multi ? __t('Sí, ejecutar todo') : __t('Sí, ejecutar'), key: 'sy', value: 's' },
      !danger && { label: __t('Sí, y aceptar todo en esta sesión'), desc: __t('lo peligroso sigue pidiendo "si"'), key: 'ta', value: 't' },
      multi && { label: __t('Paso a paso'), desc: __t('confirmas uno por uno'), key: 'p', value: 'p' },
      multi && { label: __t('Solo algunos…'), desc: __t('por número'), key: 'cs', value: 'c' },
      { label: __t('Editar'), key: 'e', value: 'e' },
      retry && { label: __t('Pedir otra cosa a la IA'), key: 'r', value: 'r' },
      retry && { label: __t('Explicar qué hace'), key: '?', value: '?' },
      { label: 'No', desc: 'esc', key: 'n', value: 'n' },
    ].filter(Boolean).map(o => ({ ...o }));
    opts.start = danger ? opts.length - 1 : 0;                                  // en un peligro, el cursor empieza en "No"
    const typed = [danger ? bold(__t('"si"=ejecutar')) : __t('[s]í'), '[N]o', multi ? __t('[p]aso [1,3]') : null, !danger ? __t('[t]odo') : null, __t('[e]ditar'), retry ? __t('[r]cambiar [?]') : null].filter(Boolean).join(' ');
    let a = await pick(title, opts, q, (danger ? '  ' + inv(__t(' ¡PELIGRO! ')) + ' ' : '  ') + dim(typed) + '\n' + acc('  ▸ '));
    if (danger && a === 's') a = canon(await q(bold(__t('  ⚠ escribe "si" para confirmar: ')))) === 'si' ? 'si' : 'n';
    if (a === 'c') a = canon(await q(dim(__t('  números (ej. 1,3) › '))));
    if (!a || a === 'n' || a === 'no') return deny(items);
    if (t === 2 && (a === 's' || a === 'y')) { out(bold(__t('  escribe "si" completo para confirmar un comando peligroso\n'))); continue; }
    if (a === 'si' || ((a === 's' || a === 'y') && t < 2)) return execAll(items, q, retry, depth);
    if (a === 'p' && items.length > 1) return execAll(items, q, retry, depth, true);
    if (a === 't' || a === 'todo') {
      if (t === 2) { out(bold(__t('  los peligrosos siempre piden \"si\": no se pueden aceptar en bloque\n'))); continue; }
      S.acceptAll = true; accepting();
      return execAll(items, q, retry, depth);
    }
    if (/^[\d,\s]+$/.test(a)) {
      const idx = [...new Set(a.split(/[\s,]+/).filter(Boolean).map(n => Number(n) - 1))].filter(n => items[n]);
      if (!idx.length) { out(bold(__t('  números fuera de rango\n'))); continue; }
      const sub = idx.map(n => items[n]);
      if (top(sub) === 2 && canon(await q(bold(__t('  ⚠ peligro · escribe "si": ')))) !== 'si') return deny(sub);
      return execAll(sub, q, retry, depth);
    }
    if (a === 'e') {
      let k = 0;
      if (items.length > 1) { k = Number((await q(dim(__t('  editar # ')))).trim()) - 1; if (!items[k]) continue; }
      if (items[k].act) { out(bold(__t('  las acciones no se editan: usa [r] para pedir un cambio o [N] para cancelar\n'))); continue; }
      const c = (await q(dim('  cmd> '))).trim();
      if (c) items[k] = inspect(c);
      continue;                                   // vuelve a previsualizar
    }
    if (a === 'r' && retry) {
      const f = (await q(dim(__t('  ¿qué cambiar? ')))).trim(); if (!f) continue;
      note(`[sistema: el usuario rechazó la propuesta: ${items.map(i => i.cmd).join(' ; ')}]`);
      items.forEach(i => xlog({ decision: 'denegado', cmd: i.cmd }));
      const nt = await retry(f);
      if (nt && depth < 4) return maybeRun(nt, q, retry, depth + 1);
      return;
    }
    if (a === '?' && retry) { await retry('Explica en pocas líneas qué hace cada comando o acción propuesta y qué efectos tendría. No propongas comandos nuevos ni uses bloques de código.'); continue; }
    out(bold(__t('  opción no válida\n')));
  }
}

// Comando escrito por el usuario (modo shell / prefijo "!"): directo, pero los peligrosos muestran vista previa.
async function runDirect(cmd, q) {
  if (!cmd) return { code: 0 };
  { const bl = veto(cmd); if (bl) return { code: 126 }; }
  const it = inspect(cmd);
  if (it.lvl === 2) {
    card([it]);
    if (canon(await q(acc('  ▸ ') + inv(__t(' PELIGRO ')) + __t(' escribe "si" para ejecutar: '))) !== 'si') { deny([it]); return { code: 1 }; }
  }
  U.open(cmd);
  let r; try { r = runCmd(cmd, true); } finally { U.close(); }
  S.lastCode = r.code;
  xlog({ decision: 'ejecutado', cmd, code: r.code, via: 'directo' });
  note(`[sistema: el usuario ejecutó "${cmd}${__t("\" → código ")}${r.code}]`);
  return r;
}

// ¿La línea parece un comando (y no lenguaje natural)?
const looksNL = l => { const t = l.trim().split(/\s+/); return (t.length >= 4 && !t.some(x => /^-|[\/|<>=*$"'\\.~;&]/.test(x))) || (t.length >= 3 && /[¿áéíóúñ]/i.test(l)); };
// Órdenes propias de la shell: siempre son comandos, aunque el argumento sea "Música" o "Mis Documentos Viejos".
const BUILTINS = new Set(['cd', 'pushd', 'popd', 'dirs', 'export', 'unset', 'alias', 'unalias', 'source', 'eval', 'exec', 'umask', 'ulimit', 'shopt', 'trap']);
function isCommand(line) {
  const w = line.trim().split(/\s+/)[0] || '';
  if (BUILTINS.has(w)) return true;
  if (!w || looksNL(line)) return false;
  if (/^([A-Za-z_]\w*=|[({$!]|\.\/|\/|~)/.test(w) || /[|;&<>]/.test(w)) return true;
  if (w.includes('/')) return fs.existsSync(expand(w));
  const chk = (sh, a) => spawnSync(sh, [...a, '-c', 'command -v -- "$1" >/dev/null 2>&1', 'sh', w], { stdio: 'ignore' }).status === 0;
  return chk('sh', []) || (SHELL !== '/bin/sh' && cfg.shellRc && chk(SHELL, ['-i']));   // 2.º intento: alias/funciones
}

module.exports = { canon, card, runCmd, runCapture, runDirect, maybeRun, isCommand, note, xlog, gate, pick };
