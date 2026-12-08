#!/usr/bin/env node
'use strict';
const { __t } = require('./lib/i18n');
const { ensureCwd } = require('./lib/cwd');
// Runit — asistente de IA + terminal. Node 18+, cero dependencias.
//   rit "pregunta o comando"   respuesta suelta con su diseño, sin abrir sesión (por defecto)
//   rit                         pantalla de inicio (cómo llamarla) · no abre nada
//   rit -c|-a|-x "..."         fuerza comando / pregunta / agente (investiga) · -m <modelo> solo esta vez
//   rit -t "..."               incluye lo que hay en la terminal · -n sin contexto previo
//   rit -q "..."               deja la tarea en la cola (no la ejecuta) · rit --queue lista · rit --queue run las ejecuta en orden
//   rit --undo | --redo        revierte / rehace la última acción (cambios de archivos guardados antes de ejecutar)
//   rit -y "..."               aceptar todo en esta llamada (los peligrosos siguen pidiendo "si")
//   rit --open <url|ruta>      abre el navegador / la aplicación predeterminada · --copy <texto>
//   rit --fix | --commit | --rec   plugins y terminal grabada
//   rit --shell | --ia | -i    sesión interactiva: terminal propia / IA / según startShell
//   cat log | rit "explica"
const readline = require('readline');
const path = require('path');
const { cfg, ready, P } = require('./lib/config');
const S = require('./lib/state');
const { out, bold } = require('./lib/ui');
const { complete } = require('./lib/api');
const { ask, askBoxed } = require('./lib/chat');
const recall = require('./lib/recall');
const { home } = require('./lib/home');
const { agent } = require('./lib/agent');
const { maybeRun, gate } = require('./lib/exec');
const { slash } = require('./lib/commands');
const { repl } = require('./lib/repl');

const me = () => require('./lib/names').NAME;
const qOnce = p => new Promise(r => {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question(p, a => { rl.close(); r(a); });
});
const readStdin = () => new Promise(r => { let d = ''; process.stdin.setEncoding('utf8'); process.stdin.on('data', c => d += c); process.stdin.on('end', () => r(d)); });

async function oneshot(text, mode, canRun, fresh) {
  S.mode = mode || cfg.callMode || 'auto';
  if (!process.stdout.isTTY) {
    try { await complete(text, p => out(p)); out('\n'); } catch (e) { console.error(e.message); process.exit(1); }
    return;
  }
  if (canRun && !fresh) recall.load();
  process.on('SIGINT', () => S.abort ? S.abort.abort() : process.exit(130));
  try {
    if (S.mode === 'agent' && canRun) { if (await agent(text, qOnce, true) === null) process.exitCode = 1; return; }
    const t = await askBoxed(text, S.mode);
    if (t === null) process.exitCode = 1;
    else if (canRun && S.mode !== 'chat' && await gate(text, t, S.mode)) await maybeRun(t, qOnce, x => askBoxed(x, 'reintento', { term: false }));
  } finally { S.term = ''; if (canRun) recall.save(); if (process.stdin.isTTY) process.stdin.pause(); }
}

