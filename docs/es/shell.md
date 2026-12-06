# Shell

`rit --shell` (o `rit /shell`) abre la shell de Runit. Es una terminal donde:

- una línea que es un comando se ejecuta como comando (`ls`, `git status`…);
- una línea que no es un comando va al asistente;
- `/` inicia un comando interno.

`rit --ia` abre la misma shell en modo asistente, donde cada línea va al asistente.

## El menú de comandos

Escribe `/` y aparece una lista debajo del prompt con los comandos y sus descripciones. Escribe más letras para filtrar. Cuando solo queda un comando, su uso y su descripción completa aparecen como vista previa. `Tab` completa el comando resaltado.

Desde tu terminal, `rit /` abre el mismo menú, y `rit -` abre los flags. `rit /set` (un nombre exacto) ejecuta el comando directamente.

## Autocompletado en bash

`./install.sh` añade esta línea a `~/.bashrc`:

```sh
eval "$(rit --completion bash)"
```

Después, `rit /se` más `Tab` completa a `rit /set`, y pulsar `Tab` dos veces lista las coincidencias. El autocompletado consulta a `rit` cada vez, así que siempre coincide con los comandos que tienes.

Quítalo con `rit --completion bash --uninstall`. Compruébalo con `rit --completion status`.

## Pegar varias líneas

Cuando pegas más de una línea, se muestran como un bloque bajo un solo prompt y esperan a `Enter`. Al pulsar `Enter` se ejecutan en orden, cada una con su salida. Si escribes algo antes de `Enter`, se ejecuta después del pegado.

Una línea que escribes a mano sin `Enter` no se envía.

## Prompt

El prompt tiene tres modos, que se eligen en `home.json` con `prompt.mode` o con `/promptmode`:

| Modo | Aspecto |
| --- | --- |
| `runit` (por defecto) | Un marco con la hora, el código de salida, el equipo y la ruta, y un marcador en la segunda línea. |
| `ps1` | Una plantilla estilo bash (`usuario@equipo:ruta$`) en el color de acento. Se edita en `prompt.ps1`. |
| `starship` | La salida de `starship prompt`. Si `starship` no está instalado, usa el modo `runit`. |

El marcador de la segunda línea es `▓▒░` por defecto. Cámbialo con `/promptmark`: elige un icono de Nerd Font de la lista o escribe el tuyo, de hasta ocho caracteres. Los iconos de Nerd Font solo se ven si tu terminal usa esa fuente.

`prompt.marks` elige un marcador según el tipo de proyecto. Runit mira los archivos de la carpeta actual (`.git`, `package.json`, `pyproject.toml`, `Cargo.toml`, `go.mod`, `Dockerfile`) y usa la primera coincidencia:

```json
"prompt": {
  "marks": { "node": "\ue718", "git": "\ue0a0", "default": "▓▒░" }
}
```

El lenguaje de las plantillas, con sus escapes, está descrito en los comentarios de `lib/prompt.js`.

## Resumen al abrir

Con `fetch.show` en `start`, la shell muestra un resumen al abrirse. Escribe `/fetch` para verlo otra vez, o `/fetch runit`, `/fetch fastfetch` o `/fetch custom` para mostrarlo desde una fuente concreta. Ver [Configuración](configuration.md#resumen-al-abrir).

## Salir

Escribe `exit`, `quit` o `/quit`. También sale `Ctrl+C` pulsado dos veces.
