'use strict';
const { safeCwd } = require('./cwd');
const { __t, lang } = require('./i18n');
// Undo inteligente: guarda lo que cambian los comandos y permite revertirlo (/undo, /redo).
//
//  · ANTES de ejecutar un comando que modifica algo, Runit deduce qué rutas tocará (rm, mv, cp, mkdir, redirecciones >, sed -i, chmod,
//    tar -x, curl -o… y, como último recurso, los argumentos que ya existen) y guarda una copia de su estado (contenido, permisos, enlaces).
//  · DESPUÉS compara: solo se guarda lo que de verdad cambió. Los comandos de una misma petición forman UNA acción: /undo la revierte entera.
//  · Las copias se guardan por contenido (~/.rit/undo/blobs/<sha1>): lo que no cambió no ocupa espacio dos veces.
//  · Al deshacer comprueba que los archivos siguen como los dejó el comando; si los tocaste después, te lo dice y puedes saltarlos o forzar
//    (en ese caso tu versión actual también se guarda, así /redo la recupera).
//  · Honesto: lo que no se puede restaurar (paquetes, servicios, red, git, algo demasiado grande) se avisa ANTES, en la vista previa.
const fs = require('fs'), os = require('os'), path = require('path'), crypto = require('crypto');
const { spawnSync } = require('child_process');
const { cfg, P } = require('./config');
const S = require('./state');
const UI = require('./ui');
const { analyze, classify, segRisk } = require('./safety');

const Pol = () => require('./policy');
const MAX_FILES = 3000;
const HOME = os.homedir();
const sha = b => crypto.createHash('sha1').update(b).digest('hex');
const lst = p => { try { return fs.lstatSync(p); } catch { return null; } };
const isDirP = p => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const tilde = p => p === HOME ? '~' : p.startsWith(HOME + path.sep) ? '~' + p.slice(HOME.length) : p;
const over = (a, b) => a === b || a.startsWith(b + path.sep) || b.startsWith(a + path.sep);
const cap = () => Math.max(1, Number(cfg.undoMaxMB) || 100) * 1048576;
const mb = n => n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : n >= 1024 ? Math.round(n / 1024) + ' KB' : n + ' B';
const blob = h => path.join(P.undo, 'blobs', h);
const dim = UI.dim;
const nfiles = n => `${n} ${n === 1 ? __t('archivo') : __t('archivos')}`;

// Zonas que nunca se copian: la raíz, el HOME entero, el sistema virtual y el propio almacén de Undo (evita recursión).
const denied = p => p === '/' || p === HOME || /^\/(proc|sys|dev)(\/|$)/.test(p) || over(p, P.undo);

