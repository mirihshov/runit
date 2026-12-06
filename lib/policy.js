'use strict';
const { __t } = require('./i18n');
// Política de ejecución: modo SOLO LECTURA (lista cerrada) + lista negra / blanca del usuario (~/.rit/policy.json).
// Se aplica en el punto más bajo (runCmd / runCapture / runDirect), así que NINGÚN camino la salta: ni lo que propone la IA, ni lo que
// editas con [e], ni lo que escribes tú en modo shell o con "!". La IA no puede cambiarla (solo tú, con /readonly y /policy).
//   readOnly   → lista CERRADA: solo pasa lo que se sabe que no modifica nada (ls, cat, grep, git status…). Sin redirecciones (>), sin sustituciones $(…),
//                sin segundo plano, sin intérpretes (sh -c, xargs, sudo…). Todo lo demás se bloquea, no se pregunta.
//   deny       → patrones SIEMPRE bloqueados (gana a todo, también a allow).
//   allow      → patrones aprobados de antemano: se ejecutan sin preguntar (con vista previa; lo peligroso sigue pidiendo "si").
//   allowOnly  → true: lo que no encaje en allow se bloquea (lista blanca estricta).
// Patrón: una palabra ("rm") = ese comando, también tras sudo/env/xargs/find -exec/sh -c; con espacios o * = glob sobre el segmento ("git push*") o sobre toda la línea ("curl * | sh").
// No es un sandbox del sistema operativo: es una barrera dentro de Runit. Para aislamiento real, ejecuta rit en un contenedor/usuario sin permisos de escritura.
const fs = require('fs'), path = require('path');
const { cfg, P } = require('./config');
const S = require('./state');
const { analyze, segRisk, READONLY } = require('./safety');

const base = w => path.basename(String(w || ''));
const isAssign = w => /^[A-Za-z_]\w*=/.test(w);
// Lista cerrada de solo lectura: lo que segRisk considera de lectura Y está aquí (sin history/printenv: pueden revelar secretos).
const STRICT = new Set([...READONLY].filter(c => !['history', 'printenv'].includes(c)).concat(['git', 'find', 'systemctl', 'man', 'tldr']));
const DESTRUCTIVE = /^(rm|rmdir|unlink|shred|dd|mkfs\S*|fdisk|parted|wipefs|truncate|mkswap|mv|cp|chmod|chown|chgrp|ln|mkdir|touch|tee|install|rsync|kill|pkill|killall|shutdown|reboot|poweroff|halt|sudo|doas|su)$/;
const WRAP = new Set(['sudo', 'doas', 'env', 'nice', 'nohup', 'time', 'timeout', 'xargs', 'exec', 'command', 'builtin', 'stdbuf', 'ionice', 'setsid', 'watch']);
const SHELLS = new Set(['sh', 'bash', 'zsh', 'dash', 'ksh', 'fish']);

// ── fichero de política ──
function load() {
  try { const j = JSON.parse(fs.readFileSync(P.policy, 'utf8')); return { deny: arr(j.deny), allow: arr(j.allow), allowOnly: !!j.allowOnly }; }
  catch { return { deny: [], allow: [], allowOnly: false }; }
}
const arr = v => Array.isArray(v) ? v.map(String).map(s => s.trim()).filter(Boolean) : [];
function save(pol) { fs.mkdirSync(P.dir, { recursive: true }); fs.writeFileSync(P.policy, JSON.stringify({ deny: pol.deny, allow: pol.allow, allowOnly: !!pol.allowOnly }, null, 2) + '\n', { mode: 0o600 }); }
const readOnly = () => !!(cfg.readOnly || S.roCall || process.env.RIT_READONLY === '1');

// ── comandos "efectivos" de un segmento (atraviesa sudo, env, xargs, sh -c, find -exec…) ──
function effective(words, depth = 0) {
  const found = [];
  if (depth > 4) return found;
  let i = 0;
  while (i < words.length && isAssign(words[i])) i++;
  let w = words.slice(i);
  while (w.length && WRAP.has(base(w[0]))) {
    found.push(base(w[0]));
    w = w.slice(1);
    while (w.length && (/^-/.test(w[0]) || isAssign(w[0]) || /^\d+[smhd]?$/.test(w[0]))) w = w.slice(1);
  }
  if (!w.length) return found;
  const c = base(w[0]); found.push(c);
  if (SHELLS.has(c)) { const k = w.findIndex(x => /^-\w*c$/.test(x)); if (k > 0 && w[k + 1]) for (const s of analyze(w[k + 1]).segs) found.push(...effective(s, depth + 1)); }
  w.forEach((x, k) => { if (/^-(exec|execdir|ok|okdir)$/.test(x) && w[k + 1]) found.push(...effective(w.slice(k + 1), depth + 1)); });
  return found;
}

