'use strict';
// Comprueba un comando ANTES de proponerlo o ejecutarlo, sin ejecutar nada:
//  - sintaxis: `bash -n` (o `zsh -n`) solo lee el texto y dice si es válido;
//  - programas: el primer programa de cada tramo (tras VAR=, sudo, env…) debe existir en el PATH o ser un builtin.
//    Si no existe se avisa, sin bloquear: puede ser un alias o una función de tu rc.
const { spawnSync } = require('child_process');
const path = require('path');
const { analyze } = require('./safety');

const SHELL_BIN = /(^|\/)zsh$/.test(process.env.SHELL || '') ? 'zsh' : 'bash';
const KW = new Set(['if', 'then', 'else', 'elif', 'fi', 'for', 'while', 'until', 'do', 'done', 'case', 'esac', 'in',
  'function', '{', '}', '!', 'time', '[[', ']]', '(', ')']);
const WRAP = new Set(['sudo', 'doas', 'env', 'nohup', 'nice', 'command', 'exec', 'builtin', 'time']);

// Primer programa de cada tramo: los que se ejecutarían de verdad. Las rutas (con /) no se comprueban aquí.
function programs(cmd) {
  const names = [];
  for (const seg of analyze(cmd).segs) {
    let i = 0;
    const skip = () => { while (i < seg.length && (/^[A-Za-z_]\w*=/.test(seg[i]) || /^-/.test(seg[i]))) i++; };
    skip();
    for (;;) {                                                // salta palabras clave y envoltorios: if … then echo, sudo env…
      if (i < seg.length && (KW.has(seg[i]) || WRAP.has(path.basename(seg[i])))) { i++; skip(); continue; }
      break;
    }
    const w = seg[i];
    if (!w || KW.has(w) || /^[({$]/.test(w) || w.includes('/') || w.includes('=')) continue;
    names.push(w);
  }
  return [...new Set(names)];
}

// Error de sintaxis del shell (texto de bash/zsh), o null si es válido o no se puede comprobar.
// Cada comando se comprueba una sola vez por proceso: el bloque que se muestra y la vista previa comparten el resultado.
const memo = new Map();
function syntaxError(cmd) {
  if (memo.has(cmd)) return memo.get(cmd);
  // LC_ALL=C: el mensaje del shell sale siempre en inglés, sea cual sea el idioma del sistema.
  const r = spawnSync(SHELL_BIN, ['-n', '-c', cmd], { encoding: 'utf8', timeout: 3000, env: { ...process.env, LC_ALL: 'C', LANG: 'C' } });
  let res = null;
  if (!r.error && r.status !== 0) res = (r.stderr || '').trim().split('\n').filter(Boolean).pop() || 'error de sintaxis';
  if (memo.size > 500) memo.clear();
  memo.set(cmd, res);
  return res;
}

// Qué nombres no existen (builtins y funciones de la propia shell cuentan como existentes).
function missing(names) {
  if (!names.length) return [];
  const r = spawnSync('sh', ['-c', 'for t; do command -v "$t" >/dev/null 2>&1 || printf "%s\\n" "$t"; done', 'sh', ...names],
    { encoding: 'utf8', timeout: 3000 });
  return (r.stdout || '').split('\n').filter(Boolean);
}

// { syntax: texto del error | null, missing: [programas que no se encuentran] }
function verify(cmd) {
  return { syntax: syntaxError(cmd), missing: missing(programs(cmd)) };
}

module.exports = { verify, programs, syntaxError };
