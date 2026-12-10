# Comandos

Los comandos se ejecutan dentro de la shell de Runit, con el prefijo `/` (se cambia con `/set prefix`). Desde tu terminal, usa el mismo nombre con `--`: `rit --set maxTokens 4096`. Los comandos con uso muestran sus argumentos entre corchetes; `|` separa las opciones.

La shell tiene un menú: escribe `/` y elige un comando con las flechas. `rit /` y `rit -` hacen lo mismo desde la terminal.

| Command | Usage | Description |
| --- | --- | --- |
| `/accent` | `[#rrggbb | nombre | reset]` | color de acento en HEX: logo, marcos y etiquetas (/accent #ff8800) |
| `/api` | `provider|url|key|model|body <valor>` | clave, url, proveedor y modelo |
| `/clear` |  | limpia pantalla y contexto |
| `/colors` |  | comprobar los colores y el sombreado de tu terminal |
| `/commit` |  | propone un mensaje de commit para lo que hay en staging |
| `/config` |  | ver configuración |
| `/copy` | `<texto>` | copiar texto al portapapeles |
| `/ctx` | `[full | pregunta]` | ver todo lo que se envía a la IA y cuántos tokens ocupa |
| `/docs` | `[consulta]` | fuentes de documentación · /docs <consulta> prueba qué se recuperaría |
| `/doctor` | `[--dry-run]` | diagnóstico de la instalación con reparaciones · --dry-run solo lista |
| `/exit` |  | salir |
| `/explica` | `<comando>` | explica un comando sin ejecutarlo |
| `/fetch` |  | resumen del sistema · /fetch runit\|fastfetch\|custom cambia la fuente |
| `/fix` | `[pista]` | lee la terminal, explica el último error y propone el arreglo |
| `/help` |  | ayuda · /help <comando> da detalle |
| `/home` |  | panel de inicio · init (crea home.json) · check · modules |
| `/lang` | `[es|en|eo]` | idioma de la interfaz: es \| en \| eo |
| `/local` |  | buscar y usar un modelo local (Ollama, llama.cpp, vLLM) |
| `/log` |  | comandos ejecutados / denegados |
| `/menu` |  | menú de comandos: elige uno (↑↓, escribe para filtrar, enter) |
| `/mode` | `[auto|chat|cmd|agent]` | auto · chat · cmd · agent (cómo responde la IA) |
| `/models` | `[filtro|all]` | elegir modelo de tu API |
| `/note` | `<texto>` | guarda una preferencia permanente para la IA |
| `/notes` | `[edit]` | ver o editar las notas permanentes |
| `/notify` | `<Título | mensaje | opciones>` | notificación rica: progreso, log y botones |
| `/open` | `<url|ruta>` | abrir una URL, archivo o carpeta con la aplicación predeterminada |
| `/plugins` |  | lista de plugins cargados |
| `/policy` | `[deny|allow add|rm <patrón> | allowonly on|off | test <cmd> | edit]` | listas negra y blanca de comandos (/policy deny add rm) |
| `/prompt` | `[identidad|base|auto|chat|cmd|agent] [show|set|edit|reset]` | ver o editar el prompt de la IA (identidad fija + base + modo) |
| `/promptmark` |  | marcador del prompt: ▓▒░, un icono de Nerd Font o uno propio · /promptmark <valor> |
| `/promptmode` |  | cambia el prompt: runit · ps1 · starship (sin reinstalar) |
| `/queue` | `[add <texto> | run [nº] | rm <nº> | move <nº> <pos> | edit <nº> <texto> | clear [all]]` | cola de tareas pendientes: add · run · rm · move · clear |
| `/readonly` | `[on|off]` | modo solo lectura: nada de rm, dd, mkfs… (on \| off) |
| `/rec` |  | terminal grabada: Runit puede leer lo que pasó en ella |
| `/redo` | `[nº]` | rehacer lo que acabas de deshacer |
| `/resume` | `<archivo> [enfoque]` | resume un archivo grande (texto, PDF o Word) por trozos · /resume <archivo> [enfoque] |
| `/sandbox` | `[auto|strict|off|test]` | aislamiento real con bubblewrap en solo lectura (auto \| strict \| off \| test) |
| `/schedule` | `add "<cuándo>" "<tarea>" | list | run <id> | log <id> | rm <id>` | tareas programadas con systemd (solo lectura, desatendidas) |
| `/set` | `[ajuste valor]` | cambiar ajustes (/help set) |
| `/setup` |  | asistente de configuración: idioma, sistema, clave, modelo, tema, prompt, Nerd Font y resumen |
| `/guia` |  | guía de instalación de tu sistema · /guia list · /guia arch |
| `/shell` | `[on|off]` | modo terminal on/off |
| `/splash` |  | repetir la pantalla de carga |
| `/term` | `[on|off|auto]` | leer la terminal: ver lo que se enviaría · on\|off\|auto |
| `/tokens` |  | consumo de tokens: última petición, sesión y tamaño del contexto |
| `/undo` | `[nº | list | show | redo | clear]` | deshacer los cambios de la última acción (list · show · redo) |
| `/yes` | `[on|off]` | aceptar todo: ejecutar sin preguntar lo que no sea peligroso |

Los flags de `rit` están en [Primeros pasos](getting-started.md#flags-útiles).