// ── modo solo lectura: lista cerrada ──
function strictRO(cmd) {
  const a = analyze(cmd), bad = why => ({ ok: false, why });
  if (/<<|<\(|>\(/.test(cmd)) return bad(__t('sustitución de procesos / heredoc'));
  if (a.sub) return bad(__t('sustitución de comandos ($(…) o `…`)'));
  if (a.bg) return bad(__t('segundo plano (&)'));
  if (a.redir.length) return bad(`${__t("redirección a archivo (> ")}${a.redir[0]})`);
  if (!a.segs.length) return { ok: true };
  for (const w of a.segs) {
    if (isAssign(w[0])) return bad(__t('asignación de variables antes del comando'));
    const c = base(w[0]), args = w.slice(1);
    if (!STRICT.has(c)) return bad(DESTRUCTIVE.test(c) ? `\`${c}${__t("` modifica el sistema")}` : `\`${c}${__t("` no está en la lista de solo lectura")}`);
    if (segRisk(w)[0] !== 0) return bad(`\`${c}\`: ${segRisk(w)[1] || __t('no es de solo lectura')}`);
    if (c === 'git' && args.some(x => /^(--output|--ext-diff|--textconv|-c|--config-env|--exec-path|--upload-pack|--receive-pack)/.test(x))) return bad(__t('`git` con opciones que escriben o ejecutan programas'));
    if (c === 'find' && args.some(x => /^-f(print0?|printf|ls)$/.test(x))) return bad(__t('`find` escribe en archivo'));
    if (c === 'rg' && args.some(x => /^--(pre|hostname-bin)/.test(x))) return bad(__t('`rg` con opciones que ejecutan programas'));
    if (c === 'file' && args.some(x => /^-[a-zA-Z]*C/.test(x))) return bad(__t('`file -C` escribe un archivo'));
  }
  return { ok: true };
}

// ── listas del usuario ──
const norm = s => String(s).trim().replace(/\s+/g, ' ');
const glob = p => new RegExp('^' + norm(p).replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') + '$');
const plain = p => !/[\s*]/.test(p);
function matches(pat, cmd, a) {
  if (plain(pat)) return a.segs.some(w => effective(w).includes(pat));
  const g = glob(pat);
  return g.test(norm(cmd)) || a.segs.some(w => g.test(norm([base(w[0]), ...w.slice(1)].join(' '))));
}
const segMatchesAny = (w, pats, cmd) => pats.some(p => plain(p) ? effective(w).includes(p) : glob(p).test(norm([base(w[0]), ...w.slice(1)].join(' '))) || glob(p).test(norm(cmd)));

// Veredicto: { ok, why? }  — se llama justo antes de ejecutar cualquier cosa.
function check(cmd) {
  const a = analyze(cmd), pol = load();
  const touchesCfg = /\.rit\/(policy|config|queue)\.json|\.rit\/undo\b|\.rit\b.*(policy|queue\.json|undo\b)/.test(cmd);
  if (touchesCfg && !strictRO(cmd).ok) return { ok: false, why: __t('Runit protege su configuración, su política, su cola y su diario de cambios: no se modifican desde comandos') };
  if (readOnly()) { const r = strictRO(cmd); if (!r.ok) return { ok: false, why: `${__t("modo solo lectura: ")}${r.why}` }; }
  for (const p of pol.deny) if (matches(p, cmd, a)) return { ok: false, why: `${__t("en tu lista negra (")}${p})` };
  if (pol.allowOnly) for (const w of a.segs) if (!segMatchesAny(w, pol.allow, cmd)) return { ok: false, why: `${__t("no está en tu lista blanca (")}${base(w[0])})` };
  return { ok: true };
}
// ¿Todo el comando está aprobado de antemano (allow)? → se ejecuta sin preguntar.
function trusted(cmd) {
  const a = analyze(cmd), pol = load();
  return pol.allow.length > 0 && a.segs.length > 0 && !a.sub && !a.bg && a.segs.every(w => segMatchesAny(w, pol.allow, cmd));
}
// Texto para la IA: así no propone lo que va a ser bloqueado.
function promptNote() {
  const pol = load(), L = [];
  if (readOnly()) L.push('MODO SOLO LECTURA ACTIVO: Runit bloquea cualquier comando que no sea de solo lectura (ls, cat, grep, find sin -exec/-delete, git status/log/diff, df, du, ps…), sin redirecciones (>), sustituciones $(…), sudo ni intérpretes. No propongas nada que modifique, borre o instale; no intentes rodear el bloqueo. Si el usuario pide algo que modifica, explica que está en solo lectura y que puede desactivarlo él con /readonly off.');
  if (pol.deny.length) L.push('COMANDOS PROHIBIDOS por el usuario (se bloquean siempre; no los propongas): ' + pol.deny.join(' ; '));
  if (pol.allowOnly) L.push('LISTA BLANCA ESTRICTA: solo se pueden ejecutar comandos que encajen con: ' + pol.allow.join(' ; ') + '. Propón solo esos.');
  return L.join('\n');
}
module.exports = { load, save, check, trusted, strictRO, readOnly, promptNote, effective, P };