(async () => {
  S.name = me();
  process.env.RIT = process.env.WAY = process.env.MINIA = '1';                  // tu ~/.bashrc/.zshrc puede comprobarlo: [ -z "$RIT" ] && fastfetch
  require('fs').mkdirSync(P.dir, { recursive: true });
  const args = process.argv.slice(2);
  if (ensureCwd()) process.stderr.write('\x1b[2m' + require('./lib/i18n').__t('la carpeta actual ya no existe: trabajo desde tu carpeta personal') + '\x1b[0m\n');
  if (args[0] === '--run-scheduled') {                                                       // lo llama systemd: ejecuta una tarea programada sin interacción
    const r = await require('./lib/schedule').runScheduled(args[1]);
    if (!r) process.exitCode = 1;
    return;
  }
  if (args[0] === '--version' || args[0] === '-v') { process.stdout.write(`${require('./lib/update').NAME} v${require('./lib/update').VERSION}\n`); return; }
  if (args[0] === '--update') {                                                             // rit --update: ¿hay versión nueva en npm?
    const u = require('./lib/update').check(), write = t => process.stdout.write(t + '\n');
    if (u.state === 'nueva') write(`nueva versión ${u.latest} (tienes ${u.current}) · actualiza con: ${u.detail}`);
    else if (u.state === 'al-dia') write(`al día (${u.current})`);
    else write(`no se pudo comprobar (${u.detail}). Versión instalada: ${u.current}`);
    return;
  }
  if (args[0] === '--completion') {                                                         // rit --completion bash [--uninstall] · status
    const sc = require('./lib/shellcomp');
    if (args[1] === 'status') {
      const st = sc.status().bash;
      process.stdout.write(`bash   ${st.ok ? 'configurada' : 'no configurada'}  ${st.where}\n`);
      return;
    }
    if (args[2] === '--uninstall') {
      process.stdout.write(sc.stripBashrc() ? '✔ quitado de ~/.bashrc\n' : 'nada que quitar\n');
      return;
    }
    process.stdout.write(sc.script(args[1]));
    return;
  }
  if (args[0] === '--complete') { process.stdout.write(require('./lib/shellcomp').candidates(args[1], args[2]).join('\n') + '\n'); return; }
  let mode = null, session, fresh = false, later = false;          // session: 'shell' | 'ia' | 'cfg' (sin sesión por defecto)
  for (;;) {
    const a = args[0];
    if (a === '-a' || a === '--ask') { mode = 'chat'; args.shift(); }
    else if (a === '-c' || a === '--cmd') { mode = 'cmd'; args.shift(); }
    else if (a === '-x' || a === '--agent') { mode = 'agent'; args.shift(); }
    else if (a === '-r' || a === '--read-only') { S.roCall = true; args.shift(); }
    else if (a === '-q' || a === '--later') { later = true; args.shift(); }
    else if (a === '-y' || a === '--yes') { S.acceptAll = true; args.shift(); }
    else if (a === '-t' || a === '--term') { S.termForce = 'on'; args.shift(); }
    else if (a === '--no-term') { S.termForce = 'off'; args.shift(); }
    else if (a === '-n' || a === '--new') { fresh = true; args.shift(); }
    else if (a === '--shell' || a === '-s') { session = 'shell'; args.shift(); }
    else if (a === '--ia') { session = 'ia'; args.shift(); }
    else if (a === '-i' || a === '--interactive') { session = 'cfg'; args.shift(); }
    else if (a === '--no-splash') { cfg.splash = false; args.shift(); }
    else if ((a === '-m' || a === '--model') && args[1]) { cfg.model = args[1]; args.splice(0, 2); }
    else break;
  }
  if (!session) S.boxed = true;
  if (session) return repl({ shell: session === 'shell' ? true : session === 'ia' ? false : undefined });
  const a0 = args[0] || '';
  const PFX = require('./lib/names').prefix();
  if (!a0 && S.termForce === 'on' && process.stdin.isTTY) { S.mode = 'auto'; return slash(PFX + 'term', qOnce); }   // rit -t / --term solo: muestra qué leería
  if (process.stdin.isTTY && args.length === 1 && require('./lib/picker').isPickerToken(a0)) return require('./lib/picker').picker(a0, qOnce, __filename);   // rit / o rit - : selector en vivo
  if (a0 === '-h' || a0 === '--help') return home(me(), { full: true });
  if (!a0 && process.stdin.isTTY) return repl({ shell: undefined });   // rit a secas: sesión (cfg.startShell); el panel de inicio es rit -h
  if (args.length === 1 && a0 === PFX + 'shell' && process.stdin.isTTY) return repl({ shell: true });   // rit /shell: abre la shell de Runit (dentro de la sesión, /shell sigue cambiando el ajuste)
  if (a0.startsWith('--') || (a0.startsWith(PFX) && a0.length > PFX.length)) {
    S.mode = 'auto';
    const bare = a0.startsWith('--') ? a0.slice(2) : a0.slice(PFX.length);
    // schedule y resume reciben argumentos entre comillas: los que tengan espacios se vuelven a entrecomillar
    const quoted = bare === 'schedule' || bare === 'resume';
    const rest = args.slice(1).map(a => quoted && /\s/.test(a) ? '"' + a.replace(/"/g, '\\"') + '"' : a).join(' ');
    return slash(PFX + bare + ' ' + rest, qOnce);
  }
  let text = args.join(' ').trim();
  const piped = !process.stdin.isTTY;
  if (piped) text = (text || 'Analiza esto y explícalo brevemente.') + '\n\n---\n' + (await readStdin()).slice(0, 20000);
  if (!text) return home(me());
  if (later) {                                                  // -q: solo se anota; la IA no interviene hasta /queue run
    const Q = require('./lib/queue'), { ok, warn, say } = require('./lib/commands');
    try { const t = Q.add(text, { mode }); ok(`${__t("en la cola")} #${t.id}: ${text.length > 60 ? text.slice(0, 59) + '…' : text}`); say(`${me()} --queue run  ${__t("las ejecuta en orden")} · ${Q.pendingCount()} ${Q.pendingCount() === 1 ? __t('pendiente') : __t('pendientes')}`, '  ', require('./lib/ui').dim); }
    catch (e) { warn(e.message); process.exitCode = 1; }
    return;
  }
  if (!ready()) { out(bold(`${__t("✖ falta la API key: ")}${me()}${__t(" --api key <clave>  (o usa un modelo local: ")}${me()} --local)\n`)); process.exit(1); }
  await oneshot(text, mode, !piped, fresh);
})();
