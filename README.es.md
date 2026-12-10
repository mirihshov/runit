<p align="center">
  <img src="assets/runit_Imagotipo.png" alt="Runit" width="340">
</p>

<h3 align="center">Un asistente de IA para tu terminal.</h3>
<p align="center">Haz preguntas, ejecuta comandos e investiga, siempre con tu permiso.</p>

<p align="center">
  <img src="https://img.shields.io/badge/versión-1.0.0--beta.10-10baba" alt="Versión 1.0.0-beta.10">
  <img src="https://img.shields.io/badge/licencia-GPL--3.0-10baba" alt="Licencia GPL-3.0">
  <img src="https://img.shields.io/badge/node-%3E%3D18-10baba" alt="Node 18 o superior">
  <img src="https://img.shields.io/badge/dependencias-0-10baba" alt="Sin dependencias">
</p>

<p align="center">
  <a href="#instalación">Instalación</a> · <a href="#inicio-rápido">Inicio rápido</a> · <a href="#funciones">Funciones</a> ·
  <a href="#seguridad">Seguridad</a> · <a href="#configuración">Configuración</a> · <a href="#licencia">Licencia</a>
</p>

<p align="center"><sub><a href="README.md">English</a> · <b>Español</b></sub></p>

<p align="center">
  <img src="assets/terminal.png" alt="Runit funcionando en una terminal" width="760">
</p>

Runit es un asistente de línea de comandos. Escribes una pregunta en lenguaje natural y responde. Si pides una tarea, propone los comandos, muestra qué hará cada uno, y los ejecuta solo cuando confirmas. Funciona con OpenAI, Anthropic o cualquier modelo en tu propia máquina.

## Instalación

Requisitos: **Node.js 18 o superior**. Runit no tiene dependencias de npm.

### Desde npm (recomendado)

Instala Runit globalmente:

```sh
npm install -g rit-runit
```

Después, ejecútalo con:

```sh
rit
```

Para actualizar a la última versión:

```sh
npm update -g rit-runit
```

