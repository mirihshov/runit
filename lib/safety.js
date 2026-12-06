'use strict';
const { __t } = require('./i18n');
// Análisis de riesgo de comandos: 0 lectura · 1 modifica · 2 peligro.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { expand } = require('./ui');

const READONLY = new Set(['ls', 'pwd', 'cat', 'head', 'tail', 'wc', 'echo', 'whoami', 'id', 'date', 'uname', 'df', 'du', 'free', 'uptime',
  'which', 'type', 'file', 'stat', 'grep', 'rg', 'tree', 'ps', 'printenv', 'hostname', 'lsblk', 'ss', 'nproc', 'cut', 'basename',
  'dirname', 'realpath', 'readlink', 'lscpu', 'history', 'true', 'false', 'cd',
  'sort', 'uniq', 'tr', 'column', 'nl', 'rev', 'tac', 'fold', 'paste', 'comm', 'join', 'diff', 'cmp', 'md5sum', 'sha1sum', 'sha256sum', 'sha512sum', 'cksum',
  'od', 'hexdump', 'strings', 'jq', 'lsof', 'pgrep', 'locale', 'lsmod', 'lsusb', 'lspci', 'getent', 'groups', 'seq', 'whatis', 'apropos', 'help']);
const GIT_RO = new Set(['status', 'log', 'diff', 'show', 'blame', 'ls-files', 'describe', 'shortlog', 'rev-parse']);

// Divide el comando en segmentos respetando comillas; detecta tuberías, sustituciones y redirecciones.
function analyze(s) {
  const segs = [], a = { segs, pipe: false, sub: false, bg: false, redir: [] };
  let words = [], cur = '', has = false, q = null;
  const endWord = () => { if (cur || has) words.push(cur); cur = ''; has = false; };
  const endSeg = () => { endWord(); if (words.length) segs.push(words); words = []; };
  const redirect = i => {
    let j = i + 1; if (s[j] === '>') j++;
    if (s[j] === '&') { j++; while (/[\d-]/.test(s[j] || '')) j++; return j - 1; }
    while (/[ \t]/.test(s[j] || '')) j++;
    let t = ''; while (j < s.length && !/[\s;&|]/.test(s[j])) t += s[j++];
    if (t && t !== '/dev/null') a.redir.push(t);
    return j - 1;
  };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) {
      if (c === q) q = null;
      else if (c === '\\' && q === '"' && i + 1 < s.length) cur += s[++i];
      else { if (q === '"' && (c === '`' || (c === '$' && s[i + 1] === '('))) a.sub = true; cur += c; }
      continue;
    }
    if (c === "'" || c === '"') { q = c; has = true; continue; }
    if (c === '`' || (c === '$' && s[i + 1] === '(')) a.sub = true;
    if (c === '\\' && i + 1 < s.length) { cur += s[++i]; has = true; continue; }
    if (/\s/.test(c)) { endWord(); continue; }
    if (c === '|') { if (s[i + 1] === '|') i++; else a.pipe = true; endSeg(); continue; }
    if (c === ';') { endSeg(); continue; }
    if (c === '&') {
      if (s[i + 1] === '&') { i++; endSeg(); continue; }
      if (s[i + 1] === '>') { endWord(); i = redirect(i + 1); continue; }
      a.bg = true; endSeg(); continue;
    }
    if (c === '>') { if (/^\d$/.test(cur)) { cur = ''; has = false; } endWord(); i = redirect(i); continue; }
    if (c === '<') { endWord(); continue; }
    cur += c;
  }
  endSeg();
  return a;
}

function gitRisk(args) {
  const flags = args.filter(x => x.startsWith('-')), pos = args.filter(x => !x.startsWith('-')), sub = pos[0];
  const f = re => flags.some(x => re.test(x));
  if (GIT_RO.has(sub)) return [0, ''];
  if ((sub === 'branch' || sub === 'tag') && pos.length === 1 && !f(/^-[dDmMfc]/)) return [0, ''];
  if (sub === 'push') return f(/^(-f|--force|--delete)/) ? [2, __t('push forzado/borrado remoto')] : [1, __t('sube cambios')];
  if (sub === 'reset' && f(/^--hard/)) return [2, __t('descarta cambios (reset --hard)')];
  if (sub === 'clean' && f(/^-[a-z]*f/)) return [2, __t('borra archivos sin seguimiento')];
  if ((sub === 'checkout' || sub === 'restore') && pos.includes('.')) return [2, __t('descarta cambios locales')];
  if (sub === 'branch' && f(/^-D/)) return [2, __t('borra rama sin comprobar')];
  return [1, __t('modifica el repositorio')];
}

