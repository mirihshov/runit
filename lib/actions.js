'use strict';
const { safeCwd } = require('./cwd');
const { __t } = require('./i18n');
// Acciones de escritorio que la IA puede proponer (siempre con vista previa y permiso del usuario):
//   open <url|ruta>   → navegador predeterminado / aplicación predeterminada / explorador de archivos
//   copy <texto>      → portapapeles   (bloque ```copy para varias líneas)
//   notify T | M | progress=60 | log=… | button=Etiqueta:log|copy|open=https://…   → notificación rica (progreso, log, botones)
// Nada pasa por una shell: se lanza el programa del sistema con argumentos separados.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawn, spawnSync } = require('child_process');
const { expand, clip } = require('./ui');
const { classify } = require('./safety');
const { P } = require('./config');

const MAX_ACTIONS = 8;
const isWSL = () => { try { return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8')); } catch { return false; } };
const hasBin = c => spawnSync('sh', ['-c', 'command -v "$1" >/dev/null 2>&1', 'sh', c]).status === 0;
const gui = () => process.platform === 'darwin' || isWSL() || !!(process.env.DISPLAY || process.env.WAYLAND_DISPLAY);

// ── lectura de las acciones que propone la IA ──
function extractActions(text) {
  const L = [];
  for (const m of String(text).matchAll(/```(rit|copy)[^\n]*\n([\s\S]*?)```/g)) {
    if (m[1] === 'copy') { if (m[2].trim()) L.push({ type: 'copy', arg: m[2].replace(/\r/g, '').replace(/\n$/, '') }); continue; }
    for (const raw of m[2].replace(/\r/g, '').split('\n')) {
      const l = raw.trim(); if (!l || l.startsWith('#')) continue;
      const k = l.match(/^(open|abrir|copy|copiar|notify|notificar|nota|note|recordar)\s+([\s\S]+)$/i); if (!k) continue;
      const v = /^(open|abrir)$/i.test(k[1]) ? 'open' : /^(copy|copiar)$/i.test(k[1]) ? 'copy' : /^(nota|note|recordar)$/i.test(k[1]) ? 'note' : 'notify';
      L.push({ type: v, arg: v === 'copy' ? k[2].replace(/\\n/g, '\n') : k[2].trim() });
    }
  }
  return L.slice(0, MAX_ACTIONS);
}

// ── evaluación de riesgo ──
const EXEC_EXT = /\.(sh|bash|zsh|fish|command|desktop|appimage|run|bin|exe|msi|bat|cmd|ps1|vbs|jar|app|pkg|dmg|deb|rpm|scpt|workflow|jnlp|lnk|reg|pl|rb)$/i;
// Extensiones de archivo habituales: "informe.pdf" (si no existe) es un archivo que falta, no el dominio "informe.pdf".
const FILE_EXT = /\.(txt|pdf|md|markdown|docx?|xlsx?|pptx?|odt|ods|png|jpe?g|gif|svg|webp|bmp|ico|mp3|mp4|mkv|avi|mov|wav|flac|zip|tar|gz|tgz|7z|rar|json|csv|xml|html?|css|js|ts|jsx|tsx|py|sh|log|conf|cfg|ini|ya?ml|toml|rs|go|c|h|cpp|java|rb|php|sql|iso|img|bin|deb|rpm)$/i;
const unquote = s => s.trim().replace(/^[`'"<]+|[`'">]+$/g, '');

function parseTarget(arg) {
  const t = unquote(arg);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(t) || /^(mailto|javascript|data|file|vbscript|tel|sms|intent):/i.test(t)) return { kind: 'url', raw: t };
  if (!/^[~./]/.test(t) && /^[\w-]+(\.[\w-]+)+(:\d+)?([/?#]|$)/.test(t) && !fs.existsSync(path.resolve(safeCwd(), expand(t))) && !(FILE_EXT.test(t) && !t.includes('/'))) return { kind: 'url', raw: 'https://' + t };
  return { kind: 'path', raw: t };
}

// Devuelve el elemento de la vista previa: { cmd, lvl, why, aff, tag, act } o { blocked }.
function inspectAction(a) {
  if (a.type === 'note') {
    const t = String(a.arg || '').replace(/\s+/g, ' ').trim();
    if (!t) return { blocked: __t('nota vacía') };
    if (t.length > 500) return { blocked: __t('máximo 500 caracteres por nota') };
    if (notesHave(t)) return { blocked: __t('ya estaba guardada') };
    return { cmd: `${__t('recordar: ')}${clip(t, 120)}`, lvl: 1, why: [], aff: [`${__t('archivo: ')}~/.rit/RIT.md`], tag: __t('◐ preferencia'), act: { type: 'note', note: t } };
  }
  if (a.type === 'open') {
    const tg = parseTarget(a.arg);
    if (tg.kind === 'url') {
      let u; try { u = new URL(tg.raw); } catch { return { blocked: `${__t("dirección no válida: ")}${clip(a.arg, 60)}` }; }
      if (!/^https?:$/.test(u.protocol)) return { blocked: `${__t("solo se abren enlaces http/https (no \"")}${u.protocol}")` };
      if (u.href.length > 2048) return { blocked: __t('enlace demasiado largo') };
      const why = [], danger = [];
      if (u.username || u.password) danger.push(__t('el enlace lleva usuario/contraseña (suele ser una suplantación)'));
      if (/(^|\.)xn--/.test(u.hostname)) danger.push(__t('dominio con caracteres especiales (posible suplantación)'));
      if (/^\d+\.\d+\.\d+\.\d+$|^\[/.test(u.hostname)) why.push(__t('dirección IP'));
      return { cmd: `${__t("abrir en el navegador  ")}${u.href}`, lvl: danger.length ? 2 : 1, why: [...why, ...danger], aff: [`${__t("dominio: ")}${u.hostname}${u.port ? ':' + u.port : ''}`], tag: __t('◐ abre el navegador'), act: { type: 'open', target: u.href, url: true } };
    }
    const p = path.resolve(safeCwd(), expand(tg.raw));
    if (!fs.existsSync(p)) return { blocked: `${__t("no existe: ")}${clip(tg.raw, 60)}` };
    let st; try { st = fs.statSync(p); } catch { return { blocked: `${__t("no se puede leer: ")}${clip(tg.raw, 60)}` }; }
    const dir = st.isDirectory(), execish = !dir && (EXEC_EXT.test(p) || (st.mode & 0o111) !== 0);
    return { cmd: `${__t("abrir ")}${dir ? __t('carpeta') : __t('archivo')}  ${p}`, lvl: execish ? 2 : 1, why: execish ? [__t('podría EJECUTARSE al abrirlo (programa/script)')] : [], aff: [dir ? __t('se abre en el explorador de archivos') : __t('se abre con su aplicación predeterminada')], tag: __t('◐ abre una aplicación'), act: { type: 'open', target: p } };
  }
  if (a.type === 'copy') {
    const t = a.arg; if (t.length > 20000) return { blocked: __t('el texto a copiar supera 20000 caracteres') };
    const bad = t.split('\n').some(l => l.trim() && classify(l.trim()).lvl === 2);
    const lines = t.split('\n');
    return { cmd: `${__t("copiar al portapapeles  (")}${t.length}${__t(" caracteres)")}`, lvl: bad ? 2 : 1, why: bad ? [__t('el texto contiene un comando peligroso: ¡no lo pegues sin leerlo!')] : [], aff: lines.slice(0, 4).map(l => clip(l, 70)).concat(lines.length > 4 ? [`… +${lines.length - 4}${__t(" líneas")}`] : []), tag: __t('◐ sobrescribe el portapapeles'), act: { type: 'copy', text: t } };
  }
  if (a.type === 'notify') {
    const N = require('./notify'), spec = N.check(N.parse(a.arg));
    const extra = [spec.progress != null ? `${N.bar(spec.progress)} ${spec.progress}%` : '', spec.log ? 'log: ' + clip(spec.log.split('\n').pop(), 50) : '', spec.buttons.length ? __t('botones: ') + spec.buttons.map(b => b.label).join(' · ') : ''].filter(Boolean);
    return { cmd: `${__t("notificación  ")}${clip(spec.title, 50)}${spec.msg !== spec.title ? ' · ' + clip(spec.msg, 60) : ''}`, lvl: 0, why: [], aff: extra, tag: __t('○ sin riesgo'), act: { type: 'notify', spec } };
  }
  return { blocked: __t('acción desconocida') };
}

// ── ejecución (multiplataforma: macOS, Linux con escritorio, WSL) ──
function launch(cmd, args) {
  return new Promise(res => {
    let done = false; const fin = r => { if (!done) { done = true; res(r); } };
    let c; try { c = spawn(cmd, args, { detached: true, stdio: 'ignore' }); } catch (e) { return fin({ code: 1, err: e.message }); }
    c.on('error', e => fin({ code: 1, err: e.code === 'ENOENT' ? `${__t("no encuentro \"")}${cmd}"` : e.message }));
    c.on('exit', code => fin(code ? { code, err: `${cmd}${__t(" terminó con código ")}${code}` } : { code: 0 }));
    setTimeout(() => { c.unref(); fin({ code: 0 }); }, 1500);      // el navegador sigue vivo: se da por lanzado
  });
}

async function openTarget(target, url) {
  if (process.platform === 'darwin') return launch('open', [target]);
  if (isWSL()) {
    if (hasBin('wslview')) return launch('wslview', [target]);
    if (url) return launch('powershell.exe', ['-NoProfile', '-Command', `Start-Process '${target.replace(/'/g, "''")}'`]);
    const w = spawnSync('wslpath', ['-w', target], { encoding: 'utf8' }).stdout.trim();
    return launch('explorer.exe', [w || target]);
  }
  if (process.platform !== 'linux') return { code: 1, err: __t('sistema no soportado (macOS, Linux y WSL)') };
  if (!gui()) return { code: 1, err: __t('no hay entorno gráfico en esta sesión (¿SSH o terminal sin escritorio?)') };
  const opener = ['xdg-open', 'gio'].find(hasBin);
  if (!opener) return { code: 1, err: __t('no encuentro xdg-open (instala xdg-utils)') };
  return launch(opener, opener === 'gio' ? ['open', target] : [target]);
}

function copyText(text) {
  const tries = [];
  if (process.platform === 'darwin') tries.push(['pbcopy', []]);
  else if (isWSL()) tries.push(['clip.exe', []]);
  else { if (process.env.WAYLAND_DISPLAY) tries.push(['wl-copy', []]); if (process.env.DISPLAY) tries.push(['xclip', ['-selection', 'clipboard']], ['xsel', ['--clipboard', '--input']]); }
  for (const [c, a] of tries) {
    if (!hasBin(c)) continue;
    const r = spawnSync(c, a, { input: text, stdio: ['pipe', 'ignore', 'ignore'], timeout: 4000 });
    if (r.status === 0) return { code: 0 };
  }
  if (process.stdout.isTTY) {                                          // último recurso: OSC 52 (funciona por SSH si la terminal lo permite)
    const seq = `\x1b]52;c;${Buffer.from(text).toString('base64')}\x07`;
    process.stdout.write(process.env.TMUX ? `\x1bPtmux;\x1b${seq}\x1b\\` : seq);
    return { code: 0, note: __t('enviado con OSC 52: depende de que tu terminal lo permita (en tmux: set -g set-clipboard on)') };
  }
  return { code: 1, err: __t('no hay portapapeles disponible (instala wl-clipboard o xclip)') };
}

// Devuelve { code, err?, note? }
// Las notas (~/.rit/RIT.md) son las preferencias que la IA sigue en cada petición.
function notesHave(t) {
  try { return fs.readFileSync(P.notes, 'utf8').split('\n').some(l => l.replace(/^- /, '').trim().toLowerCase() === t.toLowerCase()); }
  catch { return false; }
}
async function runAction(act) {
  if (act.type === 'note') {
    const t = String(act.note || act.arg || '').replace(/\s+/g, ' ').trim();
    if (!t || notesHave(t)) return { code: 0, note: __t('ya estaba guardada') };
    fs.mkdirSync(path.dirname(P.notes), { recursive: true });
    fs.appendFileSync(P.notes, `- ${t}\n`, { mode: 0o600 });
    return { code: 0, note: __t('preferencia guardada · la IA la seguirá en cada petición') };
  }
  if (act.type === 'open') return openTarget(act.target, act.url);
  if (act.type === 'copy') return copyText(act.text);
  if (act.type === 'notify') return require('./notify').send(act.spec);
  return { code: 1, err: __t('acción desconocida') };
}

module.exports = { extractActions, inspectAction, runAction, parseTarget, openTarget, copyText };