Paquete: [rit-runit en npm](https://www.npmjs.com/package/rit-runit)

### Instalación manual

Descarga y extrae el código fuente:

```sh
tar -xzf rit-runit-<versión>.tar.gz && cd rit-runit
./install.sh
```

El instalador enlaza el comando `rit` en `~/.local/bin`, revisa tu `PATH` y abre el asistente de configuración si lo ejecutas desde una terminal interactiva. Usa `./install.sh --no-setup` para omitirlo.

También puedes instalarlo globalmente desde la carpeta del proyecto:

```sh
npm install -g .
```

## Inicio rápido

```sh
rit --setup                      # idioma, sistema, clave de la API, modelo, tema, prompt, Nerd Font y resumen
rit "lista los archivos más grandes"
rit /                            # navega los comandos con las flechas
rit --shell                      # abre la shell de Runit
rit --doctor                     # revisa la instalación
```

Dentro de la shell, `/` abre el menú de comandos, `Tab` completa, y todo lo que no es un comando va al asistente.

## Funciones

- **Preguntas y comandos.** Las preguntas reciben respuesta. Las peticiones de acción reciben una vista previa con su nivel de riesgo. No se ejecuta nada hasta que confirmas.
- **Modo agente.** Runit investiga con comandos de solo lectura, lee la salida, y sigue hasta poder responder.
- **Deshacer y rehacer.** `rit --undo` revierte el último cambio que hizo, y `rit --redo` lo restaura.
- **Cola de tareas.** `rit -q "…"` deja una tarea para después.
- **Proveedores.** OpenAI y Anthropic, o modelos locales con Ollama, llama.cpp o vLLM.
- **Shell.** `rit --shell` (o `rit /shell`) abre una terminal con autocompletado, vista previa en vivo, prompt configurable, y pegado de varias líneas.
- **Temas y panel.** Colores, marcos, el panel de inicio y el prompt se editan en `~/.rit/home.json`. Nueve temas incluidos.
- **Resumen al abrir.** Muestra el resumen del sistema de Runit, tu `fastfetch`, o el comando que elijas.
- **Idiomas.** Español, inglés y esperanto. Se cambian con `/lang`.
- **Plugins.** Coloca un archivo `.js` en `plugins/` o en `~/.rit/plugins/` para añadir comandos.
- **Archivos grandes.** `/resume <archivo> [enfoque]` resume textos, PDF y Word que no caben en una petición, por trozos, con caché local (el PDF necesita `pdftotext`).
- **Tareas programadas.** `/schedule add "0 9 * * 1-5" "tarea"` ejecuta tareas de solo lectura con timers de systemd de usuario (Linux).
- **Doctor con reparaciones.** `rit --doctor` revisa la instalación y ofrece arreglar lo que es seguro, con tu confirmación. `--dry-run` solo lista las reparaciones.
- **Markdown.** Las respuestas se muestran con tablas, listas, citas y bloques de código con marco. Se desactiva con `/set markdown off`.

## Modos

| Modo | Qué hace |
| --- | --- |
| `auto` (por defecto) | Responde preguntas y propone comandos cuando pides una acción. |
| `chat` | Solo responde. Nunca propone comandos. |
| `cmd` | Trata la petición como un comando para ejecutar. |
| `agent` | Investiga con comandos de solo lectura antes de responder. |

Se cambia con `rit -c "…"`, `rit -a "…"`, `rit -x "…"` o `/mode`.

## Flags frecuentes

| Flag | Efecto |
| --- | --- |
| `-y` | Acepta los comandos propuestos (los peligrosos siguen pidiendo confirmación). |
| `-r` | Solo lectura en esta llamada. |
| `-t` | Incluye lo que hay en tu terminal. |
| `-n` | Empieza sin contexto previo. |
| `-q "…"` | Pone la tarea en cola. |
| `--fix` | Lee la terminal y arregla el último error. |
| `--open <url>` / `--copy <texto>` | Abre una página o copia un texto. |
| `--undo` / `--redo` | Revierte o restaura el último cambio. |
| `--models` | Elige el modelo. |
| `--api key <clave>` | Guarda la clave de la API. |
| `--home`, `--doctor`, `--setup`, `--update`, `--version` | Configuración, diagnóstico, asistente, comprobación de versión. |

Cualquier comando de la shell también funciona desde la terminal como `rit --<comando>`. Usa `rit -h` para la lista completa.

## Seguridad

- **Vista previa antes de actuar.** Cada comando propuesto muestra qué toca y si se puede deshacer.
- **Niveles de riesgo.** Los comandos se clasifican como de solo lectura, que modifican, o peligrosos. Los peligrosos siempre piden confirmación.
- **Sandbox de solo lectura.** En modo de solo lectura Runit puede ejecutar comandos dentro de [bubblewrap](https://github.com/containers/bubblewrap) si está instalado, así el kernel bloquea las escrituras además del filtro de Runit. `/sandbox strict` no ejecuta nada si bubblewrap falta.
- **Bloques de código verificados.** Los bloques de shell se revisan con `bash -n` antes de mostrarse. Un bloque con error de sintaxis no se muestra; Runit pide al modelo una versión corregida.
- **Modelos locales.** Con un proveedor local, tus preguntas y respuestas se quedan en tu máquina.

## Configuración

Runit guarda sus ajustes en `~/.rit/`:

- `config.json`: proveedor, modelo, idioma y el resto de valores de `/set`.
- `home.json`: el panel de inicio, los temas, el prompt y el resumen.
- `RIT.md`: preferencias que el asistente sigue en cada petición. Se editan con `/notes`.

El prompt tiene tres modos: `runit` (por defecto), `ps1` (plantilla estilo bash) y `starship`.

```sh
rit --home set prompt.mode ps1
rit --home set colors.key #10baba
rit --promptmark 🚀
```

### Modelos locales

```sh
/api provider ollama      # o llamacpp, vllm
/api model llama3.2
```

### Autocompletado (bash)

`./install.sh` añade la línea de autocompletado a `~/.bashrc`. Después, `rit /se` más Tab completa a `rit /set`, y pulsar Tab dos veces muestra las coincidencias.

## Pruebas

```sh
npm test
```

La suite usa `node:test` y cubre la verificación, los reintentos, el autocompletado, el prompt, el panel, los temas, las acciones, las traducciones y la propia sesión.

## Documentación

La documentación completa está en [`docs/es`](docs/es/index.md) (español) y [`docs/en`](docs/en/index.md) (inglés).

Consulta [CHANGELOG.md](CHANGELOG.md) para las notas de la versión.

## Licencia

Runit es software libre, distribuido bajo la [GNU General Public License v3.0](LICENSE) (GPL-3.0-only).


Runit apoya al pueblo palestino 🇵🇸
