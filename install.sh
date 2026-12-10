#!/bin/sh
# Instala el comando «rit» en ~/.local/bin (enlace al rit.js de esta carpeta).
# Si venías de una identidad anterior (Way o MINIA), retira los enlaces «way», «chat» y «minia» que crearon aquellos instaladores.
set -e
dir=$(cd "$(dirname "$0")" && pwd)
bin="$HOME/.local/bin"
W=56                                  # ancho interior del marco (el marco mide W+2)

# Opciones: --shells bash elige qué shells configurar (por ahora, solo bash).
want=""
setup=1
while [ $# -gt 0 ]; do
  case "$1" in
    --shells)   want="${2:-}"; shift 2 ;;
    --shells=*) want="${1#--shells=}"; shift ;;
    --no-setup) setup=0; shift ;;
    -h|--help)  echo "uso: ./install.sh [--shells bash] [--no-setup]"; exit 0 ;;
    *)          echo "argumento desconocido: $1 (uso: ./install.sh [--shells bash] [--no-setup])"; exit 1 ;;
  esac
done
wanted() { [ -z "$want" ] && return 0; case ",$want," in *",$1,"*) return 0 ;; esac; return 1; }
case ",$want," in
  *,,*|,,*) ;;
  *) for w in $(echo "$want" | tr ',' ' '); do
       [ "$w" = bash ] || { echo "✖ --shells: «$w» no está soportado (por ahora, solo bash)"; exit 1; }
     done ;;
esac

# ── estilo Runit: acento #10baba, etiquetas ▓▒░, marco redondeado con sombra ░ ──
if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then
  A=$(node -e "process.stdout.write(require('$dir/lib/ui').fgRGB(...require('$dir/lib/ui').ACCENT))" 2>/dev/null)   # el mismo acento que el resto de Runit
  D='\033[2m'; B='\033[1m'; Y='\033[93m'; R='\033[0m'
  G1="${A}▓${R}"; G2="${A}▒${R}"; G3="${D}░${R}"
else
  A=''; D=''; B=''; Y=''; R=''; G1='▓'; G2='▒'; G3='░'
fi

# Ancho visible en caracteres (no bytes): usa una configuración regional UTF-8 si el sistema la tiene.
UTFLOC=$(locale -a 2>/dev/null | grep -iE '^(C\.UTF-?8|en_US\.UTF-?8)$' | head -1)
vlen() { printf '%s' "$1" | LC_ALL="${UTFLOC:-C}" wc -m | tr -d ' '; }
spaces() { n=$1; [ "$n" -lt 0 ] && n=0; printf '%*s' "$n" ''; }

# Fila del marco. El texto se mide SIN color; el color se aplica después, así no desajusta el borde.
row() {                                                  # row <texto> [símbolo] [color símbolo] [color texto]
  t="$1"; g="${2:-}"; gc="${3:-}"; tc="${4:-}"
  if [ -n "$g" ]; then plain="$g $t"; gout="$gc$g$R "; else plain="$t"; gout=""; fi
  pad=$(( W - 2 - $(vlen "$plain") ))
  printf '%b│%b %b%b%s%b%s %b│%b░\n' "$A" "$R" "$gout" "$tc" "$t" "$R" "$(spaces $pad)" "$A" "$R"
}
ok()    { row "$1" "✔" "$A"; }
warn()  { row "$1" "!" "$Y"; }
note()  { row "  $1" "" "" "$D"; }
blank() { row ""; }
section() {                                              # etiqueta de sección: ▓▒░ NOMBRE
  plain="▓▒░ $1"; pad=$(( W - 2 - $(vlen "$plain") ))
  printf '%b│%b %b %b%b%s%b %b%s%*s%b│%b░\n' "$A" "$R" "$G1$G2$G3" "" "$B" "$1" "$R" "" "" "$pad" "" "$A" "$R"
}
frame_top() {
  title=" Runit v$ver · instalación "
  fill=$(( W - $(vlen "$title") )); [ "$fill" -lt 1 ] && fill=1
  printf '%b╭─%b%b Runit%b %bv%s · instalación%b %b' "$A" "$R" "$B" "$R" "$D" "$ver" "$R" "$A"
  printf '%s╮%b\n' "$(printf '─%.0s' $(seq 1 $fill 2>/dev/null || true))" "$R"
}
frame_bottom() {
  printf '%b╰%s╯%b░\n' "$A" "$(printf '─%.0s' $(seq 1 $W 2>/dev/null || true))" "$R"
  printf ' %b%s%b\n' "$D" "$(printf '░%.0s' $(seq 1 $((W + 2)) 2>/dev/null || true))" "$R"
}
logo() {                                                # wordmark de la sesión, encima del marco
  command -v node >/dev/null 2>&1 || return 0
  art=$(RIT_DIR="$dir" node -e "process.stdout.write(require(process.env.RIT_DIR+'/lib/logo').render('text').map(l=>'  '+l).join('\\n')+'\\n')" 2>/dev/null) || return 0
  if [ -t 1 ] && [ -z "${NO_COLOR:-}" ]; then printf '\n%s\n\n' "$art"; else printf '\n%s\n\n' "$art" | sed 's/\x1b\[[0-9;]*m//g'; fi
}
fail() { printf '\n  %b!%b %s\n\n' "$Y" "$R" "$1"; exit 1; }

