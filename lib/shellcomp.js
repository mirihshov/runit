'use strict';
// Autocompletado para la shell (bash): Tab completa el comando interno y, con Tab doble, lista las coincidencias.
// El script le pregunta a «<nombre> --complete» en cada Tab: siempre refleja comandos, flags y prefijo actuales.
const { registry } = require('./commands');
const { FLAGS } = require('./picker');
const fs = require('fs'), os = require('os'), path = require('path');
const { NAME, prefix } = require('./names');

// Candidatos para la palabra «cur» (el prefijo escrito), con la palabra anterior «prev».
function candidates(prev = '', cur = '') {
  const P = prefix();
  const cmd = prev.startsWith(P) && registry.has(prev.slice(P.length)) ? registry.get(prev.slice(P.length)) : null;
  if (cmd && !cur.startsWith(P) && !cur.startsWith('-')) return (cmd.args || []).filter(a => a.startsWith(cur));
  if (cur.startsWith(P)) {
    return [...registry.values()].filter(c => !c.alias).map(c => c.name).sort((a, b) => a.localeCompare(b))
      .map(n => P + n).filter(n => n.startsWith(cur));
  }
  if (cur.startsWith('-')) return FLAGS.map(f => f[0]).filter(f => f.startsWith(cur));
  return [];                                          // sin prefijo de Runit: que la shell siga con sus archivos
}

// Scripts por shell. bash y zsh pasan la línea anterior y la palabra actual a «rit --complete».
// fish muestra la lista mientras escribes (es su comportamiento nativo).
// Nota: bash está probado en un pseudo-terminal; zsh y fish están escritos pero sin probar en este entorno.
// El autocompletado se ofrece solo para bash (probado en pseudo-terminal).
function script(shell = 'bash') {
  if (shell !== 'bash') return `echo "--completion: solo bash (rit --completion bash)" >&2\n`;
  return `# Autocompletado de ${NAME} para bash (se consulta a ${NAME} en cada Tab: siempre al día)
_${NAME}_complete() {
  # Se lee la línea entera: bash parte las palabras en «:» (COMP_WORDBREAKS) y el prefijo «:» se perdería.
  local line="\${COMP_LINE:0:COMP_POINT}"
  local cur="\${line##* }" rest="\${line% *}"
  local prev="\${rest##* }" x r=()
  local IFS=$'\\n'
  for x in $(${NAME} --complete "$prev" "$cur" 2>/dev/null); do r+=("\${x##*:}"); done
  COMPREPLY=("\${r[@]}")
}
complete -o default -F _${NAME}_complete ${NAME}
`;
}

// Quita las líneas que añadió el instalador en ~/.bashrc. No toca nada más.
const MARK = '# Autocompletado de ' + NAME;
function stripBashrc() {
  const file = path.join(os.homedir(), '.bashrc');
  let lines; try { lines = fs.readFileSync(file, 'utf8').split('\n'); } catch { return false; }
  const out = []; let changed = false;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i] === MARK) { changed = true; i++; if (i < lines.length && lines[i].includes(`${NAME} --completion bash`)) continue; i--; continue; }
    out.push(lines[i]);
  }
  if (changed) fs.writeFileSync(file, out.join('\n'));
  return changed;
}
// Estado: si el .bashrc del usuario carga el autocompletado.
function status() {
  const home = os.homedir(), rd = f => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };
  return { bash: { ok: rd(path.join(home, '.bashrc')).includes(`${NAME} --completion bash`), where: '~/.bashrc' } };
}

module.exports = { candidates, script, stripBashrc, status };
