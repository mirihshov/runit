'use strict';
const { safeCwd } = require('./cwd');
const { __t } = require('./i18n');
// Sesión interactiva: terminal propia + asistente. Líneas:
//   /cmd   comando de Runit      !cmd   ejecuta en shell      ?texto   pregunta a la IA
//   texto  → IA (modo IA)  ·  en modo shell: comando si lo es, si no → IA
const fs = require('fs'), os = require('os'), readline = require('readline');
const { cfg, ready, P } = require('./config');
const S = require('./state');
const { out, bold, dim, cols, vlen, clip, short, wrapText, accb, shade, box } = require('./ui');
const { ask, hud } = require('./chat');
const { maybeRun, runDirect, isCommand, gate } = require('./exec');
const { slash } = require('./commands');
const { agent } = require('./agent');
const { completer } = require('./complete');
const { splash } = require('./splash');
const { resize, clearAll } = require('./term');
const hints = require('./hints');

const VERSION = require('../package.json').version;
const who = () => `${os.userInfo().username}@${os.hostname().split('.')[0]}`;
const where = () => dim(clip(`${who()}:${short(safeCwd())}`, cols() - 2));   // como un prompt normal

function banner() {
  if (cfg.banner === false) return;                  // /set banner off
  const sh = cfg.shadow !== false, w = Math.min(cols() - 3 - (sh ? 1 : 0), 80), inner = w - 4;
  const hint = (S.shell ? __t('comando → se ejecuta · lenguaje natural → IA') : __t('modo IA · !cmd ejecuta · /shell')) + __t(' · / menú · /help · Tab completa');
  const body = [dim(clip(`${cfg.model} · ${short(safeCwd())}`, inner)), ...wrapText(hint, inner).map(l => dim(l)), ...(ready() ? [] : [bold(__t('⚠ sin API key')) + dim(__t(' — usa /api key <clave>'))])];
  out('\n' + box(body, { title: accb('Runit') + dim(` v${VERSION}`), w, shadow: sh }).map(l => '  ' + l).join('\n') + '\n\n');
}

async function route(line, q) {
  const P = require('./names').prefix();
  if (line === P) return slash(P + 'menu', q);                  // el prefijo solo abre el menú de comandos
  if (line.startsWith(P)) return slash(line, q);
  if (S.shell && /^(exit|quit)$/.test(line)) return slash(P + 'exit', q);
  if (line.startsWith('!')) return runDirect(line.slice(1).trim(), q);
  const forced = line.startsWith('?'), text = forced ? line.slice(1).trim() : line;
  if (S.shell && !forced && isCommand(line)) return runDirect(line, q);
  if (!text) return;
  if (!ready()) return out(bold(__t('  ✖ falta la API key')) + dim(__t(' (/api key <clave> · o un modelo local: /local)\n')));
  if ((S.mode || cfg.mode) === 'agent') return agent(text, q, false);
  const t = await ask(text);
  if (t && (S.mode || cfg.mode) !== 'chat' && await gate(text, t, S.mode || cfg.mode)) await maybeRun(t, q, ask);
}

