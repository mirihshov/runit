# Seguridad

Runit nunca ejecuta un comando propuesto sin mostrarlo antes. Esta página describe cada capa de protección.

## 1. Vista previa

Cada comando propuesto aparece en una vista previa antes de ejecutarse. La vista previa muestra:

- el comando y la carpeta de trabajo;
- una etiqueta de lo que hace: *solo lee*, *modifica archivos*, *modifica el repositorio*, o un aviso si es peligroso;
- si `/undo` puede revertirlo. Si Runit no sabe qué archivos cambiará un comando, lo dice.

Responde `s` para ejecutar, `n` para cancelar, `t` para aceptar el resto, `e` para editar el comando, o `r` para cambiarlo.

## 2. Comandos peligrosos

Los comandos que borran, formatean o destruyen datos se marcan como peligrosos. Siempre preguntan, incluso con `-y` o `/set confirmExec false`, y tienes que escribir `si` para ejecutarlos. Pulsar `s` no basta. El cursor empieza en *No*.

## 3. Modo de solo lectura

```sh
/readonly on            # o rit -r "…" para una sola llamada
```

En modo de solo lectura, Runit rechaza los comandos que borran archivos, formatean discos o cambian el estado del sistema. `/undo` y `/redo` no están disponibles. Puedes ver lo que `/undo` revertiría con `/undo list` y `/undo show`.

## 4. Sandbox

Si [bubblewrap](https://github.com/containers/bubblewrap) está instalado, los comandos de solo lectura se ejecutan en un entorno aislado donde el kernel bloquea las escrituras, no solo el filtro de Runit.

```sh
/sandbox auto     # usa bubblewrap si está disponible (por defecto)
/sandbox strict   # no ejecuta nada en solo lectura si falta bubblewrap
/sandbox off      # sin aislamiento
/sandbox test     # comprueba si el sandbox funciona aquí
```

## 5. Listas de permitidos y bloqueados

Bloquea o permite comandos por patrón:

```sh
/policy deny add rm -rf
/policy deny rm rm -rf
/policy allowonly on     # solo pueden ejecutarse los patrones permitidos
/policy test "rm -rf /tmp/x"
/policy edit
```

Las listas se guardan en `~/.rit/policy.json`.

## 6. Código verificado

Los bloques de shell de una respuesta se revisan con `bash -n` antes de mostrarse. Un bloque con error de sintaxis no se muestra, y Runit pide al modelo una versión corregida. La versión corregida también se revisa; si no pasa, no se propone nada.

## 7. Deshacer

Los cambios hechos por una acción aprobada quedan registrados, así que puedes revertirlos:

```sh
rit --undo        # revierte la última acción
rit --redo        # la restaura
/undo list        # lo que se puede revertir
```

Se guardan hasta `undoKeep` acciones (por defecto 30) y `undoMaxMB` megabytes (por defecto 100).

## Claves y privacidad

- La clave de la API se lee de `config.json`, o de `RIT_API_KEY`, `OPENAI_API_KEY` o `ANTHROPIC_API_KEY`. `config.json` se escribe con permisos `0600`, así que solo tu usuario puede leerlo. En equipos compartidos, usa las variables de entorno.
- Tus preguntas y la salida de los comandos se envían al proveedor que configuraste. Con un proveedor local (Ollama, llama.cpp, vLLM) se quedan en tu máquina.
- Las preferencias permanentes se guardan en `~/.rit/RIT.md`. Puedes leerlas y editarlas con `/notes`.

## Reportar un problema

Abre una incidencia en el gestor de incidencias del repositorio. No incluyas tu clave de la API ni salida privada en el reporte.