// ───────────────────────── 1 · qué rutas va a tocar un comando ─────────────────────────
const hasGlob = w => /[*?\[]/.test(w);
const gre = s => new RegExp('^' + s.replace(/[.+^${}()|\\]/g, '\\$&').replace(/\*/g, '[^/]*').replace(/\?/g, '[^/]') + '$');
function globExpand(w, cwd) {                                 // * ? [..] por componente (sin **)
  const segs = w.split('/'); let cur = [segs[0] === '' ? '/' : ''];
  for (let i = segs[0] === '' ? 1 : 0; i < segs.length; i++) {
    const s = segs[i]; if (s === '') continue;
    const next = [];
    for (const base of cur) {
      if (!hasGlob(s)) { next.push(base === '' ? s : path.join(base, s)); continue; }
      let names; try { names = fs.readdirSync(path.resolve(cwd, base || '.')); } catch { continue; }
      const re = gre(s);
      for (const n of names) if (re.test(n) && (s.startsWith('.') || !n.startsWith('.'))) next.push(base === '' ? n : path.join(base, n));
    }
    cur = next.slice(0, 500);
  }
  return cur.filter(Boolean).map(x => path.resolve(cwd, x));
}
const braces = w => { const m = w.match(/^(.*?)\{([^{}]*,[^{}]*)\}(.*)$/); return m ? m[2].split(',').flatMap(x => braces(m[1] + x + m[3])) : [w]; };
function resolveWord(w, cwd) {                                // palabra → rutas absolutas (puede no existir)
  if (!w || /\$|`/.test(w)) return [];                        // variables / sustituciones: no se pueden resolver antes de ejecutar
  const res = [];
  for (const b of braces(UI.expand(w))) for (const p of (hasGlob(b) ? globExpand(b, cwd) : [path.resolve(cwd, b)])) res.push(p);
  return [...new Set(res)];
}

// Separa posicionales y valores de opciones (-t dir, --output=f…). Lo que no se reconoce se trata como posicional.
function parse(args, vf = []) {
  const pos = [], val = {}; let end = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (end) { pos.push(a); continue; }
    if (a === '--') { end = true; continue; }
    const eq = a.match(/^(--[\w-]+)=(.*)$/); if (eq) { val[eq[1]] = eq[2]; continue; }
    if (vf.includes(a)) { val[a] = args[++i]; continue; }
    if (a.length > 1 && a.startsWith('-')) continue;
    pos.push(a);
  }
  return { pos, val };
}
const WRAPS = new Set(['sudo', 'doas', 'env', 'nice', 'nohup', 'time', 'command', 'exec', 'stdbuf', 'ionice', 'setsid', 'timeout']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh']);
const NOFILES = { npm: 1, npx: 1, pnpm: 1, yarn: 1, pip: 1, pip3: 1, apt: 1, 'apt-get': 1, pacman: 1, dnf: 1, yum: 1, brew: 1, flatpak: 1, snap: 1, cargo: 1, gem: 1, docker: 1, systemctl: 1, service: 1, kill: 1, pkill: 1, killall: 1, shutdown: 1, reboot: 1, poweroff: 1, halt: 1, crontab: 1, useradd: 1, userdel: 1, usermod: 1, passwd: 1, mount: 1, umount: 1, ssh: 1, scp: 1 };
const VF = {                                                    // opciones que llevan un valor aparte (para no confundirlo con una ruta)
  mv: ['-t', '--target-directory'], cp: ['-t', '--target-directory'], install: ['-t', '--target-directory', '-m', '-o', '-g'],
  curl: ['-o', '--output', '-H', '--header', '-d', '--data', '-X', '--request', '-u', '--user', '-A', '--user-agent', '-e', '--referer', '-m', '--max-time'],
  wget: ['-O', '-P', '-o', '-U', '--header', '-t', '-T'], unzip: ['-d'], rsync: ['-e', '--rsh', '--exclude', '--include', '--port'],
  chmod: [], chown: [], sed: ['-e', '-f'], perl: ['-e'],
};
const GIT_TREE = new Set(['checkout', 'restore', 'reset', 'clean', 'stash', 'merge', 'rebase', 'pull', 'cherry-pick', 'apply', 'switch', 'rm', 'mv', 'revert', 'am']);

function unwrap(w) {
  let i = 0; while (i < w.length && /^[A-Za-z_]\w*=/.test(w[i])) i++;
  w = w.slice(i);
  while (w.length && WRAPS.has(path.basename(w[0]))) { w = w.slice(1); while (w.length && (/^-/.test(w[0]) || /^[A-Za-z_]\w*=/.test(w[0]) || /^\d+[smhd]?$/.test(w[0]))) w = w.slice(1); }
  return w;
}
const add = (st, p, mode = 'full', shallow = false) => {
  if (!p) return;
  p = path.resolve(p);
  const prev = st.items.get(p);
  if (prev) { if (mode === 'full') prev.mode = 'full'; if (!shallow) prev.shallow = false; return; }
  st.items.set(p, { p, mode, shallow });
};
const addNew = (st, p, mode = 'full') => {                    // ruta que quizá aún no existe: también los directorios padre que se crearían
  p = path.resolve(p); add(st, p, mode);
  const chain = []; let d = path.dirname(p);
  while (!lst(d) && d !== path.dirname(d)) { chain.push(d); d = path.dirname(d); }
  chain.forEach(x => add(st, x, 'full', true));               // shallow: solo el directorio, no su contenido
};
const dests = (srcs, dest, cwd) => { const d = path.resolve(cwd, dest); return (isDirP(d) || srcs.length > 1) ? srcs.map(s => path.join(d, path.basename(s))) : [d]; };
function members(cmd, args, archive, dir, st) {               // qué crea tar -x / unzip: los nombres de primer nivel del archivo
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 4000, maxBuffer: 16e6 });
  if (r.error || r.status !== 0) return st.why.add(__t('no sé qué extrae ese archivo'));
  [...new Set(r.stdout.split('\n').map(x => x.replace(/^\.\//, '').split('/')[0]).filter(Boolean))].slice(0, 200).forEach(m => addNew(st, path.join(dir, m)));
}

function segPlan(w0, st, depth = 0) {
  const w = unwrap(w0); if (!w.length) return;
  const c = path.basename(w[0]), args = w.slice(1), cwd = st.cwd;
  const R = x => resolveWord(x, cwd), E = x => R(x).filter(p => lst(p));
  if (c === 'cd') { const t = args.find(x => !x.startsWith('-')); if (t && t !== '-') { const d = R(t)[0]; if (d) st.cwd = d; } return; }
  if (SHELLS.has(c)) {                                        // sh -c "cmd": se mira lo de dentro
    const k = args.findIndex(x => /^-\w*c$/.test(x));
    if (k >= 0 && args[k + 1] && depth < 2) { for (const s of analyze(args[k + 1]).segs) segPlan(s, st, depth + 1); return; }
    return st.why.add(__t('un intérprete: no sé qué cambiará'));
  }
  if (segRisk(w)[0] === 0) return;                            // solo lectura: nada que guardar
  const { pos, val } = parse(args, VF[c] || []);

  if (['rm', 'unlink', 'rmdir', 'shred', 'truncate'].includes(c)) return pos.flatMap(E).forEach(p => add(st, p));
  if (c === 'mv' || c === 'cp') {
    const td = val['-t'] || val['--target-directory'], sw = td ? pos : pos.slice(0, -1), dw = td || pos[pos.length - 1];
    const src = sw.flatMap(E);
    if (c === 'mv') src.forEach(p => add(st, p));
    if (dw && src.length) dests(src, dw, cwd).forEach(d => addNew(st, d));
    return;
  }
  if (c === 'ln') { if (pos.length) { const dw = pos.length > 1 ? pos[pos.length - 1] : '.', sw = pos.length > 1 ? pos.slice(0, -1) : pos; dests(sw.map(x => path.resolve(cwd, x)), dw, cwd).forEach(d => addNew(st, d)); } return; }
  if (c === 'install') {
    if (args.includes('-d')) return pos.flatMap(R).forEach(p => addNew(st, p));
    const src = pos.slice(0, -1).flatMap(E); if (pos.length > 1 && src.length) dests(src, pos[pos.length - 1], cwd).forEach(d => addNew(st, d)); return;
  }
  if (c === 'mkdir') return pos.flatMap(R).forEach(p => addNew(st, p));
  if (c === 'touch') return pos.flatMap(R).forEach(p => addNew(st, p, 'meta'));
  if (c === 'tee') return pos.flatMap(R).forEach(p => addNew(st, p));
  if (['chmod', 'chown', 'chgrp'].includes(c)) return pos.slice(1).flatMap(E).forEach(p => add(st, p, 'meta'));
  if (c === 'sed' || c === 'perl') {                          // edición en el sitio (-i, -i.bak): los archivos y la copia .bak
    const suf = args.map(a => a.match(/^-i(.+)$/)).find(Boolean);
    const files = pos.flatMap(E).filter(p => lst(p) && !lst(p).isDirectory());
    files.forEach(p => { add(st, p); if (suf && !/^-i(n|e)$/.test(suf[0])) addNew(st, p + suf[1]); });
    if (!files.length) st.why.add(__t('no encuentro qué archivos edita'));
    return;
  }
  if (['gzip', 'bzip2', 'xz', 'gunzip', 'bunzip2', 'unxz'].includes(c)) {
    const ext = { gzip: '.gz', gunzip: '.gz', bzip2: '.bz2', bunzip2: '.bz2', xz: '.xz', unxz: '.xz' }[c], un = /^(gunzip|bunzip2|unxz)$/.test(c);
    return pos.flatMap(E).forEach(p => { add(st, p); addNew(st, un ? p.replace(new RegExp(ext.replace('.', '\\.') + '$'), '') : p + ext); });
  }
  if (c === 'tar') {
    const toks = args.slice(); if (toks[0] && /^[A-Za-z]+$/.test(toks[0])) toks[0] = '-' + toks[0];
    let cluster = '', archive = null, dir = cwd;
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t === '--create') cluster += 'c'; else if (t === '--extract' || t === '--get') cluster += 'x';
      else if (t === '-f' || t === '--file') archive = toks[++i]; else if (t.startsWith('--file=')) archive = t.slice(7);
      else if (t === '-C' || t === '--directory') dir = path.resolve(cwd, toks[++i] || '.'); else if (t.startsWith('--directory=')) dir = path.resolve(cwd, t.slice(12));
      else if (/^-[A-Za-z]+$/.test(t)) { cluster += t.slice(1); if (/f/.test(t) && !archive) archive = toks[++i]; else if (/C/.test(t)) dir = path.resolve(cwd, toks[++i] || '.'); }
    }
    if (!archive) return st.why.add(__t('no sé qué archivo usa tar'));
    const ap = path.resolve(cwd, archive);
    if (/c/.test(cluster)) return addNew(st, ap);
    if (/x/.test(cluster)) return members('tar', ['-tf', ap], ap, dir, st);
    return;
  }
  if (c === 'unzip') {
    const ap = pos[0] && R(pos[0])[0]; if (!ap) return st.why.add(__t('no sé qué archivo usa unzip'));
    return members('unzip', ['-Z1', ap], ap, path.resolve(cwd, val['-d'] || '.'), st);
  }
  if (c === 'zip') return pos[0] && addNew(st, path.resolve(cwd, /\.zip$/i.test(pos[0]) ? pos[0] : pos[0] + '.zip'));
  if (c === 'curl' || c === 'wget') {
    const url = pos.find(x => /^https?:\/\//i.test(x));
    const o = c === 'curl' ? (val['-o'] || val['--output']) : val['-O'];
    if (o) return addNew(st, path.resolve(cwd, c === 'wget' && val['-P'] ? val['-P'] : '.', o));
    if (url && (c === 'wget' || args.includes('-O') || args.includes('--remote-name'))) {
      let n = ''; try { n = path.basename(new URL(url).pathname); } catch {}
      return addNew(st, path.resolve(cwd, val['-P'] || '.', n || 'index.html'));
    }
    return st.why.add(__t('accede a la red (no toca archivos que pueda restaurar)'));
  }
  if (c === 'rsync') { const d = pos[pos.length - 1]; if (d && pos.length > 1) R(d).forEach(p => addNew(st, p)); return; }
  if (c === 'find') return st.why.add(__t('find: no sé qué archivos tocará'));
  if (c === 'xargs' || c === 'parallel') return st.why.add(__t('xargs: no sé qué archivos tocará'));
  if (c === 'git') {
    const sub = pos[0], files = pos.slice(1).filter(x => x !== '.' && x !== '..').flatMap(E);
    if (['checkout', 'restore', 'rm', 'mv'].includes(sub) && files.length) return files.forEach(p => add(st, p));
    return st.why.add(GIT_TREE.has(sub) ? __t('git cambia el repositorio: usa git reflog / git stash') : __t('git: el historial no se guarda aquí (usa git reflog)'));
  }
  if (NOFILES[c]) return st.why.add(`${c}${__t(": no es un cambio de archivos que pueda restaurar")}`);
  // desconocido: los argumentos que ya existen (vim notas.txt, python script.py, ./limpiar.sh data/…)
  const found = pos.flatMap(E);
  if (found.length) found.forEach(p => add(st, p)); else st.why.add(__t('no sé qué archivos cambiará'));
}

// Estimación solo con stat (sin leer nada): ¿cabe en el límite?
function estimate(items) {
  const bud = { files: 0, bytes: 0 }, max = cap();
  for (const it of items) {
    let ov = false;
    const walk = p => {
      if (ov) return;
      const s = lst(p); if (!s) return;
      if (++bud.files > MAX_FILES) { ov = true; return; }
      if (s.isFile() && it.mode === 'full') { bud.bytes += s.size; if (bud.bytes > max) { ov = true; return; } }
      if (s.isDirectory() && !it.shallow) { let ls; try { ls = fs.readdirSync(p); } catch { return; } for (const e of ls) walk(path.join(p, e)); }
    };
    walk(it.p); it.over = ov; it.files = bud.files; it.bytes = bud.bytes;
  }
}

function plan(cmd) {
  const a = analyze(cmd), st = { cwd: safeCwd(), items: new Map(), why: new Set() };
  for (const w of a.segs) { try { segPlan(w, st); } catch { st.why.add(__t('no sé qué archivos cambiará')); } }
  for (const t of a.redir) if (!/^\/dev\//.test(t)) resolveWord(t, st.cwd).forEach(p => addNew(st, p));
  let items = [...st.items.values()];
  const bad = items.find(i => denied(i.p));
  if (bad) st.why.add(`${__t("ruta protegida: ")}${tilde(bad.p)}`);
  items = items.filter(i => !denied(i.p));
  items = items.filter(i => !items.some(o => o !== i && o.mode === 'full' && !o.shallow && i.p.startsWith(o.p + path.sep)));   // lo de dentro de una carpeta ya copiada
  estimate(items);
  const big = items.filter(i => i.over);
  for (const i of big) st.why.add(`${__t("demasiado grande para guardar copia: ")}${tilde(i.p)} (${i.files > MAX_FILES ? '+' + MAX_FILES + ' ' + __t('archivos') : mb(i.bytes)} · /set undoMaxMB)`);
  return { items, skipped: big, why: [...st.why] };
}

// Línea para la vista previa de un comando que modifica: ¿se podrá deshacer?
function hint(cmd) {
  if (cfg.undo === false || Pol().readOnly()) return '';
  let pl; try { pl = plan(cmd); } catch { return ''; }
  const ok = pl.items.filter(i => !i.over);
  if (ok.length && !pl.why.length) return '↶ ' + __t('reversible con /undo');
  if (ok.length) return `↶ ${__t("reversible solo en parte: ")}${pl.why[0]}`;
  return `↶ ${__t("sin /undo: ")}${pl.why[0] || __t('no sé qué cambiará')}`;
}

// ───────────────────────── 2 · estado de una ruta (copia por contenido) ─────────────────────────
const fp = n => `${n.t}|${n.m}|${n.o || ''}|${n.h || n.l || ''}`;
const fpmap = ns => new Map((ns || []).map(n => [n.r, fp(n)]));
function same(a, b) { const A = fpmap(a), B = fpmap(b); if (A.size !== B.size) return false; for (const [k, v] of A) if (B.get(k) !== v) return false; return true; }
function diff(from, to) {
  const A = fpmap(from), B = fpmap(to), add = [], del = [], mod = [];
  for (const [k, v] of B) { if (!A.has(k)) add.push(k); else if (A.get(k) !== v) mod.push(k); }
  for (const k of A.keys()) if (!B.has(k)) del.push(k);
  return { add, del, mod };
}
function putBlob(h, buf) {
  const bp = blob(h);
  if (fs.existsSync(bp)) { try { const d = new Date(); fs.utimesSync(bp, d, d); } catch {} return; }
  fs.mkdirSync(path.dirname(bp), { recursive: true, mode: 0o700 });
  const tmp = bp + '.' + process.pid; fs.writeFileSync(tmp, buf, { mode: 0o600 }); fs.renameSync(tmp, bp);
}
const newBud = (k = 1) => ({ files: 0, bytes: 0, maxFiles: MAX_FILES * k, maxBytes: cap() * k });
// mode 'full': contenido (se copia) · 'meta': solo tipo/permisos/dueño · shallow: solo el nodo raíz · store=false: solo compara (sin copiar)
function capture(p, bud, mode = 'full', shallow = false, store = true) {
  const nodes = [];
  const walk = (abs, rel, top) => {
    const s = lst(abs); if (!s) return;
    if (++bud.files > bud.maxFiles) throw new Error('big');
    const n = { r: rel, m: s.mode & 0o7777, o: s.uid + ':' + s.gid, mt: Math.round(s.mtimeMs) };
    if (s.isSymbolicLink()) { n.t = 'l'; n.l = fs.readlinkSync(abs); }
    else if (s.isDirectory()) {
      n.t = 'd'; nodes.push(n);
      if (shallow && top) return;
      for (const e of fs.readdirSync(abs)) walk(path.join(abs, e), rel ? rel + '/' + e : e, false);
      return;
    } else if (s.isFile()) {
      n.t = 'f'; n.s = s.size;
      if (mode === 'full') {
        bud.bytes += s.size; if (bud.bytes > bud.maxBytes) throw new Error('big');
        const buf = fs.readFileSync(abs); n.h = sha(buf); if (store) putBlob(n.h, buf);
      }
    } else n.t = 'x';                                          // socket, fifo, dispositivo: no se restaura
    nodes.push(n);
  };
  try { walk(p, '', true); return { ok: true, nodes }; }
  catch (e) { return { ok: false, why: e.message === 'big' ? 'big' : (e.code || e.message) }; }
}

// ───────────────────────── 3 · diario ─────────────────────────
const IDX = () => path.join(P.undo, 'index.json');
function load() {
  try { const j = JSON.parse(fs.readFileSync(IDX(), 'utf8')); if (j && Array.isArray(j.groups)) return { seq: j.seq || 0, groups: j.groups }; } catch {}
  return { seq: 0, groups: [] };
}
function save(j) {
  fs.mkdirSync(P.undo, { recursive: true, mode: 0o700 });
  const t = IDX() + '.' + process.pid; fs.writeFileSync(t, JSON.stringify(j), { mode: 0o600 }); fs.renameSync(t, IDX());
}
function gc(j) {                                               // borra copias que ya no usa ningún cambio (con 10 min de margen por si otro rit está guardando)
  const ref = new Map(), mark = ns => (ns || []).forEach(n => n.h && ref.set(n.h, n.s || 0));
  for (const g of j.groups) for (const c of g.cmds) for (const i of c.items) { mark(i.before); mark(i.after); mark(i.back); }
  let have = []; try { have = fs.readdirSync(path.join(P.undo, 'blobs')); } catch {}
  for (const h of have) {
    if (ref.has(h)) continue;
    try { if (Date.now() - fs.statSync(blob(h)).mtimeMs > 600000) fs.unlinkSync(blob(h)); } catch {}
  }
  return [...ref.values()].reduce((a, b) => a + b, 0);
}
function prune(j) {
  const keep = Math.max(1, Number(cfg.undoKeep) || 30);
  while (j.groups.length > keep) j.groups.shift();
  let total = gc(j); const lim = cap() * 10;
  while (total > lim && j.groups.length > 1) { j.groups.shift(); total = gc(j); }
}

let G = null, depth = 0;                                       // acción abierta: todos los comandos de una petición
const one = s => String(s).split('\n')[0];
function open(label) { depth++; if (!G) G = { id: null, label: String(S.taskLabel || label || '').slice(0, 300), n: 0 }; }
function close() { depth = Math.max(0, depth - 1); if (depth) return 0; const n = G ? G.n : 0; G = null; return n; }
function record(e) {
  const j = load();
  let g = G && G.id != null ? j.groups.find(x => x.id === G.id) : null;
  if (!g) { g = { id: ++j.seq, t: e.t, label: G ? G.label : one(e.cmd).slice(0, 300), cwd: e.cwd, status: 'active', cmds: [] }; j.groups.push(g); if (G) G.id = g.id; }
  g.cmds.push({ cmd: e.cmd, code: e.code, t: e.t, items: e.items });
  if (G) G.n++;
  prune(j); save(j);
}

// Antes de ejecutar: copia lo que el comando va a tocar. Devuelve un manejador para commit() (o null si no hay nada que guardar).
function begin(cmd) {
  try {
    if (cfg.undo === false || Pol().readOnly() || classify(cmd).lvl === 0) return null;
    const pl = plan(cmd), items = pl.items.filter(i => !i.over);
    if (!items.length) return null;
    const bud = newBud(), h = { cmd, t: Date.now(), cwd: safeCwd(), items: [] };
    for (const it of items) { const r = capture(it.p, bud, it.mode, it.shallow); h.items.push({ ...it, before: r.ok ? r.nodes : null }); }
    return h;
  } catch { return null; }
}
// Después de ejecutar: guarda solo lo que cambió. Devuelve 1 si quedó algo en el diario.
function commit(h, code) {
  if (!h) return 0;
  try {
    const bud = newBud(), items = [];
    for (const it of h.items) {
      if (!it.before) continue;
      const r = capture(it.p, bud, it.mode, it.shallow);
      if (!r.ok || same(it.before, r.nodes)) continue;
      items.push({ p: it.p, mode: it.mode, shallow: !!it.shallow, before: it.before, after: r.nodes });
    }
    if (!items.length) return 0;
    record({ cmd: h.cmd, code, t: h.t, cwd: h.cwd, items });
    return 1;
  } catch { return 0; }
}

// ───────────────────────── 4 · deshacer / rehacer ─────────────────────────
const okRel = r => typeof r === 'string' && !path.isAbsolute(r) && !r.split('/').includes('..');
const validItem = it => it && typeof it.p === 'string' && path.isAbsolute(it.p) && path.resolve(it.p) === it.p && !denied(it.p) && Array.isArray(it.before) && Array.isArray(it.after) &&
  [...it.before, ...it.after, ...(it.back || [])].every(n => n && okRel(n.r) && ['f', 'd', 'l', 'x'].includes(n.t));

function restore(it, target, cur) {                            // lleva `cur` (lo que hay) a `target`; devuelve la lista de errores
  const T = new Map(target.map(n => [n.r, n])), C = new Map(cur.map(n => [n.r, n])), errs = [];
  const abs = r => r ? path.join(it.p, r) : it.p;
  const rmList = cur.filter(n => !T.has(n.r) || T.get(n.r).t !== n.t).sort((a, b) => b.r.length - a.r.length);
  for (const n of rmList) {
    try { n.t === 'd' ? fs.rmdirSync(abs(n.r)) : fs.unlinkSync(abs(n.r)); }
    catch (e) { errs.push(e.code === 'ENOTEMPTY' ? `${tilde(abs(n.r))}${__t(" no está vacío: se deja")}` : `${tilde(abs(n.r))}: ${e.code || e.message}`); }
  }
  const mk = target.filter(n => { const c = C.get(n.r); return !c || c.t !== n.t || fp(c) !== fp(n); }).sort((a, b) => a.r.length - b.r.length);
  for (const n of mk) {
    const f = abs(n.r), c = C.get(n.r);
    try {
      if (n.t === 'x') { errs.push(`${tilde(f)}${__t(" (archivo especial: no se restaura)")}`); continue; }
      if (n.t === 'd') fs.mkdirSync(f, { recursive: true });
      else if (n.t === 'l') {
        fs.mkdirSync(path.dirname(f), { recursive: true });
        if (c) try { fs.unlinkSync(f); } catch {}
        fs.symlinkSync(n.l, f); continue;
      } else if (!(c && c.t === 'f' && (n.h ? c.h === n.h : true))) {            // el archivo no está como debe: se reescribe desde la copia
        if (!n.h) { errs.push(`${tilde(f)}${__t(" (no hay copia del contenido)")}`); continue; }
        const buf = fs.readFileSync(blob(n.h));
        if (sha(buf) !== n.h) { errs.push(`${tilde(f)}${__t(" (la copia está dañada)")}`); continue; }
        fs.mkdirSync(path.dirname(f), { recursive: true });
        const tmp = f + '.rit-undo-' + process.pid; fs.writeFileSync(tmp, buf); fs.renameSync(tmp, f);
      }
      fs.chmodSync(f, n.m);
      if (n.t === 'f' && n.mt) { const t = n.mt / 1000; try { fs.utimesSync(f, t, t); } catch {} }
      if (n.o && (!c || c.o !== n.o)) { const [u, g] = n.o.split(':').map(Number); try { fs.lchownSync(f, u, g); } catch {} }
    } catch (e) { errs.push(`${tilde(f)}: ${e.code === 'ENOENT' && n.h ? __t('falta la copia') : e.code || e.message}`); }
  }
  return errs;
}

// Qué haría deshacer (o rehacer) la acción g: una fila por ruta, con la comprobación de conflictos (¿cambió después?).
function buildPlan(g, dir) {
  const rows = [], ordered = dir === 'undo' ? [...g.cmds].reverse() : [...g.cmds];
  ordered.forEach(c => (dir === 'undo' ? c.items : [...c.items].reverse()).forEach(it => {
    if (!validItem(it)) return rows.push({ it, bad: true });
    const target = dir === 'undo' ? it.before : (it.back || it.after), expect = dir === 'undo' ? it.after : it.before;
    const shadowed = rows.some(r => !r.bad && over(r.it.p, it.p));     // otra fila anterior toca esa ruta: se comprobará al aplicar
    const row = { c, it, target, expect, shadowed, cur: expect, conflict: false, done: false };
    if (!shadowed) {
      const r = capture(it.p, newBud(2), it.mode, it.shallow, false);
      if (!r.ok) row.conflict = true;
      else { row.cur = r.nodes; if (same(r.nodes, target)) row.done = true; else if (!same(r.nodes, expect)) row.conflict = true; }
    }
    rows.push(row);
  }));
  return rows;
}
function applyPlan(rows, dir, force) {
  const res = { applied: 0, skipped: [], errs: [] };
  for (const row of rows) {
    if (row.bad) { res.errs.push(__t('entrada del diario no válida: se ignora')); continue; }
    const it = row.it, r = capture(it.p, newBud(2), it.mode, it.shallow, false);
    if (!r.ok) { res.skipped.push(it.p); continue; }
    if (same(r.nodes, row.target)) continue;                    // ya está así
    if (!same(r.nodes, row.expect)) {
      if (!force) { res.skipped.push(it.p); continue; }
      if (dir === 'undo') { const keep = capture(it.p, newBud(2), it.mode, it.shallow, true); if (keep.ok) it.back = keep.nodes; }   // tu versión actual queda guardada para /redo
    }
    const errs = restore(it, row.target, r.nodes);
    res.errs.push(...errs); res.applied++;
  }
  return res;
}

const ago = t => {
  const s = Math.max(0, Math.round((Date.now() - t) / 1000)), L = lang();
  const f = (n, u) => L === 'en' ? `${n} ${u} ago` : L === 'eo' ? `antaŭ ${n} ${u}` : `hace ${n} ${u}`;
  if (s < 60) return L === 'en' ? 'just now' : L === 'eo' ? 'ĵus' : 'ahora';
  const m = Math.round(s / 60); if (m < 60) return f(m, 'min');
  const h = Math.round(m / 60); if (h < 48) return f(h, 'h');
  const d = Math.round(h / 24); return f(d, L === 'eo' ? (d === 1 ? 'tago' : 'tagoj') : 'd');
};
const boxW = () => Math.min(UI.cols() - 3 - (cfg.shadow !== false ? 1 : 0), 100);
const indent = ls => ls.map(l => l ? '  ' + l : '').join('\n') + '\n';

// Texto de lo que se hará en una fila.
function rowLines(rows) {
  const L = [];
  for (const r of rows) {
    if (r.bad) continue;
    const cur = r.cur, tgt = r.target, d = diff(cur, tgt), tot = d.add.length + d.del.length + d.mod.length;
    if (!tot && r.done) continue;
    const name = tilde(r.it.p), isDir = tgt.concat(cur).some(x => x.t === 'd' && x.r === '') && tgt.concat(cur).length > 1;
    let line;
    if (!cur.length && tgt.length) line = `${UI.accb('↩ ' + __t('restaura'))}  ${name}${isDir ? '/' : ''}${isDir ? dim(`  (${nfiles(tgt.filter(x => x.t === 'f').length)})`) : tgt[0].s != null ? dim(`  (${mb(tgt[0].s)})`) : ''}`;
    else if (cur.length && !tgt.length) line = `${UI.accb('✖ ' + __t('elimina'))}   ${name}${isDir ? '/' : ''}`;
    else {
      const single = tgt.length === 1 && cur.length === 1, what = single ? (tgt[0].t === 'f' && cur[0].h !== tgt[0].h ? __t('contenido') : __t('permisos')) :
        [d.mod.length && `~${d.mod.length}`, d.add.length && `+${d.add.length}`, d.del.length && `−${d.del.length}`].filter(Boolean).join(' ') || __t('permisos');
      line = `${UI.accb('~ ' + __t('revierte'))}  ${name}${dim(`  (${what})`)}`;
    }
    L.push(line);
    if (r.conflict) L.push(`  ${UI.bold('⚠ ' + __t('cambió después de ese comando'))}${dim(' · ' + __t('deshacer pisaría lo que hiciste'))}`);
  }
  return L;
}
function groupById(j, id) { return j.groups.find(g => g.id === id); }
function summary() { const j = load(); const a = j.groups.filter(g => g.status !== 'undone'); return { total: j.groups.length, active: a.length }; }

async function command(arg, ctx = {}) {
  const C = require('./commands'), { say, ok, warn } = C, { pick, note, xlog } = require('./exec');
  const out = UI.out, bold = UI.bold, acc = UI.acc, q = ctx.q;
  const [sub0, ...rest] = String(arg || '').trim().split(/\s+/).filter(Boolean), sub = (sub0 || '').toLowerCase();
  const j = load();

  if (['list', 'ls', 'lista', 'historial'].includes(sub)) {
    if (!j.groups.length) return say(__t('el diario de cambios está vacío: todavía no se ha guardado nada'), '  ', dim);
    const rows = j.groups.slice().reverse().slice(0, 15).map(g => {
      const paths = new Set(g.cmds.flatMap(c => c.items.map(i => i.p))).size, off = g.status === 'undone';
      return `${off ? dim('○') : acc('●')} ${(off ? dim : bold)(String(g.id).padStart(3))} ${dim(ago(g.t).padEnd(11))} ${off ? dim(UI.clip(g.label, boxW() - 36)) : UI.clip(g.label, boxW() - 36)}${dim(`  ${g.cmds.length} ${g.cmds.length === 1 ? __t('comando') : __t('comandos')} · ${paths} ${paths === 1 ? __t('ruta') : __t('rutas')}`)}`;
    });
    return out('\n' + indent(UI.box(rows, { title: UI.accb(__t('Cambios guardados')), w: boxW(), shadow: cfg.shadow !== false, foot: dim(__t('● se puede deshacer · ○ ya deshecho · /undo <nº> · /redo <nº>')) })) + '\n');
  }
  if (['clear', 'limpiar', 'borrar'].includes(sub)) {
    if (!j.groups.length) return say(__t('el diario ya está vacío'), '  ', dim);
    const a = await pick([acc(`  ${__t("¿Borrar el diario de cambios y sus copias?")}`), dim(`  ${__t("Después ya no podrás deshacer lo anterior.")}`)], [{ label: __t('Sí, borrar'), key: 'sy', value: 's' }, { label: 'No', key: 'n', value: 'n' }].map(o => ({ ...o })), q, `${acc('  ▸ ')}${__t("¿borrar el diario?")} ${dim('[s/N] ')}`);
    if (a !== 's' && a !== 'y' && a !== 'si') return;
    try { fs.rmSync(P.undo, { recursive: true, force: true }); } catch (e) { return warn(e.message); }
    return ok(__t('diario de cambios borrado'));
  }

  let dir = 'undo', id = null, show = false;
  if (sub === 'redo' || sub === 'rehacer') { dir = 'redo'; if (/^\d+$/.test(rest[0] || '')) id = +rest[0]; }
  else if (sub === 'show' || sub === 'ver') { show = true; if (/^\d+$/.test(rest[0] || '')) id = +rest[0]; if (rest[0] === 'redo') dir = 'redo'; }
  else if (/^\d+$/.test(sub)) id = +sub;
  else if (sub) return warn(__t('uso: /undo [nº] · list · show [nº] · redo [nº] · clear'));

  if (!show && Pol().readOnly()) return warn(__t('modo solo lectura: /undo y /redo modifican archivos y no están disponibles (puedes verlos con /undo list y /undo show)'));
  let g;
  if (id != null) { g = groupById(j, id); if (!g) return warn(`${__t("no existe la acción ")}#${id} · /undo list`); if (g.status === 'undone') dir = 'redo'; else if (dir === 'redo') return say(`#${id}${__t(" no está deshecha: no hay nada que rehacer")}`, '  ', dim); }
  else if (dir === 'undo') g = [...j.groups].reverse().find(x => x.status !== 'undone');
  else g = [...j.groups].filter(x => x.status === 'undone').sort((a, b) => (b.undoneAt || 0) - (a.undoneAt || 0))[0];
  if (!g) return say(dir === 'undo' ? __t('no hay nada que deshacer') : __t('no hay nada que rehacer'), '  ', dim);

  const rows = buildPlan(g, dir), shown = rowLines(rows), conflicts = rows.filter(r => r.conflict);
  const head = [dim(UI.clip(g.label, boxW() - 8)), ...g.cmds.slice(0, 6).map(c => dim('$ ') + UI.clip(one(c.cmd), boxW() - 10)), ...(g.cmds.length > 6 ? [dim(`… +${g.cmds.length - 6}`)] : []), dim('─'.repeat(Math.max(4, Math.min(30, boxW() - 8))))];
  const body = shown.length ? shown : [dim(dir === 'undo' ? __t('nada que revertir: los archivos ya están como antes') : __t('nada que rehacer: los archivos ya están como después'))];
  out('\n' + indent(UI.box([...head, ...body], { title: UI.accb(dir === 'undo' ? __t('deshacer') : __t('rehacer')) + dim(` · #${g.id} · ${ago(g.t)}`), w: boxW(), shadow: cfg.shadow !== false, foot: dim(`⌂ ${UI.short(g.cwd || '')}`) })) + '\n');
  if (show) return;
  if (!shown.length) { g.status = dir === 'undo' ? 'undone' : 'active'; if (dir === 'undo') g.undoneAt = Date.now(); save(j); return; }

  let mode = 'safe';
  if (!(S.acceptAll && !conflicts.length)) {
    const opts = conflicts.length
      ? [{ label: __t('Solo lo que no cambió'), desc: __t('salta lo marcado ⚠'), key: 'sy', value: 'safe' }, { label: __t('Forzar todo'), desc: __t('guardo tu versión actual: /redo la recupera'), key: 'f', value: 'force' }, { label: 'No', key: 'n', value: 'n' }]
      : [{ label: dir === 'undo' ? __t('Sí, deshacer') : __t('Sí, rehacer'), key: 'sy', value: 'safe' }, { label: 'No', key: 'n', value: 'n' }];
    mode = await pick([acc(`  ${dir === 'undo' ? __t('¿Deshacer esto?') : __t('¿Rehacer esto?')}`)], opts.map(o => ({ ...o })), q, `${acc('  ▸ ')}${conflicts.length ? dim(__t('[s]olo lo que no cambió [f]orzar [N]o ')) : dim('[s/N] ')}`);
    mode = ({ s: 'safe', y: 'safe', si: 'safe', yes: 'safe', f: 'force', force: 'force' })[mode] || (mode === 'safe' || mode === 'force' ? mode : 'n');
  }
  if (mode === 'n') return out(dim(`  ✖ ${__t("no se cambió nada")}\n`));
  const res = applyPlan(rows, dir, mode === 'force');
  const clean = !res.skipped.length && !res.errs.length;
  if (dir === 'undo') { if (clean) { g.status = 'undone'; g.undoneAt = Date.now(); } } else g.status = 'active';
  save(j);
  xlog({ decision: dir === 'undo' ? 'deshecho' : 'rehecho', cmd: g.label });
  note(`[sistema: el usuario ${dir === 'undo' ? 'DESHIZO con /undo' : 'REHIZO con /redo'} esta acción: ${g.cmds.map(c => one(c.cmd)).join(' ; ').slice(0, 300)}${clean ? '' : ' (parcialmente)'}]`);
  ok(`${dir === 'undo' ? __t('deshecho') : __t('rehecho')} · ${res.applied} ${res.applied === 1 ? __t('ruta') : __t('rutas')}`);
  res.skipped.forEach(p => warn(`${__t("saltado (cambió después): ")}${tilde(p)}`));
  res.errs.slice(0, 8).forEach(e => warn(e));
  if (res.skipped.length) say(__t('Para forzarlo: /undo y elige «Forzar todo» (tu versión actual se guarda).'), '  ', dim);
}

module.exports = { begin, commit, open, close, hint, command, plan, summary, load, capture, same, restore, ago, tilde };