function segRisk(w) {
  let i = 0; while (i < w.length && /^[A-Za-z_]\w*=/.test(w[i])) i++;
  if (i >= w.length) return [0, ''];
  const c = path.basename(w[i]), args = w.slice(i + 1);
  const flags = args.filter(x => x.startsWith('-')), pos = args.filter(x => !x.startsWith('-'));
  const f = re => flags.some(x => re.test(x));
  if (['sudo', 'doas', 'su', 'pkexec'].includes(c)) return [2, __t('privilegios de administrador')];
  if (c === 'rm' || c === 'unlink') {
    if (f(/^-[a-zA-Z]*[rR]|^--recursive/)) return [2, __t('borrado recursivo')];
    if (pos.some(p => /[*?]|^\/$|^~\/?$/.test(p))) return [2, __t('borrado con comodín')];
    return [1, __t('borra archivos')];
  }
  if (['shred', 'dd', 'fdisk', 'parted', 'wipefs', 'truncate', 'mkswap'].includes(c) || /^mkfs/.test(c)) return [2, __t('puede destruir datos')];
  if (['shutdown', 'reboot', 'poweroff', 'halt'].includes(c)) return [2, __t('apaga/reinicia el sistema')];
  if (['chmod', 'chown', 'chgrp'].includes(c)) return f(/^-[a-zA-Z]*R|^--recursive/) || pos.includes('777') ? [2, __t('permisos masivos / 777')] : [1, __t('cambia permisos')];
  if (['kill', 'pkill', 'killall'].includes(c)) return [1, __t('termina procesos')];
  if (c === 'git') return gitRisk(args);
  if (c === 'find') {
    if (args.includes('-delete')) return [2, 'find -delete'];
    if (args.some(x => /^-(exec|execdir|ok|okdir|fprint|fls)$/.test(x))) return [1, __t('find ejecuta/escribe')];
    return [0, ''];
  }
  if (c === 'systemctl') {
    const s = pos[0];
    if (['status', 'is-active', 'is-enabled', 'list-units', 'list-unit-files', 'show'].includes(s)) return [0, ''];
    if (['stop', 'disable', 'mask', 'kill', 'poweroff', 'reboot'].includes(s)) return [2, __t('detiene servicios')];
    return [1, __t('cambia servicios')];
  }
  if (['curl', 'wget'].includes(c)) return [1, __t('accede a la red')];
  if (['eval', 'source', '.', 'exec', 'xargs', 'sh', 'bash', 'zsh'].includes(c)) return [1, __t('ejecución indirecta')];
  if (c === 'mv') return [1, 'mueve/renombra'];
  if (c === 'cp') return [1, __t('copia')];
  if (['ln', 'mkdir', 'touch', 'tee', 'install', 'rsync'].includes(c)) return [1, __t('modifica archivos')];
  if (['npm', 'npx', 'pnpm', 'yarn', 'pip', 'pip3', 'apt', 'apt-get', 'pacman', 'dnf', 'yum', 'brew', 'flatpak', 'snap', 'cargo', 'gem', 'docker'].includes(c)) return [1, __t('gestor de paquetes / docker')];
  if ((c === 'sort' || c === 'tree') && f(/^-[a-zA-Z]*o|^--output/)) return [1, __t('escribe en archivo (-o)')];
  // documentación: man/tldr se leen sin pedir permiso, salvo con opciones que podrían lanzar un visor o escribir (man -P, tldr --update)
  if (c === 'man') return flags.every(x => /^-[afkw]$|^--(all|where|whatis|apropos)$/.test(x)) ? [0, ''] : [1, __t('man con opciones que pueden ejecutar un visor')];
  if (c === 'tldr') return flags.length ? [1, __t('tldr con opciones (actualiza o escribe)')] : [0, ''];
  if (c === 'uniq' && pos.length > 1) return [1, __t('escribe en archivo')];
  if (READONLY.has(c)) return [0, ''];
  return [1, __t('no reconocido como solo lectura')];
}

