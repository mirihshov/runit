# Configuración

Runit guarda sus archivos en `~/.rit/`:

| Archivo | Qué guarda |
| --- | --- |
| `config.json` | Proveedor, modelo, idioma y todos los valores de `/set`. |
| `home.json` | El panel de inicio, los temas, el prompt y el resumen al abrir. |
| `RIT.md` | Preferencias permanentes que el asistente sigue en cada petición. Se editan con `/notes`. |
| `history` | Historial de comandos de la shell. |
| `policy.json` | Listas de comandos permitidos y bloqueados. Ver [Seguridad](security.md#5-listas-de-permitidos-y-bloqueados). |

## Ajustes con `/set`

Cambia un ajuste desde la shell, o desde tu terminal con `rit --set <nombre> <valor>`. Los ajustes con lista muestran las opciones si omites el valor.

| Ajuste | Por defecto | Significado |
| --- | --- | --- |
| `provider` | `openai` | `openai`, `anthropic`, `ollama`, `llamacpp` o `vllm`. |
| `model` | `gpt-4o-mini` | Nombre del modelo del proveedor. |
| `temperature` | `0.4` | Variedad de las respuestas. |
| `maxTokens` | `2048` | Presupuesto de salida por respuesta. |
| `mode` | `auto` | `auto`, `chat`, `cmd` o `agent`. |
| `lang` | `es` | Idioma de la interfaz: `es`, `en` o `eo`. |
| `sandbox` | `auto` | `auto`, `strict` u `off`. Ver [Seguridad](security.md). |
| `readOnly` | `false` | Modo de solo lectura en toda la sesión. |
| `confirmExec` | `true` | Pregunta antes de ejecutar los comandos propuestos. |
| `startShell` | `true` | Abre la shell cuando `rit` se ejecuta sin argumentos. |
| `splash` | `true` | Muestra la pantalla de carga. |
| `splashSecs` | `5` | Segundos que dura la pantalla de carga. |
| `banner` | `true` | Muestra el recuadro de bienvenida en la shell. |
| `hints` | `true` | Muestra el recuadro de sugerencias mientras escribes `/`. |
| `markdown` | `true` | Muestra el Markdown de las respuestas renderizado: tablas, listas, citas y bloques de código con marco. `false` muestra texto plano. |
| `prefix` | `/` | Símbolo que inicia los comandos internos. |
| `timeoutSecs` | `60` | Segundos sin respuesta antes de que una petición falle. |
| `retries` | `2` | Reintentos ante errores temporales (red, tiempo de espera, 429, 5xx). |
| `fallback` | (ninguno) | Modelo local que se usa si el proveedor principal falla. Ver [Modelos](models.md). |
| `tokenBudget` | `0` | Avisa al 80 % de estos tokens en la sesión. `0` significa sin límite. |
| `catalog` | `true` | Envía la lista de comandos al modelo en cada petición. |
| `llmIntent` | `true` | Usa el modelo para clasificar peticiones ambiguas. |
| `autoRepair` | `true` | Pide al modelo, una vez, un comando corregido si tiene error de sintaxis. |

`/set` sin valores muestra todos los ajustes actuales, y `/config` muestra la lista completa.

## `home.json`

`home.json` controla el panel de inicio (`rit -h`), los temas, el prompt y el resumen. Créalo con:

```sh
rit --home init
```

Sus claves principales:

- `title`, `width`, `shadow`, `logo`: título y tamaño del panel. `logo` es `full`, `text`, `icon`, `none` o `custom`.
- `layout`: lista de bloques. Tipos: `columns`, `info`, `text`, `section`, `logo`, `sep`, `blank`, `warnings` y `commands`.
- `theme` y `style`: el tema activo y los ajustes sueltos. Ver abajo.
- `themes`: los temas incluidos y los tuyos.
- `prompt`: `mode`, `template`, `ps1`, `mark` y `marks`. Ver [Shell](shell.md#prompt).
- `fetch`: `show` (`start` u `off`), `source` (`runit`, `fastfetch` o `custom`) y `command`.
- `modules`: tus propios módulos del panel, cada uno con `label` y `exec` (un comando de shell, en caché con `ttl`) o `text`.

Dentro de cualquier texto, `{módulo}` se sustituye por el valor de ese módulo, y `{name}` por el nombre del comando. `rit --home modules` lista los módulos y sus valores actuales.

Revisa el archivo con:

```sh
rit --home check
```

## Temas

Un tema define el marco, la sombra, el estilo de las secciones, el separador y los colores. Vienen nueve incluidos: `default`, `square`, `double`, `heavy`, `neon`, `autumn`, `minimal`, `ascii` y `mono`.

```sh
rit --home themes                  # listarlos
rit --home theme neon              # aplicar uno (borra los ajustes sueltos)
rit --home set frame double        # cambiar un valor
rit --home set colors.key #ff4fd8  # color de un rol
rit --home style                   # ver el tema efectivo
```

Roles de color: `accent`, `key`, `value`, `title`, `border` y `dim`. El acento es común a todo el programa y se cambia con `/accent`; un tema solo puede desactivarlo con `none`.

Tu propio tema va dentro de `themes` en `home.json`. Las claves que no pongas vienen del tema por defecto:

```json
"themes": {
  "mio": { "desc": "mi tema", "frame": "square", "shadow": false, "colors": { "key": "#00ff00" } }
}
```

## Resumen al abrir

`fetch.source` elige qué se muestra al abrir la shell (si `fetch.show` es `start`):

- `runit`: los módulos propios de Runit con el logo.
- `fastfetch`: la salida de tu `fastfetch`. Sin `script`, fastfetch pierde sus colores.
- `custom`: la salida de `fetch.command`, un comando de shell que escribes tú. Se ejecuta cada vez que se abre la shell, con un límite de 4 segundos.

```sh
rit --home set fetch.show start
rit --home set fetch.source fastfetch
```

## Variables de entorno

- `OLLAMA_HOST`: dirección del servidor de Ollama (por defecto `localhost:11434`).
- `RIT_ACCENT`: cambia el color de acento durante una ejecución.
- `NO_COLOR`: desactiva los colores.
