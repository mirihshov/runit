'use strict';
const { safeCwd } = require('./cwd');
const { __t } = require('./i18n');
// Resumen del entorno que se envía con cada petición: sistema, herramientas, carpeta, proyecto y git.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { cfg } = require('./config');

const git = a => { const r = spawnSync('git', a, { encoding: 'utf8', timeout: 1500 }); return r.status === 0 ? r.stdout.trim() : ''; };
const TOOLS = ['git', 'node', 'npm', 'pnpm', 'yarn', 'bun', 'python3', 'pip', 'pipx', 'uv', 'cargo', 'go', 'java', 'mvn', 'gradle', 'docker', 'podman', 'kubectl',
  'make', 'cmake', 'gcc', 'clang', 'curl', 'wget', 'jq', 'rg', 'fd', 'fzf', 'tmux', 'ssh', 'rsync', 'zip', 'unzip', 'tar', '7z', 'ffmpeg', 'systemctl', 'tldr', 'man'];

// Lo que no cambia durante la sesión se calcula una vez: distro, gestor de paquetes, herramientas instaladas.
let STATIC = null;
function statics() {
  if (STATIC) return STATIC;
  let distro = '', pm = '';
  try {
    const o = fs.readFileSync('/etc/os-release', 'utf8'), g = k => (o.match(new RegExp('^' + k + '="?([^"\\n]*)', 'm')) || [])[1] || '';
    distro = g('PRETTY_NAME'); const ids = (g('ID') + ' ' + g('ID_LIKE')).toLowerCase();
    pm = /debian|ubuntu|mint|pop|kali/.test(ids) ? 'apt' : /fedora|rhel|centos|rocky|alma/.test(ids) ? 'dnf' : /arch|manjaro|endeavour|cachy/.test(ids) ? 'pacman'
      : /suse/.test(ids) ? 'zypper' : /alpine/.test(ids) ? 'apk' : /void/.test(ids) ? 'xbps' : /nixos/.test(ids) ? 'nix' : '';
  } catch {}
  if (os.platform() === 'darwin') { distro = 'macOS'; pm = 'brew'; }
  const r = spawnSync('sh', ['-c', 'for t; do command -v "$t" >/dev/null 2>&1 && printf "%s " "$t"; done', 'sh', ...TOOLS], { encoding: 'utf8', timeout: 3000 });
  return STATIC = { distro, pm, tools: (r.stdout || '').trim().split(/\s+/).filter(Boolean) };
}

// Qué tipo de proyecto es la carpeta actual (por sus archivos de configuración).
function project(cwd) {
  const has = f => fs.existsSync(path.join(cwd, f)), L = [];
  try {
    if (has('package.json')) {
      const j = JSON.parse(fs.readFileSync(path.join(cwd, 'package.json'), 'utf8'));
      const pmn = has('pnpm-lock.yaml') ? 'pnpm' : has('yarn.lock') ? 'yarn' : has('bun.lockb') || has('bun.lock') ? 'bun' : 'npm';
      L.push(`node (${pmn}) · ${j.name || 'sin nombre'}${j.version ? ' v' + j.version : ''} · scripts: ${Object.keys(j.scripts || {}).slice(0, 8).join(', ') || __t('ninguno')} · ${Object.keys({ ...j.dependencies, ...j.devDependencies }).length} dependencias`);
    }
  } catch {}
  if (has('pyproject.toml') || has('requirements.txt') || has('setup.py')) L.push('python' + (has('uv.lock') ? ' (uv)' : has('poetry.lock') ? ' (poetry)' : ''));
  if (has('Cargo.toml')) L.push('rust (cargo)');
  if (has('go.mod')) L.push('go');
  if (has('pom.xml') || has('build.gradle') || has('build.gradle.kts')) L.push('java/kotlin');
  if (has('Makefile')) {
    try { const t = [...fs.readFileSync(path.join(cwd, 'Makefile'), 'utf8').matchAll(/^([A-Za-z0-9_.-]+):(?!=)/gm)].map(m => m[1]).filter(x => !x.startsWith('.')); if (t.length) L.push('make: ' + [...new Set(t)].slice(0, 8).join(', ')); } catch {}
  }
  if (['Dockerfile', 'docker-compose.yml', 'docker-compose.yaml', 'compose.yaml', 'compose.yml'].some(has)) L.push('docker');
  return L;
}

function snapshot() {
  const cwd = safeCwd(), st = statics();
  const L = [`ENTORNO — Sistema: ${st.distro || os.platform()} (${os.platform()} ${os.release()}, ${os.arch()}), shell: ${process.env.SHELL || 'desconocida'}, usuario: ${os.userInfo().username}${st.pm ? `, gestor de paquetes: ${st.pm}` : ''}.`,
    `Fecha: ${new Date().toString().slice(0, 24)}. Directorio actual: ${cwd}`];
  if (!cfg.context) return L.join('\n');
  if (st.tools.length) L.push(`Instalado: ${st.tools.join(' ')}`);
  try {
    const all = fs.readdirSync(cwd, { withFileTypes: true }).filter(d => !d.name.startsWith('.') || d.name === '.git')
      .map(d => d.name + (d.isDirectory() ? '/' : '')).sort();
    L.push(`Contenido (${all.length}): ${all.slice(0, 40).join('  ')}${all.length > 40 ? `  … +${all.length - 40}${__t(" más")}` : ''}`);
  } catch {}
  const pr = project(cwd); if (pr.length) L.push('Proyecto: ' + pr.join(' | '));
  const br = git(['symbolic-ref', '--short', '-q', 'HEAD']) || (git(['rev-parse', '--short', 'HEAD']) && 'HEAD desacoplado');
  if (br) {
    const stt = git(['status', '--short']).split('\n').filter(Boolean), log = git(['log', '--oneline', '-3']);
    L.push(`Git: rama ${br} · ${stt.length ? stt.length + ' cambio(s):\n' + stt.slice(0, 12).join('\n') + (stt.length > 12 ? '\n…' : '') : 'limpio'}${log ? '\nÚltimos commits:\n' + log : ''}`);
  }
  return L.join('\n');
}

module.exports = { snapshot };