# 1) Node 18 o superior (Runit no tiene dependencias: solo Node).
command -v node >/dev/null 2>&1 || fail "no encuentro Node.js. Instálalo (18 o superior) y vuelve a ejecutar ./install.sh"
major=$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)
[ "$major" -ge 18 ] || fail "tienes Node $(node -v); Runit necesita Node 18 o superior"
ver=$(node -p "require('$dir/package.json').version" 2>/dev/null || echo '?')
nodev=$(node -v)

# 2) Enlace del comando y limpieza de instalaciones anteriores.
mkdir -p "$bin"
chmod +x "$dir/rit.js"
ln -sf "$dir/rit.js" "$bin/rit"
removed=''
for old in way chat minia; do
  l="$bin/$old"
  if [ -L "$l" ]; then
    case "$(basename "$(readlink "$l")")" in
      minia.js|way.js|rit.js) rm -f "$l"; removed="$removed $old" ;;
    esac
  fi
done

# 3) Qué shell y dónde añadir el PATH si hace falta.
case "$(basename "${SHELL:-/bin/sh}")" in
  zsh)  rc="$HOME/.zshrc" ;;
  bash) rc="$HOME/.bashrc" ;;
  *)    rc="$HOME/.profile" ;;
esac
shortbin=$(printf '%s' "$bin" | sed "s|^$HOME|~|")
shortrc=$(printf '%s' "$rc" | sed "s|^$HOME|~|")

# 4) Autocompletado de bash (idempotente). Limpia restos de versiones anteriores que añadían fish y zsh.
bashrc="$HOME/.bashrc"
if ! wanted bash; then
  comp_bash="omitido"
elif grep -qs 'rit --completion bash' "$bashrc" 2>/dev/null; then
  comp_bash="activo"
else
  printf '\n# Autocompletado de rit\neval "$(%s --completion bash)"\n' "$bin/rit" >> "$bashrc"
  comp_bash="añadido"
fi
rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/fish/completions/rit.fish" "$HOME/.zfunc/_rit" 2>/dev/null || true
zshrc="$HOME/.zshrc"
if grep -qs '^fpath=(~/.zfunc' "$zshrc" 2>/dev/null; then
  grep -v -e '^fpath=(~/.zfunc' -e '^# Autocompletado de rit$' "$zshrc" > "$zshrc.rit.tmp" && mv "$zshrc.rit.tmp" "$zshrc"
fi
# zsh expande ? y * antes de ejecutar rit: sin esto, «rit ¿qué ocupa esta carpeta?» falla con «no matches found».
# noglob desactiva la expansión solo para rit; así las preguntas no necesitan comillas.
if [ "$(basename "${SHELL:-}")" = zsh ] || [ -f "$zshrc" ]; then
  if ! grep -qs "alias rit='noglob rit'" "$zshrc" 2>/dev/null; then
    printf "\n# Runit: preguntas sin comillas en zsh\nalias rit='noglob rit'\n" >> "$zshrc"
    zsh_alias="añadido"
  else
    zsh_alias="activo"
  fi
fi

# 5) Resumen corto: logo, marco con lo que importa, y el siguiente paso.
logo
frame_top
blank
ok "rit en $shortbin"
ok "Node $nodev"
case ":$PATH:" in
  *":$bin:"*) ok "PATH listo" ;;
  *) warn "añade $shortbin al PATH" ;;
esac
ok "autocompletado bash: $comp_bash"
if [ -n "${zsh_alias:-}" ]; then ok "alias zsh (preguntas sin comillas): $zsh_alias"; fi
if [ -n "$removed" ]; then ok "retirados:$removed"; fi
blank
frame_bottom

# 6) Asistente de configuración. Solo en una terminal interactiva; si no, indica el siguiente paso.
if [ "$setup" = 1 ] && [ -t 0 ] && [ -t 1 ]; then
  printf '  %s configuración inicial · Enter mantiene cada valor\n\n' "$(printf '%s▓▒░\033[0m' "$A")"
  "$bin/rit" --setup || true
fi
if [ "$setup" = 1 ] && [ -t 0 ] && [ -t 1 ]; then :; else printf '  siguiente: %s --setup  (clave, modelo, tema y prompt)\n\n' "rit"; fi
