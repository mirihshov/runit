# Primeros pasos

## 1. Configurar

```sh
rit --setup
```

El asistente pregunta, en orden: idioma, clave de la API, modelo, tema, prompt y resumen al abrir. Pulsa Enter para mantener cualquier valor. Todo se puede cambiar después.

## 2. Preguntar

```sh
rit "¿qué ocupa más espacio aquí?"
```

Una pregunta recibe una respuesta en un recuadro. No se ejecuta nada.

## 3. Pedir una acción

```sh
rit "comprime los logs de más de 7 días en logs.tar.gz"
```

Runit muestra una vista previa: los comandos, qué toca cada uno y si se puede deshacer. Responde `s` para ejecutar, `n` para cancelar, `t` para aceptar todo, o `e` para editar.

## 4. Abrir la shell

```sh
rit --shell          # o: rit /shell
```

Dentro de la shell, escribe `/` para abrir el menú de comandos, usa `Tab` para completar, y escribe un comando normal para ejecutarlo. Lo que no es un comando va al asistente. Ver [Shell](shell.md).

## Modos

El modo decide cómo trata Runit lo que escribes:

| Modo | Comportamiento |
| --- | --- |
| `auto` (por defecto) | Responde preguntas; propone comandos cuando pides una acción. |
| `chat` | Solo responde. Nunca propone comandos. |
| `cmd` | Trata lo escrito como un comando para ejecutar. |
| `agent` | Investiga con comandos de solo lectura antes de responder. |

Usa un modo en una llamada con `rit -c "…"`, `rit -a "…"` o `rit -x "…"`, o cambia el de por defecto con `/mode`.

## Flags útiles

| Flag | Efecto |
| --- | --- |
| `-y` | Acepta los comandos propuestos. Los peligrosos siguen pidiendo confirmación. |
| `-r` | Solo lectura en esta llamada. |
| `-t` | Incluye lo que hay en tu terminal ahora mismo. |
| `-n` | Empieza sin contexto previo. |
| `-q "…"` | Pone la tarea en la cola. |
| `--fix` | Lee la terminal y arregla el último error. |
| `--undo` / `--redo` | Revierte o restaura el último cambio. |

La lista completa está en [Comandos](commands.md).