function classify(cmd) {
  const a = analyze(cmd); let lvl = 0; const why = [];
  const bump = (l, w) => { if (w) why.push(w); lvl = Math.max(lvl, l); };
  if (/:\(\)\s*\{/.test(cmd)) bump(2, 'fork bomb');
  if (a.sub) bump(1, __t('sustitución de comandos'));
  if (a.bg) bump(1, __t('segundo plano'));
  for (const t of a.redir) {
    if (/^\/dev\//.test(t) && !/^\/dev\/(null|tty|stdout|stderr)$/.test(t)) bump(2, __t('escribe en dispositivo'));
    else bump(1, __t('escribe en archivo (>)'));
  }
  for (const w of a.segs) { const [l, y] = segRisk(w); bump(l, y); }
  const last = a.segs[a.segs.length - 1];
  if (a.pipe && last && ['sh', 'bash', 'zsh'].includes(path.basename(last[0] || ''))) bump(2, __t('ejecuta lo que llega por tubería'));
  return { lvl, why: [...new Set(why)] };
}

// ── qué archivos tocará (rm/mv/cp/chmod/...) ──
const AFF = new Set(['rm', 'rmdir', 'unlink', 'shred', 'truncate', 'mv', 'cp', 'chmod', 'chown', 'chgrp']);
const isDir = t => { try { return fs.statSync(t).isDirectory(); } catch { return false; } };
function countIn(d) {
  const r = spawnSync('find', [d, '-mindepth', '1'], { encoding: 'utf8', timeout: 1500, maxBuffer: 64e6 });
  return r.error ? __t('muchos elementos') : r.stdout.split('\n').filter(Boolean).length + __t(' elementos');
}
function listPaths(p) {
  const t = expand(p); let names;
  if (/[*?\[]/.test(t)) {
    if (!/^[\w.\-\/*?\[\]+@%,=:]+$/.test(t)) return [`${p}${__t("  (patrón no evaluable)")}`];
    const r = spawnSync('sh', ['-c', 'ls -dp -- ' + t], { encoding: 'utf8' });
    names = r.status === 0 ? r.stdout.split('\n').filter(Boolean) : [];
    if (!names.length) return [`${p}${__t("  (sin coincidencias)")}`];
  } else {
    if (!fs.existsSync(t)) return [`${p}${__t("  (no existe)")}`];
    names = [t + (isDir(t) ? '/' : '')];
  }
  const shown = names.slice(0, 5).map(n => n.replace(os.homedir(), '~') + (n.endsWith('/') ? `  (${countIn(n)})` : ''));
  if (names.length > 5) shown.push(`… +${names.length - 5}${__t(" más")}`);
  return shown;
}
function affected(cmd) {
  const lines = [];
  for (const w of analyze(cmd).segs) {
    let i = 0; while (i < w.length && /^[A-Za-z_]\w*=/.test(w[i])) i++;
    const c = path.basename(w[i] || ''); if (!AFF.has(c)) continue;
    let pos = w.slice(i + 1).filter(x => !x.startsWith('-'));
    if (['chmod', 'chown', 'chgrp'].includes(c)) pos = pos.slice(1);
    const dest = (c === 'mv' || c === 'cp') && pos.length > 1 ? pos.pop() : null;
    for (const p of pos.slice(0, 6)) lines.push(...listPaths(p));
    if (dest) {
      const d = expand(dest);
      lines.push(`→ ${dest}${fs.existsSync(d) ? (isDir(d) ? __t('  (directorio existente)') : __t('  (existe: se sobrescribiría)')) : __t('  (nuevo)')}`);
    }
  }
  return lines.length > 12 ? [...lines.slice(0, 12), '…'] : lines;
}

const inspect = cmd => ({ cmd, ...classify(cmd), aff: affected(cmd) });

// ── extrae comandos de los bloques ```sh (uno por línea, une continuaciones con \) ──
const MAXCMD = 8;
function extractCmds(text) {
  const cmds = [];
  for (const m of text.matchAll(/```([\w-]*)[^\n]*\n([\s\S]*?)```/g)) {
    if (m[1] && !/^(sh|bash|zsh|shell|console|fish)$/i.test(m[1])) continue;
    if (/<<-?\s*['"]?\w+/.test(m[2])) { cmds.push(m[2].trim()); continue; }
    let buf = '';
    for (const l of m[2].replace(/\r/g, '').split('\n')) {
      const t = l.trim();
      if (!buf && (!t || t.startsWith('#'))) continue;
      const s = buf ? t : t.replace(/^\$\s+/, '');
      if (s.endsWith('\\')) { buf += s.slice(0, -1) + ' '; continue; }
      cmds.push((buf + s).trim()); buf = '';
    }
    if (buf.trim()) cmds.push(buf.trim());
  }
  return cmds.filter(Boolean).slice(0, MAXCMD);
}

module.exports = { analyze, classify, affected, inspect, extractCmds, segRisk, READONLY };