async function repl({ shell } = {}) {
  if (!process.stdout.isTTY || !process.stdin.isTTY) { console.error(__t('Runit necesita una terminal interactiva.')); process.exit(1); }
  fs.mkdirSync(P.dir, { recursive: true });
  S.shell = shell === undefined ? cfg.startShell : shell;
  process.on('SIGINT', () => {});            // Ctrl+C va al comando en curso; Runit no muere
  await resize(cfg.size);                    // pide la ventana (p. ej. 40x40)
  await splash();
  clearAll();                                // empieza con la pantalla (y el scrollback) limpios
  banner();
  if (require('./home').loadHome().conf.fetch?.show === 'start') out(require('./fetch').render().join('\n') + '\n');

  let saved = []; try { saved = fs.readFileSync(P.hist, 'utf8').split('\n').filter(Boolean).reverse(); } catch {}
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, history: saved, historySize: 500, completer });
  S.rl = rl;
  hints.attach(rl);
  // Cola de líneas: al pegar varias, readline las emite todas de golpe. Cada línea que llega sin que nadie
  // esté esperando se guarda, y q() la entrega en orden, así ningún comando se pierde ni se mezcla con el prompt.
  // Mientras un comando se ejecuta, readline no debe dibujar lo que llega (si no, su eco se mezcla con la salida):
  // se silencia su salida hasta el siguiente prompt. Las líneas pegadas se muestran cuando les toca.
  const pending = [];
  let waiter = null, muted = false;
  if (typeof rl._writeToOutput === 'function') {
    const write = rl._writeToOutput;
    rl._writeToOutput = function (str) { if (!muted) write.call(this, str); };
  }
  let lastLine = 0, burstLines = 0;
  rl.on('line', l => {
    lastLine = Date.now(); burstLines++;
    if (waiter) { const w = waiter; waiter = null; muted = true; w(l); }
    else pending.push(l);
  });
  // Líneas ya mostradas que faltan por ejecutar (un pegado se ejecuta como un script: un prompt, luego las salidas).
  const exec = [];
  let held = null;                                        // pegado retenido: espera Enter para ejecutarse
  const q = p => {
    if (exec.length) return Promise.resolve(exec.shift());
    if (pending.length) {                                   // llegaron mientras se ejecutaba: bloque bajo un solo prompt
      const block = pending.splice(0);
      out(`${p}${block[0]}\n` + block.slice(1).map(x => x + '\n').join(''));
      exec.push(...block.slice(1));
      return Promise.resolve(block[0]);
    }
    return new Promise(r => { waiter = r; muted = false; rl.setPrompt(p); rl.prompt(); });
  };
  // Tras un prompt normal, las líneas pegadas que llegaron a la vez se muestran como bloque (sin prompt) y se ejecutan en orden.
  q.flush = () => { if (!pending.length) return; const block = pending.splice(0); out(block.map(x => x + '\n').join('')); exec.push(...block); };
  q.pending = () => exec.length + pending.length;
  S.restart = () => {                                         // vuelve a lanzar la sesión (p. ej. tras /lang) con los mismos argumentos
    rl.removeAllListeners('close'); rl.close();
    const r = require('child_process').spawnSync(process.execPath, [process.argv[1], ...process.argv.slice(2)], { stdio: 'inherit', env: process.env });
    process.exit(r.status === null ? 0 : r.status);
  };
  rl.on('close', () => { out('\n' + dim(__t('hasta pronto\n'))); process.exit(0); });
  let last = 0;
  rl.on('SIGINT', () => {
    if (S.busy && S.abort) return S.abort.abort();
    if (Date.now() - last < 1500) return rl.close();
    last = Date.now(); out(dim(__t('\n  (Ctrl+C otra vez para salir)\n'))); rl.prompt(true);
  });

  for (;;) {
    const pr = require('./prompt').build(S.shell);
    if (!q.pending() && !held) {                              // con líneas pegadas no se repite el encabezado
      if (!S.shell) hud();
      if (pr.pre) out(pr.pre + '\n');
    }
    S.promptActive = true;
    let line = (await q(held ? '' : pr.line)).trim();     // con un pegado retenido, sin prompt: Enter lo ejecuta
    // Un pegado puede llegar en trozos: se espera a que no lleguen más líneas durante un momento.
    if (lastLine) { let t; do { t = lastLine; await new Promise(r => setTimeout(r, 60)); } while (lastLine !== t); }
    if (burstLines > 1 && !held) {
      // Pegado de varias líneas: no se ejecuta. Queda en el prompt y se ejecuta al pulsar Enter.
      const rest = pending.splice(0);
      const tail = rl.line ? rl.line.trim() : '';            // lo último del pegado, si no llevó salto final: pasa al bloque
      if (tail) { rest.push(tail); rl.write(null, { ctrl: true, name: 'u' }); }
      held = [line, ...rest];
      burstLines = 0;
      if (rest.length) out('\r' + rest.map(x => x + '\n').join(''));   // vuelve a la columna 0 antes del bloque
      S.promptActive = false; hints.clear();
      continue;
    }
    burstLines = 0;
    if (held) {                                              // Enter: se ejecuta el pegado y lo que se haya escrito después
      const batch = [...held]; held = null;
      if (line) batch.push(line);
      line = batch.shift();
      exec.unshift(...batch);
    }
    S.promptActive = false; hints.clear();
    if (!line) continue;
    fs.appendFileSync(P.hist, line + '\n');
    try { await route(line, q); } catch (e) { out(bold(`  ✖ ${e.message}\n`)); }
    out('\n');
  }
}

module.exports = { repl, VERSION };
